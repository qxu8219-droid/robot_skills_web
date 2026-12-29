import { useCallback, useEffect, useRef, useState } from 'react';
import type { RunAnnotation, RunEvent, RunRecord, RunStep, TargetDevice } from '../types/domain';
import { ApiError, base, get, headers, post, session, type Notice } from './client';
import { isMockTarget, LOOPBACK_TARGET, SIMULATION_TARGET } from './plans';
import { activeRun } from './review';

type Output = {
  episode_id: string; track_id: string; role: RunRecord['outputs'][number]['role']; source: string;
  synthetic: boolean; start_ns: string; end_ns: string; archive_status: RunRecord['archiveCompleteness'];
};
type Snapshot = {
  run_id: string; target_id: string; kind: RunRecord['kind']; mode: RunRecord['mode'] | 'capture';
  skill_id: string | null; revision_id: string | null; plan_id: string | null; parent_run_id: string | null;
  synthetic: boolean; status: RunRecord['status']; device_result: RunRecord['deviceResult'];
  task_result: RunRecord['taskEffect']; archive_status: RunRecord['archiveCompleteness'];
  created_ns: string; finished_ns: string | null; submitted_count: number; planned_count: number;
  sample_count: number; channels: string[]; last_seq: number; allowed_actions: string[]; outputs: Output[];
};
type EventData = { run_id: string; seq: number; type: string; t_ns: string; payload: Record<string, unknown> };

const date = (ns: string) => new Date(Number(BigInt(ns) / 1000000n)).toLocaleString('sv-SE');
const root = (id: string) => '/runs/' + encodeURIComponent(id);
const offline = (id: string) => isMockTarget(id) || id === LOOPBACK_TARGET || id === SIMULATION_TARGET;

// Resolve interrupted starts by their original keys. A lookup never starts a run.
const pendingPrefix = 'run:' + base + '/runs';
export async function recoverLaunch() {
  for (const token of Object.keys(sessionStorage)) {
    if (!token.startsWith(pendingPrefix + '{')) continue;
    const key = sessionStorage.getItem(token);
    if (!key) continue;
    try {
      const found = await get<Snapshot>('/runs/by-request/' + encodeURIComponent(key));
      sessionStorage.removeItem(token);
      return found.run_id;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) throw err;
    }
  }
}

function record(s: Snapshot, previous?: RunRecord): RunRecord {
  const mode = s.mode === 'capture' ? undefined : s.mode;
  return {
    id: s.run_id, mode, kind: s.kind, targetId: s.target_id, targetAlias: previous?.targetAlias ?? s.target_id,
    synthetic: s.synthetic, allowedActions: s.allowed_actions,
    direction: s.kind === 'capture' ? 'real_capture' : mode === 'hardware_replay' ? 'real_replay' : 'sim_only',
    planId: s.plan_id, revisionId: s.revision_id, skillId: s.skill_id, parentRunId: s.parent_run_id,
    upstreamGroupId: s.parent_run_id || s.revision_id || s.plan_id || s.run_id,
    episodeId: previous?.episodeId || '', environmentRevisionId: previous?.environmentRevisionId,
    status: s.status, deviceResult: s.device_result, taskEffect: s.task_result, archiveCompleteness: s.archive_status,
    startedAt: date(s.created_ns), updatedAt: date(s.finished_ns || s.created_ns),
    endedAt: s.finished_ns ? date(s.finished_ns) : undefined,
    submittedCount: s.submitted_count, plannedCount: s.planned_count, recordedSamples: s.sample_count,
    durationSec: previous?.durationSec ?? (s.finished_ns ? Number(BigInt(s.finished_ns) - BigInt(s.created_ns)) / 1e9 : 0),
    anomalyCategory: s.status === 'cancel_requested' ? 'cancel_pending' : s.archive_status === 'partial' ? 'partial_archive'
      : s.status === 'unknown' ? 'disconnected' : 'none',
    paramsSnapshot: previous?.paramsSnapshot || {}, writeParts: previous?.writeParts || [], channels: s.channels,
    lastSeq: s.last_seq, steps: previous?.steps ?? [], annotations: previous?.annotations ?? [],
    events: previous?.events ?? [], streamConnected: previous?.streamConnected ?? true,
    idempotencyKey: '', ownerSession: '',
    outputs: s.outputs.map(o => ({
      id: o.episode_id + '/' + o.track_id, episodeId: o.episode_id, trackId: o.track_id, name: o.track_id,
      role: o.role, domain: o.synthetic ? 'synthetic' : o.source === 'simulation' ? 'sim' : 'real',
      origin: 'computed', completeness: o.archive_status, description: o.source,
      validRangeSec: [Number(o.start_ns) / 1e9, Number(o.end_ns) / 1e9],
    })),
  };
}

function eventView(e: EventData): RunEvent {
  const p = e.payload;
  const summary = p.message ?? p.code ?? p.step_id ?? p.status ?? e.type;
  return {
    runId: e.run_id, seq: e.seq, type: e.type, tNs: e.t_ns, timestamp: date(e.t_ns),
    payload: { ...p, message: String(summary) + (p.planned_count ? ' ' + p.submitted_count + '/' + p.planned_count : ''),
      severity: e.type === 'warning' ? 'warn' : e.type.includes('failed') ? 'error' : 'info' },
  };
}

async function pages<T>(path: string, signal?: AbortSignal) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const page: {items: T[]; next_cursor: string | null} = await get(
      path + '?limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), signal);
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}

// Read the backend's single-line JSON events. Keep the last complete event across TCP chunks.
async function* stream(path: string, after: number, signal: AbortSignal) {
  const response = await fetch(base + path + '/stream?after=' + after, { headers: headers(), signal });
  if (!response.ok || !response.body) throw new Error('无法订阅运行事件');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      const lines = (pending + value).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        if (line.startsWith('data:')) yield JSON.parse(line.slice(5)) as EventData;
      }
    }
  } finally { await reader.cancel(); }
}

type StepView = {
  step_id: string; implementation: string; config: {version: string}; status: RunStep['status'] | 'queued';
  progress: number; origin: RunStep['origin']; input_digest: string; episode_id: string | null;
  output_digest: string | null; error?: {message?: string; code?: string}; reused_from?: string;
};
type AnnotationView = {
  annotation_id: string; author: string; created_ns: string; phase: string | null;
  result: RunAnnotation['overall']; note: string; evidence_asset_ids: string[];
};
type PlanView = {
  episode_id: string; environment_revision_id: string; params: RunRecord['paramsSnapshot'];
  required_parts: string[]; duration_ns: string;
};
function stepView(s: StepView): RunStep {
  return {
    stepId: s.step_id, name: s.step_id, componentId: s.implementation, solverVersion: s.config.version,
    status: s.status === 'queued' ? 'pending' : s.status, progress: s.progress, origin: s.origin,
    inputSummary: s.input_digest, outputSummary: s.episode_id || s.output_digest || '—',
    failureReason: s.error?.message || s.error?.code, sourceRunId: s.reused_from,
  };
}
function annotationView(a: AnnotationView): RunAnnotation {
  return {
    id: a.annotation_id, author: a.author, createdAt: date(a.created_ns), phase: a.phase, overall: a.result,
    lift: 'unknown', hold: 'unknown', release: 'unknown', note: a.note, evidence: a.evidence_asset_ids.join(', '),
  };
}

export function useRuns(notify: Notice, detailId: string | undefined, targets: TargetDevice[], refreshData: () => Promise<void>) {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [restart, setRestart] = useState(0);
  const refreshRuns = useCallback(async () => {
    const all = await pages<Snapshot>('/runs');
    setRuns(prev => all.map(s => record(s, prev.find(r => r.id === s.run_id))));
  }, []);

  const tracked = [...new Set([...runs.filter(activeRun).map(r => r.id), ...(detailId ? [detailId] : [])])].sort().join(',');
  const onComplete = useRef(refreshData);
  onComplete.current = refreshData;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function monitor(id: string) {
      const path = root(id);
      const events: RunEvent[] = [];
      let after = 0;
      let plan: PlanView | undefined;
      let wasActive = false;
      function append(e: EventData) {
        if (e.run_id !== id || e.seq !== after + 1) throw new Error('事件序号不连续');
        after = e.seq;
        events.push(eventView(e));
      }
      async function snapshot() {
        const s = await get<Snapshot>(path, signal);
        if (s.plan_id && !plan) plan = await get('/plans/' + encodeURIComponent(s.plan_id), signal);
        const steps = s.target_id === SIMULATION_TARGET ? (await get(path + '/steps', signal)).items.map(stepView) : [];
        const annotations = id === detailId
          ? (await pages<AnnotationView>(path + '/annotations', signal)).map(annotationView) : [];
        while (after < s.last_seq) {
          const page = await get(path + '/events?after=' + after + '&limit=500', signal);
          if (!page.items.length) throw new Error('事件历史不完整');
          for (const e of page.items) append(e);
        }
        const item = record(s);
        item.streamConnected = true;
        item.steps = steps;
        item.events = [...events];
        item.annotations = annotations;
        item.episodeId = plan?.episode_id || s.outputs[0]?.episode_id || '';
        item.environmentRevisionId = plan?.environment_revision_id;
        item.paramsSnapshot = plan?.params ?? {};
        item.writeParts = plan?.required_parts ?? [];
        item.durationSec = plan ? Number(plan.duration_ns) / 1e9 : item.durationSec;
        item.upstreamGroupId = s.parent_run_id || item.episodeId || item.upstreamGroupId;
        if (!signal.aborted) setRuns(prev => prev.map(r => r.id === id && r.lastSeq <= s.last_seq ? item : r));
        return activeRun(item);
      }
      while (!signal.aborted) {
        try {
          if (!(await snapshot())) {
            if (wasActive || runs.some(r => r.id === id && activeRun(r))) {
              onComplete.current().catch(error => notify(String(error), 'error'));
            }
            return;
          }
          wasActive = true;
          for await (const e of stream(path, after, signal)) {
            if (e.run_id !== id || e.seq <= after) continue;
            if (e.seq !== after + 1) break; // Refill from /events before resubscribing.
            append(e);
            if (!(await snapshot())) {
              onComplete.current().catch(error => notify(String(error), 'error'));
              return;
            }
          }
        } catch (error) {
          if (signal.aborted) return;
          setRuns(prev => prev.map(r => r.id === id ? { ...r, streamConnected: false } : r));
          if (error instanceof ApiError && error.status < 500) {
            notify(error.message, 'error');
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      }
    }
    for (const id of tracked.split(',').filter(Boolean)) void monitor(id);
    return () => controller.abort();
  }, [tracked, detailId, restart, notify]);

  function accept(s: Snapshot) {
    const item = record(s);
    setRuns(prev => [record(s, prev.find(r => r.id === item.id)), ...prev.filter(r => r.id !== item.id)]);
    return item;
  }
  const pending = useRef(new Map<string, Promise<RunRecord>>());
  function submit(path: string, body: unknown, suggestedKey?: string) {
    const token = 'run:' + base + path + JSON.stringify(body);
    const current = pending.current.get(token);
    if (current) return current;
    const task = (async () => {
      if (path === '/runs' || path.endsWith('/recompute')) {
        const account = await session();
        if (account.role !== 'operator') throw new ApiError(403, '只读会话不能启动运行');
      }
      const key = sessionStorage.getItem(token) || suggestedKey || crypto.randomUUID();
      sessionStorage.setItem(token, key);
      try {
        const response = await post<Snapshot>(path, body, key);
        sessionStorage.removeItem(token);
        return accept(response);
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) {
          sessionStorage.removeItem(token);
          throw error;
        }
        // The write might have succeeded. Query the original key without issuing a second command.
        const found = await get<Snapshot>('/runs/by-request/' + encodeURIComponent(key)).catch(() => null);
        if (!found) throw new Error('响应丢失，尚未确认结果。请查询运行记录，重试将沿用原请求键。');
        sessionStorage.removeItem(token);
        return accept(found);
      }
    })().finally(() => pending.current.delete(token));
    pending.current.set(token, task);
    return task;
  }
  const failure = (error: unknown) => { notify(error instanceof Error ? error.message : String(error), 'error'); return null; };

  async function startRunFromPlan(planId: string, key: string) {
    try {
      const p = await get('/plans/' + encodeURIComponent(planId));
      if (p.plan_id !== planId || p.status !== 'ready' || !offline(p.target_id) ||
          !targets.some(t => t.id === p.target_id) || p.synthetic !== (p.target_id !== SIMULATION_TARGET) ||
          (p.target_id === SIMULATION_TARGET && p.mode === 'hardware_replay')) throw new Error('仅可启动就绪的离线计划');
      return { run: await submit('/runs', {kind: 'replay', plan_id: planId}, key) };
    } catch (error) {
      return { run: null, error: error instanceof Error ? error.message : String(error),
        conflictRunId: error instanceof ApiError ? error.details?.run_id as string | undefined : undefined };
    }
  }
  async function startCaptureRun(id: string, channels: string[]) {
    if (!(isMockTarget(id) || id === LOOPBACK_TARGET) || !targets.some(t => t.id === id)) return failure('仅可录制隔离回环');
    return submit('/runs', {kind: 'capture', target_id: id, channels}).catch(failure);
  }
  async function stop(id: string, action: 'finish-recording' | 'cancel') {
    const run = runs.find(r => r.id === id);
    if (!run || !offline(run.targetId) || !run.allowedActions?.includes(action)) return;
    await submit(root(id) + '/' + action, undefined).catch(failure);
  }
  async function recomputeFailedStep(id: string, offset: number) {
    if (!runs.some(r => r.id === id && r.targetId === SIMULATION_TARGET)) return null;
    return submit(root(id) + '/recompute', {from_step: 'contact', params: {cloth_offset_m: offset}}).catch(failure);
  }
  const annotationKeys = useRef(new Map<string, string>());
  async function addRunAnnotation(id: string, input: Omit<RunAnnotation, 'id' | 'createdAt' | 'author'>) {
    const body = {scope: input.phase ? 'phase' : 'overall', phase: input.phase || undefined, result: input.overall,
      note: input.note, evidence_asset_ids: input.evidence.split(',').map(s => s.trim()).filter(Boolean)};
    const intent = id + JSON.stringify(body);
    const key = annotationKeys.current.get(intent) || crypto.randomUUID();
    annotationKeys.current.set(intent, key);
    try {
      await post(root(id) + '/annotations', body, key);
      annotationKeys.current.delete(intent);
      setRestart(n => n + 1);
      notify('已保存标注', 'success');
      return true;
    } catch (error) { failure(error); return false; }
  }
  const disabled = () => notify('联调模式以服务端事件为准');
  const records = runs.map(r => ({ ...r, targetAlias: targets.find(t => t.id === r.targetId)?.alias ?? r.targetId }));
  return {
    runs: records, activeRun: records.find(activeRun) ?? null, refreshRuns, startRunFromPlan, startCaptureRun,
    requestCancelRun: (id: string) => stop(id, 'cancel'), finishRecordingRun: (id: string) => stop(id, 'finish-recording'),
    confirmCancelRun: disabled, simulateDisconnectRun: disabled, injectDuplicateEvent: disabled,
    reconnectRunStream: () => setRestart(n => n + 1), recomputeFailedStep, addRunAnnotation,
  };
}
