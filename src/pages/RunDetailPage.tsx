import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  GitCompare,
  Radio,
  RefreshCw,
  Square,
  WifiOff,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CompletenessBadge,
  DeviceResultBadge,
  EffectBadge,
  RoleBadge,
  StatusBadge,
} from '../components/Badges';
import { SimPipelineGraph, SpotlightFrame } from '../components/CreativeWidgets';
import { HardwareMonitorPanel } from '../components/HardwareMonitorPanel';
import { MODE_LABELS } from '../data/seed';
import { useApp } from '../store/AppContext';
import { RunRecord, TaskEffect } from '../types/domain';
import { activeRun, API_MODE_LABELS, reviewSource } from '../api/review';
import { RunComparison, RunExport, RunLineage, RunSamples } from '../components/RunReview';
import { SIMULATION_TARGET, LOOPBACK_TARGET, isMockTarget } from '../api/plans';

export const RunDetailPage: React.FC = () => {
  const { route, runs, navigate, apiMode } = useApp();
  const run = runs.find(r => r.id === route.runId) ?? (apiMode ? undefined : runs[0]);
  if (!run) return (
    <div className="glass-panel rounded-2xl p-6 text-sm space-y-4">
      <h1>当前列表中没有这条运行记录</h1>
      <p className="font-mono break-all text-slate-400">{route.runId}</p>
      <button className="text-cyan-300 hover:underline" onClick={() => navigate({ page: 'runs' })}>返回列表</button>
    </div>
  );
  return <RunDetail key={run.id + (route.compareRunId ?? '')} run={run} />;
};

function RunDetail({ run }: { run: RunRecord }) {
  const {
    apiMode,
    route,
    navigate,
    runs,
    episodes,
    skills,
    requestCancelRun,
    confirmCancelRun,
    finishRecordingRun,
    simulateDisconnectRun,
    reconnectRunStream,
    injectDuplicateEvent,
    recomputeFailedStep,
    addRunAnnotation,
    sessionRole,
    notify,
    theme,
  } = useApp();
  const isLight = theme === 'light';

  const [tab, setTab] = useState<'overview' | 'compare' | 'annotate'>(
    route.compareRunId ? 'compare' : 'overview'
  );
  const [compareId, setCompareId] = useState<string>(
    apiMode ? '' : route.compareRunId || runs.find((r) => r.id !== run.id)?.id || ''
  );
  const [compareChannel, setCompareChannel] = useState('right_shoulder_roll');
  const [alignBy, setAlignBy] = useState<'time' | 'phase'>('time');
  const [recompFriction, setRecompFriction] = useState('0.75');
  const [clothOffset, setClothOffset] = useState('0.0005');
  const [recomputing, setRecomputing] = useState(false);

  const [annLift, setAnnLift] = useState<TaskEffect>('unknown');
  const [annHold, setAnnHold] = useState<TaskEffect>('unknown');
  const [annRelease, setAnnRelease] = useState<TaskEffect>('unknown');
  const [annOverall, setAnnOverall] = useState<TaskEffect>(apiMode ? 'unknown' : 'success');
  const [annPhase, setAnnPhase] = useState('');
  const [saving, setSaving] = useState(false);
  const [annNote, setAnnNote] = useState('');
  const [annEvidence, setAnnEvidence] = useState('');

  const skill = skills.find((s) => s.id === run.skillId);
  const compareRun = runs.find((r) => r.id === compareId);

  const primaryEp =
    episodes.find((e) => e.id === run.outputs[0]?.episodeId) ||
    episodes.find((e) => e.id === run.episodeId) ||
    (apiMode ? undefined : episodes[0]);
  const secondaryEp = compareRun
    ? episodes.find((e) => e.id === compareRun.outputs[0]?.episodeId) ||
      episodes.find((e) => e.id === compareRun.episodeId) ||
      episodes[1]
    : null;

  const comparisonData = useMemo(() => {
    if (apiMode || !primaryEp || !secondaryEp) return [];
    const len = Math.min(primaryEp.samples.length, secondaryEp.samples.length);
    const rows = [];
    for (let i = 0; i < len; i++) {
      const a = primaryEp.samples[i];
      const b = secondaryEp.samples[i];
      const va = a.values[compareChannel] ?? null;
      const vb = b.values[compareChannel] ?? null;
      rows.push({
        t: Number(a.t.toFixed(2)),
        runA: va,
        runB: vb,
        diff: va !== null && vb !== null ? Number((va - vb).toFixed(4)) : null,
      });
    }
    return rows;
  }, [primaryEp, secondaryEp, compareChannel, apiMode]);

  const compareMetrics = useMemo(() => {
    const valid = comparisonData.filter((d) => d.diff !== null) as { diff: number }[];
    if (valid.length === 0) return { coverage: 0, rmse: 0, maxErr: 0 };
    const rmse = Math.sqrt(valid.reduce((s, x) => s + x.diff * x.diff, 0) / valid.length);
    const maxErr = Math.max(...valid.map((x) => Math.abs(x.diff)));
    return {
      coverage: Math.round((valid.length / Math.max(1, comparisonData.length)) * 100),
      rmse: Number(rmse.toFixed(4)),
      maxErr: Number(maxErr.toFixed(4)),
    };
  }, [comparisonData]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify({ run, exportedAt: new Date().toISOString() }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${run.id}_export.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`已导出 ${run.id} 报告与事件记录`, 'success');
  };

  const handleSaveAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || sessionRole === 'observer') return;
    setSaving(true);
    try {
      const saved = await addRunAnnotation(run.id, {
        ...(apiMode && { phase: annPhase || null }),
        lift: annLift, hold: annHold, release: annRelease,
        overall: annOverall, note: annNote, evidence: annEvidence,
      });
      if (apiMode && !saved) return;
      setAnnNote('');
      setAnnEvidence('');
      if (apiMode) setAnnOverall('unknown');
    } catch (err) {
      notify('标注提交失败 · ' + String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const isSim = run.mode === 'physics_replay' || run.mode === 'pose_replay';
  const nextSource = apiMode ? reviewSource(run, isSim ? 'command' : 'observed') : undefined;
  const simulation = run.targetId === SIMULATION_TARGET && isSim && run.kind === 'replay';
  const loopback = run.synthetic && (isMockTarget(run.targetId) || run.targetId === LOOPBACK_TARGET);
  const allow = (action: string) => apiMode
    ? (loopback || simulation) && run.allowedActions?.includes(action)
    : run.status === 'running';
  const canRecompute = apiMode && simulation && ['completed', 'failed'].includes(run.status)
    && run.steps.some(step => step.stepId === 'contact');

  async function recompute() {
    if (recomputing || sessionRole !== 'operator') return;
    const value = apiMode ? Number(clothOffset) : Number(recompFriction) || 0.75;
    if (apiMode && (!canRecompute || !clothOffset.trim() || !Number.isFinite(value))) return;
    setRecomputing(true);
    try {
      const created = await recomputeFailedStep(run.id, value);
      if (created) navigate({ page: 'run_detail', runId: created.id });
    } catch (err) {
      notify('重算请求失败 · ' + String(err), 'error');
    } finally {
      setRecomputing(false);
    }
  }

  const pct =
    run.plannedCount > 0 ? Math.min(100, Math.round((run.submittedCount / run.plannedCount) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-wrap">
          <button
            onClick={() => navigate({ page: 'runs' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/[0.03] text-xs text-slate-300 hover:bg-white/[0.08] mt-0.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回列表
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-mono text-lg sm:text-2xl font-semibold text-white break-all">{run.id}</h1>
              <StatusBadge status={run.status} />
              <DeviceResultBadge result={run.deviceResult} />
              <EffectBadge effect={run.taskEffect} />
              <CompletenessBadge completeness={run.archiveCompleteness} />
            </div>
            <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
              <span>{skill?.name || (run.kind === 'capture' ? '只读采集' : '未关联技能')}</span>
              {(run.revisionVersion || run.revisionId) &&
                <span className="font-mono break-all">· 修订 {run.revisionVersion || run.revisionId}</span>}
              <span>· {run.targetAlias}</span>
              {run.mode && <span>· {(apiMode ? API_MODE_LABELS : MODE_LABELS)[run.mode]}</span>}
              {apiMode && run.synthetic && <span className="text-cyan-300">合成回环</span>}
              {run.parentRunId && (
                <button
                  onClick={() => navigate({ page: 'run_detail', runId: run.parentRunId! })}
                  className="font-mono text-cyan-300 hover:underline break-all text-left"
                >
                  · 上游 {run.parentRunId}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {allow('cancel') && run.kind === 'replay' && (
            <button
              disabled={sessionRole === 'observer'}
              onClick={() => requestCancelRun(run.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-400/40 bg-rose-500/10 text-rose-200 text-xs font-medium hover:bg-rose-500/20 disabled:opacity-40"
            >
              <Square className="w-3.5 h-3.5" />
              请求停止
            </button>
          )}
          {!apiMode && run.status === 'cancel_requested' && (
            <button
              disabled={sessionRole === 'observer'}
              onClick={() => confirmCancelRun(run.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-100 text-xs font-medium hover:bg-amber-500/30"
            >
              确认执行端已停机
            </button>
          )}
          {run.kind === 'capture' && allow('finish-recording') && (
            <button
              disabled={sessionRole === 'observer'}
              onClick={() => finishRecordingRun(run.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 text-xs font-medium hover:bg-cyan-500/25 disabled:opacity-40"
            >
              <Radio className="w-3.5 h-3.5" />
              结束录制
            </button>
          )}
          {apiMode ? <>
            {run.targetId === 'isaac_e4_xt' && run.mode === 'physics_replay' && nextSource &&
              run.archiveCompleteness === 'complete' && run.status === 'completed' && <RunExport run={run} bridge />}
            {run.outputs.length > 0 && <RunExport run={run} archive />}
            <RunExport run={run} />
          </> : <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.09]"
          >
            <Download className="w-3.5 h-3.5" />
            导出 JSON
          </button>}
        </div>
      </div>

      {run.status === 'cancel_requested' && (
        <div className="bg-amber-500/10 border border-amber-400/30 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          已发送取消请求，在收到执行端确认前不会显示已停机。
        </div>
      )}

      {!run.streamConnected && (!apiMode || activeRun(run)) && (
        <div className="bg-amber-500/10 border border-amber-400/30 rounded-xl px-4 py-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
            事件流短暂断开（页面断线不代表设备已停止）。
          </span>
          <button
            onClick={() => reconnectRunStream(run.id)}
            className="px-3 py-1 rounded-lg border border-amber-300/40 hover:bg-amber-500/20 font-medium"
          >
            按序号 {run.lastSeq} 恢复订阅
          </button>
        </div>
      )}

      {!apiMode && primaryEp && <HardwareMonitorPanel run={run} episode={primaryEp} isLight={isLight} />}

      {/* Progress & Bidirectional loop CTA */}
      <SpotlightFrame chamfer accent={run.status === 'failed' ? 'rose' : run.status === 'completed' ? 'emerald' : 'cyan'}>
      <div className="p-5 flex flex-wrap items-center justify-between gap-5">
        <div className="flex-1 min-w-[240px] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-200 font-medium font-mono-num">
              {run.kind === 'capture'
                ? `已采集 ${run.recordedSamples ?? 0} 帧 · ${run.durationSec.toFixed(1)} s`
                : apiMode && !run.plannedCount ? '尚无计划发送量'
                : `发送进度 ${run.submittedCount} / ${run.plannedCount} (${pct}%)`}
            </span>
            <span className="font-mono text-[11px] text-slate-500">seq #{run.lastSeq}</span>
          </div>
          {run.kind === 'replay' && (!apiMode || run.plannedCount > 0) && (
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  run.status === 'failed'
                    ? 'bg-rose-400'
                    : run.status === 'cancel_requested'
                    ? 'bg-amber-400'
                    : run.status === 'completed'
                    ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                    : 'bg-gradient-to-r from-cyan-400 to-blue-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {nextSource && (
            <button
              onClick={() => navigate({ page: 'workbench', workbenchSource: nextSource })}
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium"
            >
              {isSim ? '用指令轨创建模拟回放计划' : '用反馈轨创建姿态复现计划'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {!apiMode && isSim && run.outputs.some((o) => o.role === 'command') && (
            <button
              onClick={() =>
                navigate({
                  page: 'workbench',
                  workbenchSource: {
                    episodeId: run.outputs.find((o) => o.role === 'command')?.episodeId || 'ep_sim_demo_01',
                    skillId: run.skillId ?? undefined,
                    revisionId: run.revisionId ?? undefined,
                    parentRunId: run.id,
                    mode: 'hardware_replay',
                    targetId: 'target_r1_pro_01',
                    trackIds: run.outputs.filter((o) => o.role === 'command').map((o) => o.trackId),
                  },
                })
              }
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap"
            >
              送出指令轨至真机
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {!apiMode && !isSim && (
            <button
              onClick={() =>
                navigate({
                  page: 'workbench',
                  workbenchSource: {
                    episodeId: run.outputs[0]?.episodeId || 'ep_real_obs_01',
                    skillId: run.skillId ?? undefined,
                    revisionId: run.revisionId ?? undefined,
                    parentRunId: run.id,
                    mode: 'pose_replay',
                    targetId: 'target_isaac_sim',
                  },
                })
              }
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap"
            >
              送回 Isaac Sim 复盘
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      </SpotlightFrame>

      {/* Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="apple-segmented inline-flex items-center text-[12px] font-medium max-w-full overflow-x-auto">
          <button
            onClick={() => setTab('overview')}
            className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
              tab === 'overview'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            步骤与事件
          </button>
          <button
            onClick={() => setTab('compare')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
              tab === 'compare'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            {apiMode ? '复盘与对比' : '两轮对比'}
          </button>
          <button
            onClick={() => setTab('annotate')}
            className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
              tab === 'annotate'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            人工标注 ({run.annotations.length})
          </button>
        </div>

        {!apiMode && <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => simulateDisconnectRun(run.id)}
            className="px-3 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.05]"
          >
            模拟断连
          </button>
          <button
            onClick={() => injectDuplicateEvent(run.id)}
            className="px-3 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.05]"
          >
            模拟重复事件
          </button>
        </div>}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {apiMode && <RunSamples run={run} />}
            {run.simMetrics && (
              <div className="glass-panel rounded-2xl grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
                {[
                  { label: '掌部最低点', val: `${run.simMetrics.palmMinZ}`, unit: 'm' },
                  { label: '布面最低点', val: `${run.simMetrics.clothMinZ}`, unit: 'm' },
                  { label: '峰值接触力', val: `${run.simMetrics.peakContactForceN}`, unit: 'N' },
                  { label: '夹指闭合比', val: `${Math.round(run.simMetrics.gripperCloseRatio * 100)}`, unit: '%' },
                  { label: '释放净空', val: `${run.simMetrics.releaseClearanceCm}`, unit: 'cm' },
                ].map((m) => (
                  <div key={m.label} className="p-4">
                    <div className="text-[11px] text-slate-400">{m.label}</div>
                    <div className="font-mono-num mt-1">
                      <span className="text-lg font-semibold text-white">{m.val}</span>
                      <span className="text-[11px] text-slate-500 ml-1">{m.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {run.steps.length > 0 && (
              <SpotlightFrame accent="cyan" className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">仿真分步复盘与依赖流</h2>
                  <span className="text-[11px] text-slate-400">紫色节点为复用上游结果，青色为本轮求解</span>
                </div>
                <SimPipelineGraph
                  nodes={run.steps.map((st) => ({
                    id: st.stepId,
                    label: st.name,
                    sub: st.solverVersion ? 'v' + st.solverVersion : st.componentId,
                    status:
                      st.status === 'failed'
                        ? 'failed'
                        : st.status === 'running'
                        ? 'running'
                        : st.status === 'completed'
                        ? st.origin === 'reused'
                          ? 'reused'
                          : 'ok'
                        : 'skipped',
                  }))}
                />
                <div className="divide-y divide-white/[0.06]">
                  {run.steps.map((st) => (
                    <div key={st.stepId} className="py-3.5 text-xs space-y-1.5 break-all">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-medium text-white">
                          {st.status === 'completed' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                          {st.status === 'failed' && <AlertTriangle className="w-4 h-4 text-rose-400" />}
                          <span>{st.name}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {apiMode && st.componentId} {st.solverVersion && 'v' + st.solverVersion}
                          </span>
                        </div>
                        <span className={`font-mono text-[11px] ${st.origin === 'reused' ? 'text-indigo-300' : 'text-cyan-300'}`}>
                          {st.origin === 'reused' ? '复用上游' : st.origin === 'imported' ? '导入' : '本轮求解'}
                        </span>
                      </div>
                      {apiMode && <div className="text-slate-400">状态 · {st.status} · {Math.round(st.progress * 100)}%</div>}
                      <div className="text-slate-400">输入：{st.inputSummary}</div>
                      <div className="text-slate-300">输出：{st.outputSummary}</div>
                      {st.failureReason && (
                        <div className="text-rose-200 bg-rose-500/10 border border-rose-400/25 rounded-lg px-3 py-2 mt-1">
                          {st.failureReason}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {(canRecompute || (!apiMode && run.status === 'failed')) && (
                  <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <label className="text-slate-300" htmlFor="recompute-value">{apiMode ? '布料初态沿 X 轴偏移（米）' : '新布料摩擦系数 (μ)'}</label>
                      <input
                        id="recompute-value"
                        type="number"
                        step={apiMode ? 'any' : 0.05}
                        value={apiMode ? clothOffset : recompFriction}
                        onChange={(e) => (apiMode ? setClothOffset : setRecompFriction)(e.target.value)}
                        className="studio-input w-20 px-2.5 py-1.5 font-mono-num rounded-lg"
                      />
                    </div>
                    <button
                      disabled={sessionRole === 'observer' || recomputing ||
                        (apiMode && (!clothOffset.trim() || !Number.isFinite(Number(clothOffset))))}
                      onClick={recompute}
                      className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-medium disabled:opacity-40"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {recomputing ? '正在请求重算…' : apiMode ? '从接触步骤新建仿真运行' : '重算失败步骤（复用机器人部分）'}
                    </button>
                  </div>
                )}
              </SpotlightFrame>
            )}

            <div className="glass-panel rounded-2xl p-6 space-y-3">
              <h2 className="font-display text-sm font-semibold text-white">产出轨道与可用范围</h2>
              {run.outputs.length === 0 ? (
                <div className="text-xs text-slate-500">{activeRun(run) ? '运行中，等待归档。' : '没有可用的输出轨道。'}</div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {run.outputs.map((o) => (
                    <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-medium text-white">{o.name}</span>
                          <RoleBadge role={o.role} />
                          <CompletenessBadge completeness={o.completeness} />
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 mt-1 break-all">
                          {apiMode && <div>{o.episodeId}</div>}
                          {o.trackId} · [{o.validRangeSec[0]}s, {o.validRangeSec[1]}s]
                        </div>
                        <div className="text-slate-400 mt-0.5">{o.description}</div>
                      </div>
                      {apiMode && o.completeness === 'complete' && (o.role === 'command' || o.role === 'observed') && (
                        <button className="text-cyan-300 hover:underline" onClick={() =>
                          navigate({ page: 'workbench', workbenchSource: reviewSource(run, o.role === 'command' ? 'command' : 'observed', o) })
                        }>选此轨道去工作台</button>
                      )}
                      <button
                        onClick={() => navigate({ page: 'data_inspect', episodeId: o.episodeId })}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        检查曲线
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="glass-panel rounded-2xl p-6 space-y-3">
              <h2 className="font-display text-sm font-semibold text-white">事件流记录</h2>
              {!run.events.length && <div className="text-xs text-slate-500">暂无可用事件</div>}
              <div className="max-h-[360px] overflow-y-auto divide-y divide-white/[0.06] pr-1">
                {run.events.map((ev) => (
                  <div key={ev.seq} className="py-3 text-xs">
                    <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                      <span>
                        #{ev.seq} · {ev.type}
                      </span>
                      <span>{ev.timestamp}</span>
                    </div>
                    <div
                      className={`mt-1 leading-relaxed break-words ${
                        ev.payload.severity === 'error'
                          ? 'text-rose-300'
                          : ev.payload.severity === 'warn'
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {ev.payload.message}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {apiMode && <RunLineage run={run} />}
            <div className="glass-panel rounded-2xl p-6 space-y-2.5 text-xs">
              <h2 className="font-display text-sm font-semibold text-white">
                {apiMode ? '参数快照与所需部件' : '参数快照与写入部件'}
              </h2>
              <div className="flex justify-between py-2 border-b border-white/[0.06]">
                <span className="text-slate-400">{apiMode ? '所需部件' : '写入部件'}</span>
                <span className="font-mono text-cyan-200 break-all">{run.writeParts.join(' · ') || (apiMode && run.kind === 'replay' ? '未提供' : '只读')}</span>
              </div>
              {apiMode && run.channels.length > 0 && (
                <div className="flex justify-between gap-2 py-2 border-b border-white/[0.06]">
                  <span className="text-slate-400 shrink-0">运行通道</span>
                  <span className="font-mono text-white break-all">{run.channels.join(' · ')}</span>
                </div>
              )}
              {Object.entries(run.paramsSnapshot).map(([k, v]) => (
                <div key={k} className="flex justify-between py-2 border-b border-white/[0.06] last:border-b-0">
                  <span className="font-mono text-slate-400">{k}</span>
                  <span className="font-mono-num text-white break-all">{typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '未设定')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'compare' && apiMode && <RunComparison run={run} />}
      {tab === 'compare' && !apiMode && (
        <div className="space-y-5">
          <div className="glass-panel rounded-xl p-4 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-slate-400">对比轮次</span>
            <select
              value={compareId}
              onChange={(e) => setCompareId(e.target.value)}
              className="studio-input px-3 py-1.5 rounded-lg font-mono"
            >
              {runs
                .filter((r) => r.id !== run.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} ({r.targetAlias})
                  </option>
                ))}
            </select>
            <select
              value={compareChannel}
              onChange={(e) => setCompareChannel(e.target.value)}
              className="studio-input px-3 py-1.5 rounded-lg"
            >
              <option value="right_shoulder_roll">右肩横滚 (rad)</option>
              <option value="right_elbow_pitch">右肘俯仰 (rad)</option>
              <option value="right_gripper_width">右爪开度 (m)</option>
              <option value="cloth_min_z">布面最低点 (m)</option>
              <option value="contact_force_n">接触反力 (N)</option>
            </select>
            <select
              value={alignBy}
              onChange={(e) => setAlignBy(e.target.value as 'time' | 'phase')}
              className="studio-input px-3 py-1.5 rounded-lg"
            >
              <option value="time">按相对时间对齐</option>
              <option value="phase">按阶段边界对齐</option>
            </select>
          </div>

          <div className="glass-panel rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
            <div className="p-5">
              <div className="text-xs text-slate-400">有效重叠覆盖率</div>
              <div className="font-mono-num text-2xl font-semibold text-white mt-1">
                {compareMetrics.coverage}
                <span className="text-xs text-slate-500 ml-1">%</span>
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-400">均方根偏差 (RMSE)</div>
              <div className="font-mono-num text-2xl font-semibold text-cyan-300 mt-1">
                {compareMetrics.rmse}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-400">最大绝对偏差</div>
              <div className="font-mono-num text-2xl font-semibold text-amber-300 mt-1">
                {compareMetrics.maxErr}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-6">
            <h3 className="font-display text-sm font-semibold text-white mb-4">
              曲线叠加：{run.id} vs {compareRun?.id || '未选'}（{alignBy === 'time' ? '相对时间' : '阶段对齐'}）
            </h3>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={comparisonData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isLight ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.12)'} />
                <XAxis dataKey="t" tick={{ fontSize: 11, fill: isLight ? '#475569' : '#94A3B8' }} unit="s" stroke={isLight ? '#CBD5E1' : '#334155'} />
                <YAxis tick={{ fontSize: 11, fill: isLight ? '#475569' : '#94A3B8' }} stroke={isLight ? '#CBD5E1' : '#334155'} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isLight ? '#ffffff' : '#0b1120',
                    border: isLight ? '1px solid rgba(15,23,42,0.12)' : '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: isLight ? '#0f172a' : '#e2e8f0',
                    boxShadow: isLight ? '0 10px 25px -5px rgba(15,23,42,0.12)' : undefined,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: isLight ? '#475569' : '#94A3B8' }} />
                <Line
                  type="monotone"
                  dataKey="runA"
                  name={run.id}
                  stroke={isLight ? '#0071E3' : '#0A84FF'}
                  strokeWidth={2.2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="runB"
                  name={compareRun?.id || '对照轮'}
                  stroke="#5E5CE6"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'annotate' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveAnnotation} className="glass-panel rounded-2xl p-6 space-y-4 text-xs">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">记录人工实验效果</h2>
              <p className="text-slate-400 mt-0.5">
                系统不会依据发送完成自动判定成功，请按实际观察填写阶段结果与证据。
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {apiMode && <label className="sm:col-span-2 text-slate-400">
                标注范围
                <select className="studio-input w-full px-2.5 py-2 rounded-lg mt-1.5"
                  value={annPhase} onChange={e => setAnnPhase(e.target.value)}>
                  <option value="">整体</option>
                  {['提起', '保持', '释放'].map(p => <option key={p}>{p}</option>)}
                </select>
              </label>}
              {(apiMode ? [{ label: annPhase ? '阶段结果' : '整体结果', val: annOverall, set: setAnnOverall }] : [
                { label: '提起阶段', val: annLift, set: setAnnLift },
                { label: '保持阶段', val: annHold, set: setAnnHold },
                { label: '释放阶段', val: annRelease, set: setAnnRelease },
                { label: '整体结果', val: annOverall, set: setAnnOverall },
              ]).map((item) => (
                <div key={item.label} className={apiMode ? 'sm:col-span-2' : undefined}>
                  <label className="text-slate-400 block mb-1.5">{item.label}</label>
                  <select
                    aria-label={item.label}
                    value={item.val}
                    onChange={(e) => item.set(e.target.value as TaskEffect)}
                    className="studio-input w-full px-2.5 py-2 rounded-lg"
                  >
                    <option value="unknown">未知</option>
                    <option value="success">成功</option>
                    <option value="failure">失败</option>
                  </select>
                </div>
              ))}
            </div>
            <div>
              <label className="text-slate-400 block mb-1.5">观察说明</label>
              <textarea
                maxLength={4096}
                rows={3}
                value={annNote}
                onChange={(e) => setAnnNote(e.target.value)}
                placeholder="记录是否发生滑移、拖拽或异常偏摆"
                className="studio-input w-full px-3 py-2 rounded-lg"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1.5">证据引用</label>
              <input
                value={annEvidence}
                onChange={(e) => setAnnEvidence(e.target.value)}
                placeholder={apiMode ? '已有资产 ID，多个用英文逗号分隔（选填）' : '例如：cam_top.mp4 @ 2.4s–6.5s'}
                className="studio-input w-full px-3 py-2 rounded-lg font-mono text-[11px]"
              />
            </div>
            <button
              type="submit"
              disabled={saving || sessionRole === 'observer'}
              className="btn-primary-glow px-5 py-2.5 rounded-lg font-medium disabled:opacity-40"
            >
              {saving ? '正在提交…' : '保存人工标注'}
            </button>
          </form>

          <div className="glass-panel rounded-2xl p-6 space-y-3 text-xs">
            <h2 className="font-display text-sm font-semibold text-white">历史标注</h2>
            {run.annotations.length === 0 ? (
              <div className="text-slate-500 py-10 text-center">暂无人工标注</div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {run.annotations.map((a) => (
                  <div key={a.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div>{apiMode && <span>{a.phase || '整体'} · </span>}<EffectBadge effect={a.overall} /></div>
                      <span className="font-mono text-[10px] text-slate-500">{a.createdAt}</span>
                    </div>
                    {!apiMode && <div className="text-slate-400">
                      提起：{a.lift} · 保持：{a.hold} · 释放：{a.release}
                    </div>}
                    {a.note && <div className="text-slate-200 leading-relaxed">{a.note}</div>}
                    {a.evidence && <div className="font-mono text-[11px] text-cyan-200/80 break-all">{a.evidence}</div>}
                    <div className="text-[10px] text-slate-500">{a.author}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
