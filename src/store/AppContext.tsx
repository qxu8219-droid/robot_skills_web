import { useLibrary } from '../api/library';
import { usePlans } from '../api/plans';
import { recoverLaunch, useRuns } from '../api/runs';
import { apiMode, observer, session } from '../api/client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_COMPONENTS,
  INITIAL_ENVIRONMENTS,
  INITIAL_EPISODES,
  INITIAL_IMPORTS,
  INITIAL_MAPPINGS,
  INITIAL_RUNS,
  INITIAL_SKILLS,
  INITIAL_TARGETS,
} from '../data/seed';
import {
  ComponentDef,
  EnvironmentRevision,
  Episode,
  ExecutionPlan,
  ImportRecord,
  MappingTemplate,
  ParameterDef,
  PhaseMark,
  ReplayMode,
  RouteState,
  RunAnnotation,
  RunRecord,
  SessionRole,
  Skill,
  SkillRevision,
  SourceDomain,
  SourceFieldInfo,
  TargetDevice,
  TaskEffect,
  TaskSemantics,
  TrackRole,
} from '../types/domain';

const STORAGE_KEY = 'robot_skills_web_v1_state';
const THEME_STORAGE_KEY = 'robot_skills_web_theme';

export type AppTheme = 'dark' | 'light';

function nowStr() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function timeOnly() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function shortId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface SkillFilters {
  query: string;
  source: 'all' | SourceDomain;
  device: string;
  tag: string;
  archived: 'active' | 'archived' | 'all';
  sort: 'recent' | 'updated';
}

interface PersistedState {
  skills: Skill[];
  components: ComponentDef[];
  environments: EnvironmentRevision[];
  episodes: Episode[];
  imports: ImportRecord[];
  mappings: MappingTemplate[];
  targets: TargetDevice[];
  runs: RunRecord[];
  plans: ExecutionPlan[];
  idempotencyMap: Record<string, string>;
  sessionRole: SessionRole;
}

type LaunchResult = { run: RunRecord | null; error?: string; conflictRunId?: string; deduplicated?: boolean };

export interface AppContextValue {
  apiMode: boolean;
  route: RouteState;
  navigate: (next: RouteState) => void;
  goBack: () => void;
  setDraftDirty: (dirty: boolean) => void;
  backendReachable: boolean;
  setBackendReachable: (v: boolean) => void;
  sessionRole: SessionRole;
  setSessionRole: (r: SessionRole) => void;
  theme: AppTheme;
  setTheme: (t: AppTheme) => void;
  toggleTheme: () => void;
  toast: { message: string; kind: 'info' | 'success' | 'warn' | 'error' } | null;
  notify: (message: string, kind?: 'info' | 'success' | 'warn' | 'error') => void;
  clearToast: () => void;

  // Data collections
  skills: Skill[];
  components: ComponentDef[];
  environments: EnvironmentRevision[];
  episodes: Episode[];
  imports: ImportRecord[];
  mappings: MappingTemplate[];
  targets: TargetDevice[];
  runs: RunRecord[];
  plans: ExecutionPlan[];
  activeRun: RunRecord | null;

  // Preserved filters (P01)
  skillFilters: SkillFilters;
  setSkillFilters: React.Dispatch<React.SetStateAction<SkillFilters>>;

  // Skill actions (P01 / P02)
  createSkill: (payload: { name: string; description: string; tags: string[]; source: SourceDomain; episodeId?: string | null }) => Skill | Promise<Skill | null>;
  toggleArchiveSkill: (skillId: string) => void;
  cloneSkillFromRevision: (skillId: string, revisionId: string) => Skill | null | Promise<Skill | null>;
  deriveRevision: (skillId: string, parentRevisionId: string, variant?: string, notes?: string) => SkillRevision | null | Promise<SkillRevision | null>;
  updateDraftRevision: (
    skillId: string,
    revisionId: string,
    patch: Partial<{
      variant: string;
      notes: string;
      episodeId: string | null;
      environmentRevisionId: string;
      phases: PhaseMark[];
      parameters: ParameterDef[];
      semantics: TaskSemantics;
      isPreviewSnippet: boolean;
    }>
  ) => void | Promise<boolean>;
  publishRevision: (skillId: string, revisionId: string) => void;

  // Import & Mapping actions (P03 / P04)
  createImport: (payload: {
    file?: File;
    sidecar?: File;
    importerId?: string;
    fileName: string;
    manifestName?: string;
    format: ImportRecord['format'];
    fileSizeBytes: number;
    simulateDuplicate?: boolean;
    simulateAmbiguous?: boolean;
    simulateFail?: boolean;
    fileIdentity?: string;
  }) => ImportRecord | Promise<ImportRecord | null>;
  resolveImportInterpretation: (importId: string, role: TrackRole, domain: SourceDomain) => void;
  updateImportFields: (importId: string, fields: SourceFieldInfo[]) => void;
  retryFailedImport: (importId: string) => void;
  normalizeImport: (importId: string, options?: { importer_id?: string; options?: Record<string, unknown>; mapping_id?: string }) => Episode | null | Promise<Episode | null>;
  saveMappingTemplate: (payload: { name: string; description: string; format: string; fields: SourceFieldInfo[] }) => MappingTemplate | Promise<MappingTemplate | null>;
  linkEpisodeToSkill: (episodeId: string, skillId: string, importId?: string) => void;

  // Targets, Components & Environments (P05)
  registerComponent: (payload: Omit<ComponentDef, 'id' | 'lastProbedAt' | 'missingAssets'>) => ComponentDef;
  toggleComponentAvailability: (componentId: string) => void;
  probeComponent: (componentId: string) => void;
  saveEnvironmentRevision: (payload: { name: string; version: string; scene: string; description: string; componentIds: string[]; parentRevisionId?: string }) => EnvironmentRevision | Promise<EnvironmentRevision>;
  registerTarget: (payload: { alias: string; type: TargetDevice['type']; endpoint: string; model: string; hasGripper: boolean }) => TargetDevice;
  connectTarget: (targetId: string, opts: { readOnly: boolean; fingerprintConfirmed?: boolean; simulateMismatch?: boolean }) => { ok: boolean; message: string };
  disconnectTarget: (targetId: string) => void;
  toggleTargetDisabled: (targetId: string) => void;
  startCaptureRun: (targetId: string, channels: string[], notes: string) => RunRecord | null | Promise<RunRecord | null>;

  // Workbench & Plans (P06)
  generatePlan: (input: {
    skillId?: string | null;
    revisionId?: string | null;
    episodeId: string;
    parentRunId?: string | null;
    trackIds: string[];
    targetId: string;
    mode: ReplayMode;
    environmentRevisionId?: string | null;
    mappingId?: string | null;
    scenario?: 'normal' | 'warning' | 'lost_result' | 'rejected';
    clothInitialState?: string;
    params: Record<string, number | string | null>;
  }) => ExecutionPlan | Promise<ExecutionPlan>;
  startRunFromPlan: (planId: string, idempotencyKey: string, simulateLostResponse?: boolean) => LaunchResult | Promise<LaunchResult>;

  // Runs (P07 / P08)
  requestCancelRun: (runId: string) => void;
  confirmCancelRun: (runId: string) => void;
  finishRecordingRun: (runId: string) => void;
  simulateDisconnectRun: (runId: string) => void;
  reconnectRunStream: (runId: string) => void;
  injectDuplicateEvent: (runId: string) => void;
  recomputeFailedStep: (runId: string, newFriction: number) => RunRecord | null | Promise<RunRecord | null>;
  addRunAnnotation: (runId: string, ann: Omit<RunAnnotation, 'id' | 'createdAt' | 'author'>) => void | Promise<boolean>;

  // Utilities
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.skills && parsed.episodes && parsed.runs) {
        return {
          skills: parsed.skills,
          components: parsed.components ?? INITIAL_COMPONENTS,
          environments: parsed.environments ?? INITIAL_ENVIRONMENTS,
          episodes: parsed.episodes,
          imports: parsed.imports ?? INITIAL_IMPORTS,
          mappings: parsed.mappings ?? INITIAL_MAPPINGS,
          targets: parsed.targets ?? INITIAL_TARGETS,
          runs: parsed.runs,
          plans: parsed.plans ?? [],
          idempotencyMap: parsed.idempotencyMap ?? {},
          sessionRole: parsed.sessionRole ?? 'operator',
        };
      }
    }
  } catch {
    // Fallback to clean seed
  }
  return {
    skills: INITIAL_SKILLS,
    components: INITIAL_COMPONENTS,
    environments: INITIAL_ENVIRONMENTS,
    episodes: INITIAL_EPISODES,
    imports: INITIAL_IMPORTS,
    mappings: INITIAL_MAPPINGS,
    targets: INITIAL_TARGETS,
    runs: INITIAL_RUNS,
    plans: [],
    idempotencyMap: {},
    sessionRole: 'operator',
  };
}

function useShell(initialRoute: RouteState) {
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const [history, setHistory] = useState<RouteState[]>([
    initialRoute,
  ]);
  const route = history[history.length - 1];

  const [skillFilters, setSkillFilters] = useState<SkillFilters>({
    query: '',
    source: 'all',
    device: 'all',
    tag: 'all',
    archived: 'active',
    sort: 'recent',
  });

  const [toast, setToast] = useState<AppContextValue['toast']>(null);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((message: string, kind: 'info' | 'success' | 'warn' | 'error' = 'info') => {
    setToast({ message, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);

  const clearToast = () => setToast(null);

  // In-app page changes bypass the browser's beforeunload prompt.
  const draftDirty = useRef(false);
  const setDraftDirty = useCallback((dirty: boolean) => { draftDirty.current = dirty; }, []);
  const canLeave = () => !draftDirty.current || window.confirm('放弃未保存的草稿改动？');

  const navigate = (next: RouteState) => {
    if (!canLeave()) return;
    setHistory((prev) => [...prev.slice(-24), next]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const goBack = () => {
    if (!canLeave()) return;
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ page: 'skills' }]));
  };

  return { route, navigate, goBack, setDraftDirty, canLeave, theme, setTheme, toggleTheme, toast, notify, clearToast, skillFilters, setSkillFilters, setHistory };
}

function initialPage(): RouteState {
  const query = new URLSearchParams(location.search);
  const runId = query.get('run');
  const episodeId = query.get('episode');
  if (runId && /^run_[a-zA-Z0-9_-]+$/.test(runId)) return {page: 'run_detail', runId};
  if (episodeId && /^ep_[a-zA-Z0-9_-]+$/.test(episodeId)) return {page: 'data_inspect', episodeId};
  return { page: 'skills' };
}

function ApiProvider({children}: {children: React.ReactNode}) {
  const shell = useShell(initialPage());
  const { route, notify } = shell;
  const [role, setRole] = useState<SessionRole>('observer');
  const [connection, setConnection] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState('');
  const [reachable, setReachable] = useState(true);
  const library = useLibrary(notify, true);
  const plans = usePlans(notify, true);
  const { refreshPlans } = plans;
  const { refreshLibrary } = library;
  const refreshData = useCallback(async () => {
    await Promise.all([refreshPlans(), refreshLibrary()]);
  }, [refreshPlans, refreshLibrary]);
  const runtime = useRuns(notify, connection === 'ready' ? route.runId : undefined, plans.targets, refreshData);
  const { refreshRuns } = runtime;

  useEffect(() => {
    if (connection !== 'loading') return;
    let cancelled = false;
    async function init() {
      try {
        const account = await session();
        if (cancelled) return;
        const recovered = account.role === 'operator' ? await recoverLaunch() : undefined;
        await Promise.all([refreshData(), refreshRuns()]);
        if (cancelled) return;
        setRole(account.role);
        const current = recovered ?? account.active_runs[0];
        if (route.page === 'skills' && current) {
          shell.navigate({page: 'run_detail', runId: current});
        }
        setReachable(true);
        setConnection('ready');
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setConnection('failed');
      }
    }
    void init();
    return () => { cancelled = true; };
  }, [connection, refreshData, refreshRuns]);

  useEffect(() => {
    if (connection !== 'ready') return;
    const url = new URL(location.href);
    if (route.runId) url.searchParams.set('run', route.runId);
    else url.searchParams.delete('run');
    if (route.episodeId) url.searchParams.set('episode', route.episodeId);
    else url.searchParams.delete('episode');
    window.history.replaceState(null, '', url);
  }, [route.runId, route.episodeId, connection]);

  // Stay on the current page during a transient outage. Never infer a stop from an HTTP failure.
  useEffect(() => {
    if (connection !== 'ready') return;
    let cancelled = false;
    const check = async () => {
      try {
        const account = await session();
        if (cancelled) return;
        setRole(account.role);
        setReachable(true);
      } catch {
        if (!cancelled) setReachable(false);
      }
    };
    const timer = window.setInterval(check, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [connection]);

  const retry = () => { if (shell.canLeave()) setConnection('loading'); };
  if (connection !== 'ready') return (
    <main className="min-h-screen studio-canvas grid place-items-center">
      <section className="glass-panel rounded-2xl p-8 max-w-lg space-y-4">
        <h1 className="font-semibold text-xl">Robot Skills · 离线联调</h1>
        {connection === 'loading' ? <p>正在检查后端和会话…</p> : <>
          <p role="alert">无法载入后端数据。{error}</p>
          <button className="btn-primary-glow px-4 py-2" onClick={retry}>重新连接</button>
        </>}
      </section>
    </main>
  );
  return <AppContext.Provider value={{
    ...shell, ...library, ...plans, ...runtime, apiMode: true,
    backendReachable: reachable, setBackendReachable: retry, sessionRole: reachable ? role : 'observer',
    setSessionRole: next => {
      if (!observer && role === 'observer') return;
      const url = new URL(location.href);
      if (next === 'observer') url.searchParams.set('role', 'observer');
      else url.searchParams.delete('role');
      location.assign(url);
    },
    resetDemoData: retry,
  }}>{children}</AppContext.Provider>;
}

const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadInitialState(), []);

  const [skills, setSkills] = useState<Skill[]>(initial.skills);
  const [components, setComponents] = useState<ComponentDef[]>(initial.components);
  const [environments, setEnvironments] = useState<EnvironmentRevision[]>(initial.environments);
  const [episodes, setEpisodes] = useState<Episode[]>(initial.episodes);
  const [imports, setImports] = useState<ImportRecord[]>(initial.imports);
  const [mappings, setMappings] = useState<MappingTemplate[]>(initial.mappings);
  const [targets, setTargets] = useState<TargetDevice[]>(initial.targets);
  const [runs, setRuns] = useState<RunRecord[]>(initial.runs);
  const [plans, setPlans] = useState<ExecutionPlan[]>(initial.plans);
  const [idempotencyMap, setIdempotencyMap] = useState<Record<string, string>>(initial.idempotencyMap);
  const [sessionRole, setSessionRole] = useState<SessionRole>(initial.sessionRole);
  const [backendReachable, setBackendReachable] = useState(true);
  const { route, navigate, goBack, setDraftDirty, theme, setTheme, toggleTheme, toast, notify, clearToast, skillFilters, setSkillFilters, setHistory } =
    useShell({ page: 'run_detail', runId: 'run_sim_demo' });

  // Persist state (never stores passwords — R1 Pro password is never kept in state)
  useEffect(() => {
    try {
      const payload: PersistedState = {
        skills,
        components,
        environments,
        episodes,
        imports,
        mappings,
        targets,
        runs,
        plans,
        idempotencyMap,
        sessionRole,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
  }, [skills, components, environments, episodes, imports, mappings, targets, runs, plans, idempotencyMap, sessionRole]);

  // Simulated SSE ticker for active running tasks / read-only captures
  useEffect(() => {
    const hasActive = runs.some((r) => r.status === 'running' || r.status === 'queued');
    if (!hasActive) return;

    const timer = window.setInterval(() => {
      setRuns((prev) =>
        prev.map((run) => {
          if (run.status === 'queued') {
            const seq = run.lastSeq + 1;
            return {
              ...run,
              status: 'running',
              deviceResult: run.kind === 'capture' ? 'not_applicable' : 'accepted',
              updatedAt: nowStr(),
              lastSeq: seq,
              events: [
                ...run.events,
                {
                  runId: run.id,
                  seq,
                  type: 'run_started',
                  tNs: '100000000',
                  timestamp: timeOnly(),
                  payload: {
                    message: run.kind === 'capture' ? '只读采集通道已打开（无运动输出）' : '执行端已接收计划并开始回放',
                    severity: 'info',
                  },
                },
              ],
            };
          }

          if (run.status !== 'running') return run;

          if (run.kind === 'capture') {
            const samples = (run.recordedSamples ?? 0) + 25;
            const dur = Number((run.durationSec + 0.5).toFixed(1));
            return {
              ...run,
              recordedSamples: samples,
              durationSec: dur,
              updatedAt: nowStr(),
            };
          }

          // Replay progression
          const nextCount = Math.min(run.plannedCount, run.submittedCount + 80);
          const pct = Math.round((nextCount / run.plannedCount) * 100);
          const seq = run.lastSeq + 1;

          // Update sim steps if present
          const updatedSteps = run.steps.map((st, idx) => {
            if (st.origin === 'reused' && st.status === 'completed') return st;
            const stepThreshold = (idx + 1) * Math.floor(100 / Math.max(1, run.steps.length));
            if (pct >= stepThreshold) {
              return { ...st, status: 'completed' as const, progress: 100 };
            }
            if (pct >= idx * Math.floor(100 / Math.max(1, run.steps.length))) {
              return { ...st, status: 'running' as const, progress: Math.min(95, pct) };
            }
            return st;
          });

          if (nextCount >= run.plannedCount) {
            const finalTargetId = run.targetId;
            setTargets((ts) =>
              ts.map((t) => (t.id === finalTargetId && t.activeRunId === run.id ? { ...t, activeRunId: null, controlOwner: null } : t))
            );
            const isSim = run.mode === 'physics_replay' || run.mode === 'pose_replay';
            return {
              ...run,
              submittedCount: nextCount,
              status: 'completed',
              deviceResult: isSim ? 'completed' : 'accepted',
              archiveCompleteness: 'complete',
              updatedAt: nowStr(),
              endedAt: nowStr(),
              lastSeq: seq,
              steps: updatedSteps.map((s) => ({ ...s, status: 'completed', progress: 100 })),
              outputs:
                run.outputs.length > 0
                  ? run.outputs
                  : [
                      {
                        id: shortId('out'),
                        episodeId: isSim ? 'ep_sim_demo_01' : 'ep_real_obs_01',
                        trackId: isSim ? 'sim.command.arm' : 'real.observed.arm',
                        name: isSim ? '仿真导出控制指令 (本轮生成)' : '真机实测关节反馈 (本轮记录)',
                        role: isSim ? 'command' : 'observed',
                        domain: isSim ? 'sim' : 'real',
                        origin: isSim ? 'computed' : 'imported',
                        completeness: 'complete',
                        validRangeSec: [0, run.durationSec],
                        description: isSim ? '可用于下一步真机计划' : '可用于反向回放至 Isaac Sim 复盘',
                      },
                    ],
              events: [
                ...run.events,
                {
                  runId: run.id,
                  seq,
                  type: 'run_completed',
                  tNs: String(Math.round(run.durationSec * 1_000_000_000)),
                  timestamp: timeOnly(),
                  payload: {
                    message: `执行结束 (${nextCount}/${run.plannedCount})。任务效果仍为 unknown，等待人工标注。`,
                    severity: 'info',
                  },
                },
              ],
            };
          }

          return {
            ...run,
            submittedCount: nextCount,
            updatedAt: nowStr(),
            lastSeq: seq,
            steps: updatedSteps,
            events: [
              ...run.events,
              {
                runId: run.id,
                seq,
                type: 'step_progress',
                tNs: String(Math.round((pct / 100) * run.durationSec * 1_000_000_000)),
                timestamp: timeOnly(),
                payload: {
                  message: `执行进度 ${nextCount}/${run.plannedCount} (${pct}%)`,
                  progress: pct,
                  severity: 'info',
                },
              },
            ],
          };
        })
      );
    }, 1100);

    return () => window.clearInterval(timer);
  }, [runs]);

  const activeRun = useMemo(
    () => runs.find((r) => r.status === 'running' || r.status === 'queued' || r.status === 'cancel_requested') ?? null,
    [runs]
  );

  // --- Skill actions ---
  const createSkill: AppContextValue['createSkill'] = ({ name, description, tags, source, episodeId }) => {
    const id = shortId('skill');
    const revId = shortId('rev');
    const ts = nowStr();
    const ep = episodes.find((e) => e.id === episodeId);
    const rev: SkillRevision = {
      id: revId,
      skillId: id,
      version: 'v1.0',
      variant: '草稿版',
      parentRevisionId: null,
      status: 'draft',
      notes: '新建技能草稿',
      createdAt: ts,
      updatedAt: ts,
      episodeId: episodeId ?? null,
      environmentRevisionId: 'env_pick_cloth_v2',
      requiredComponents: ['comp_isaac_runner'],
      requiredCapabilities: ['robot_kinematics'],
      optionalCapabilities: [],
      modelProfile: ep?.robotCandidate || 'R1 Pro (双臂+右爪)',
      toolRequirements: [],
      durationSec: ep?.durationSec ?? 8.0,
      phases: ep?.phases ?? [
        { id: shortId('ph'), name: '接近', startSec: 0, endSec: 2 },
        { id: shortId('ph'), name: '执行', startSec: 2, endSec: 6 },
        { id: shortId('ph'), name: '撤回', startSec: 6, endSec: 8 },
      ],
      parameters: [
        {
          key: 'duration_sec',
          label: '动作时长',
          unit: 's',
          group: 'plan',
          defaultValue: ep?.durationSec ?? 8.0,
          min: 1,
          max: 30,
          step: 0.5,
          description: '目标执行时长',
        },
      ],
      semantics: ep?.semantics ?? {
        intent: null,
        targetObject: null,
        referenceFrame: null,
        leftTcp: null,
        rightTcp: null,
        graspAnchor: null,
        releaseAnchor: null,
        dataSource: '手动创建',
        confidence: 'unknown',
      },
      source,
    };
    const skill: Skill = {
      id,
      name: name.trim() || '未命名技能',
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || id,
      description: description.trim() || '新建空白技能草稿',
      tags: tags.length > 0 ? tags : ['草稿'],
      archived: false,
      compatibleModels: [rev.modelProfile],
      requiredParts: ['right_arm'],
      source,
      activeRevisionId: revId,
      revisions: [rev],
      lastUsedAt: ts,
      updatedAt: ts,
      lastRunId: null,
      lastTaskEffect: 'unknown',
    };
    setSkills((prev) => [skill, ...prev]);
    notify(`已创建技能「${skill.name}」草稿`, 'success');
    return skill;
  };

  const toggleArchiveSkill = (skillId: string) => {
    setSkills((prev) =>
      prev.map((s) => (s.id === skillId ? { ...s, archived: !s.archived, updatedAt: nowStr() } : s))
    );
    notify('技能归档状态已更新（历史运行引用仍保留）', 'info');
  };

  const cloneSkillFromRevision = (skillId: string, revisionId: string): Skill | null => {
    const srcSkill = skills.find((s) => s.id === skillId);
    const srcRev = srcSkill?.revisions.find((r) => r.id === revisionId);
    if (!srcSkill || !srcRev) return null;
    const newId = shortId('skill');
    const newRevId = shortId('rev');
    const ts = nowStr();
    const clonedRev: SkillRevision = {
      ...JSON.parse(JSON.stringify(srcRev)),
      id: newRevId,
      skillId: newId,
      version: 'v1.0',
      variant: `${srcRev.variant} 副本`,
      parentRevisionId: srcRev.id,
      status: 'draft',
      notes: `复制自 ${srcSkill.name} (${srcRev.version})`,
      createdAt: ts,
      updatedAt: ts,
    };
    const cloned: Skill = {
      ...srcSkill,
      id: newId,
      name: `${srcSkill.name} (副本)`,
      slug: `${srcSkill.slug}_copy`,
      archived: false,
      activeRevisionId: newRevId,
      revisions: [clonedRev],
      lastUsedAt: ts,
      updatedAt: ts,
      lastRunId: null,
      lastTaskEffect: 'unknown',
    };
    setSkills((prev) => [cloned, ...prev]);
    notify(`已从 ${srcRev.version} 生成技能副本`, 'success');
    return cloned;
  };

  const deriveRevision = (skillId: string, parentRevisionId: string, variant?: string, notes?: string): SkillRevision | null => {
    const targetSkill = skills.find((s) => s.id === skillId);
    const parent = targetSkill?.revisions.find((r) => r.id === parentRevisionId);
    if (!targetSkill || !parent) return null;

    const nextNum = targetSkill.revisions.length + 1;
    const ts = nowStr();
    const created: SkillRevision = {
      ...JSON.parse(JSON.stringify(parent)),
      id: shortId('rev'),
      version: `v${nextNum}.0`,
      variant: variant?.trim() || `派生版 ${nextNum}`,
      parentRevisionId: parent.id,
      status: 'draft',
      notes: notes?.trim() || `派生自 ${parent.version} (${parent.id})`,
      createdAt: ts,
      updatedAt: ts,
    };

    setSkills((prev) =>
      prev.map((s) =>
        s.id === skillId
          ? {
              ...s,
              revisions: [...s.revisions, created],
              activeRevisionId: created.id,
              updatedAt: ts,
            }
          : s
      )
    );
    notify(`已派生新修订 ${created.version}（父版本保持不可变）`, 'success');
    return created;
  };

  const updateDraftRevision: AppContextValue['updateDraftRevision'] = (skillId, revisionId, patch) => {
    setSkills((prev) =>
      prev.map((s) => {
        if (s.id !== skillId) return s;
        return {
          ...s,
          updatedAt: nowStr(),
          revisions: s.revisions.map((r) => {
            if (r.id !== revisionId || r.status === 'published') return r;
            return { ...r, ...patch, updatedAt: nowStr() };
          }),
        };
      })
    );
  };

  const publishRevision = (skillId: string, revisionId: string) => {
    setSkills((prev) =>
      prev.map((s) => {
        if (s.id !== skillId) return s;
        return {
          ...s,
          activeRevisionId: revisionId,
          updatedAt: nowStr(),
          revisions: s.revisions.map((r) =>
            r.id === revisionId ? { ...r, status: 'published', updatedAt: nowStr() } : r
          ),
        };
      })
    );
    notify('修订已发布并锁定（后续改动须派生新修订）', 'success');
  };

  // --- Imports & Mapping ---
  const createImport: AppContextValue['createImport'] = ({
    fileName,
    manifestName,
    format,
    simulateDuplicate,
    simulateAmbiguous,
    simulateFail,
    fileIdentity,
  }) => {
    const existing = simulateDuplicate
      ? imports[0]
      : imports.find((i) => i.fileName === fileName && !simulateAmbiguous);
    const id = shortId('imp');
    const hash = fileIdentity || existing?.fileIdentity || `sha256:${Math.random().toString(16).slice(2, 14)}`;
    const isDup = Boolean(existing);

    const record: ImportRecord = {
      id,
      fileName,
      manifestName,
      fileIdentity: hash,
      format,
      parser: `${format}_parser`,
      parserVersion: '1.2.0',
      status: simulateFail ? 'failed' : simulateAmbiguous ? 'needs_disambiguation' : 'ready_to_map',
      progress: simulateFail ? 35 : simulateAmbiguous ? 70 : 90,
      candidateInterpretations: simulateAmbiguous
        ? [
            { role: 'reference', domain: 'paper', label: '计划参考轨 (reference)', detail: '列数 5 与历史 NPZ 相同，缺少角色元数据头' },
            { role: 'observed', domain: 'real', label: '实测反馈轨 (observed)', detail: '检测到轻微噪声特征，需人工确认来源' },
          ]
        : [
            {
              role: format === 'mcap_r1pro' || format === 'xt_json' ? 'observed' : 'reference',
              domain: format === 'isaac_bundle' ? 'sim' : format === 'paper_npz' ? 'paper' : 'real',
              label: format === 'isaac_bundle' ? '仿真导出包 (command + observed)' : '自动识别单来源轨',
              detail: '来自配套清单与格式头校验',
            },
          ],
      selectedInterpretation: simulateAmbiguous
        ? undefined
        : {
            role: format === 'mcap_r1pro' || format === 'xt_json' ? 'observed' : 'reference',
            domain: format === 'isaac_bundle' ? 'sim' : format === 'paper_npz' ? 'paper' : 'real',
          },
      candidateRobots: ['R1 Pro (双臂+右爪)', '无夹爪单臂测试台'],
      durationSec: 8.0,
      duplicateOfImportId: isDup ? existing!.id : null,
      missingItems: simulateAmbiguous ? ['轨道角色元数据', '工具标定'] : [],
      duplicateItems: isDup ? [`与 ${existing!.fileName} (${existing!.fileIdentity}) 文件身份相同，未自动创建新技能`] : [],
      errorReason: simulateFail ? '缺少配套话题清单或关节维度不匹配，请补充 manifest 后重试。' : undefined,
      fields: [
        { sourceName: 'col_2_sh_pitch', index: 2, targetJoint: 'right_shoulder_pitch', role: simulateAmbiguous ? 'observed' : 'reference', unit: 'rad', sourceUnit: 'deg', conversion: 'unit_scale', samplePreview: [-0.35, -0.18, 0.11, 0.19], missingCount: 0 },
        { sourceName: 'col_0_sh_roll', index: 0, targetJoint: 'right_shoulder_roll', role: simulateAmbiguous ? 'observed' : 'reference', unit: 'rad', sourceUnit: 'rad', conversion: 'exact', samplePreview: [0.21, 0.56, 1.08, 0.55], missingCount: 0 },
        { sourceName: 'col_3_el_pitch', index: 3, targetJoint: 'right_elbow_pitch', role: simulateAmbiguous ? 'observed' : 'reference', unit: 'rad', sourceUnit: 'rad', conversion: 'exact', samplePreview: [0.85, 0.61, 0.38, 0.64], missingCount: 0 },
        { sourceName: 'col_1_wr_pitch', index: 1, targetJoint: 'right_wrist_pitch', role: simulateAmbiguous ? 'observed' : 'reference', unit: 'rad', sourceUnit: 'rad', conversion: 'exact', samplePreview: [0.12, 0.21, 0.35, 0.19], missingCount: 0 },
        { sourceName: 'col_4_gripper', index: 4, targetJoint: 'right_gripper_width', role: simulateAmbiguous ? 'observed' : 'reference', unit: 'm', sourceUnit: 'mm', conversion: 'approx', samplePreview: [0.08, 0.08, 0.012, null], missingCount: 1 },
      ],
      rawColumnCount: 5,
      normalizedEpisodeId: null,
      createdAt: nowStr(),
      source: format === 'isaac_bundle' ? 'sim' : format === 'paper_npz' ? 'paper' : 'real',
      purpose: isDup ? '重复文件复用检查' : simulateAmbiguous ? '待消歧来源确认' : '待映射检查',
      linkedSkillIds: [],
      hasTimestampJitter: Boolean(simulateAmbiguous),
      hasRepeatedTimestamps: false,
    };
    setImports((prev) => [record, ...prev]);
    if (isDup) {
      notify(`检测到重复文件 (${existing!.fileName})，不会自动创建新技能`, 'warn');
    } else if (simulateFail) {
      notify('导入解析失败，请修正后重试', 'error');
    } else if (simulateAmbiguous) {
      notify('存在多种合理轨道解释，请先在轨迹数据页确认来源', 'warn');
    } else {
      notify(`已上传并解析「${fileName}」`, 'success');
    }
    return record;
  };

  const resolveImportInterpretation = (importId: string, role: TrackRole, domain: SourceDomain) => {
    setImports((prev) =>
      prev.map((imp) =>
        imp.id === importId
          ? {
              ...imp,
              selectedInterpretation: { role, domain },
              source: domain,
              status: imp.normalizedEpisodeId ? 'normalized' : 'ready_to_map',
              progress: imp.normalizedEpisodeId ? 100 : 88,
              fields: imp.fields.map((f) => ({ ...f, role })),
            }
          : imp
      )
    );
    notify(`已确认轨道含义：${role} (${domain})`, 'success');
  };

  const updateImportFields = (importId: string, fields: SourceFieldInfo[]) => {
    setImports((prev) => prev.map((imp) => (imp.id === importId ? { ...imp, fields } : imp)));
  };

  const retryFailedImport = (importId: string) => {
    setImports((prev) =>
      prev.map((imp) =>
        imp.id === importId
          ? { ...imp, status: 'ready_to_map', progress: 90, errorReason: undefined }
          : imp
      )
    );
    notify('已重新解析并保留原始文件身份', 'success');
  };

  const normalizeImport = (importId: string): Episode | null => {
    const imp = imports.find((i) => i.id === importId);
    if (!imp) return null;
    const epId = imp.normalizedEpisodeId || shortId('ep');
    const role = imp.selectedInterpretation?.role ?? imp.fields[0]?.role ?? 'observed';
    const domain = imp.selectedInterpretation?.domain ?? imp.source;
    const baseSamples = episodes[role === 'observed' ? 2 : 0].samples;
    const ep: Episode = {
      id: epId,
      title: `${imp.fileName} (${role})`,
      domain,
      parser: imp.parser,
      parserVersion: imp.parserVersion,
      robotCandidate: imp.candidateRobots[0] ?? 'R1 Pro (双臂+右爪)',
      durationSec: imp.durationSec,
      isSnippet: imp.durationSec < 5,
      createdAt: nowStr(),
      sourceImportId: imp.id,
      parentRunId: null,
      hasModelAsset: true,
      clothDataMode: 'none',
      tracks: [
        {
          id: `${domain}.${role}.arm`,
          name: `归一化右臂轨道 (${role})`,
          role,
          domain,
          part: 'right_arm',
          unit: 'rad',
          frame: 'r1pro_base_link',
          controlMode: role === 'observed' ? 'telemetry' : 'joint_position',
          sampleRateHz: 50,
          validRangeSec: [0, imp.durationSec],
          channels: imp.fields.filter((f) => f.targetJoint !== 'right_gripper_width').map((f) => f.targetJoint),
          origin: 'imported',
        },
        ...(imp.fields.some((f) => f.targetJoint === 'right_gripper_width')
          ? [
              {
                id: `${domain}.${role}.gripper`,
                name: `归一化右爪轨道 (${role})`,
                role,
                domain,
                part: 'right_gripper',
                unit: 'm',
                frame: 'right_gripper_tcp',
                controlMode: role === 'observed' ? 'telemetry' : 'width_position',
                sampleRateHz: 50,
                validRangeSec: [0, imp.durationSec] as [number, number],
                channels: ['right_gripper_width'],
                origin: 'imported' as const,
              },
            ]
          : []),
      ],
      phases: episodes[0].phases,
      semantics: {
        intent: `由 ${imp.fileName} 归一化生成的标准轨迹`,
        targetObject: null,
        referenceFrame: 'r1pro_base_link',
        leftTcp: null,
        rightTcp: null,
        graspAnchor: null,
        releaseAnchor: null,
        dataSource: imp.fileName,
        confidence: role === 'reference' ? 'high' : 'medium',
      },
      samples: baseSamples,
      events: [
        { t: 1.44, label: '闭爪阶段', kind: 'gripper' },
        { t: 5.76, label: '释放阶段', kind: 'gripper' },
      ],
      notes: '已按列名与单位重新归一化（缺失值保持 null，未覆盖原始文件）。',
    };

    setEpisodes((prev) => [ep, ...prev.filter((e) => e.id !== epId)]);
    setImports((prev) =>
      prev.map((i) =>
        i.id === importId
          ? {
              ...i,
              status: 'normalized',
              progress: 100,
              normalizedEpisodeId: epId,
              conversionReport: {
                channelsBefore: i.rawColumnCount,
                channelsAfter: i.fields.filter((f) => f.conversion !== 'unmatched').length,
                durationBeforeSec: i.durationSec,
                durationAfterSec: i.durationSec,
                timeCorrectionNote: i.hasTimestampJitter
                  ? '保留原始时间戳并记录抖动警告'
                  : '时间轴单调连续',
                gripperSemantic: 'width_position (m)',
                convertedAt: nowStr(),
                approxCount: i.fields.filter((f) => f.conversion === 'approx').length,
                missingCount: i.fields.reduce((a, b) => a + b.missingCount, 0),
              },
            }
          : i
      )
    );
    notify(`已完成归一化并生成标准轨迹 ${epId}`, 'success');
    return ep;
  };

  const saveMappingTemplate: AppContextValue['saveMappingTemplate'] = ({ name, description, format, fields }) => {
    const tpl: MappingTemplate = {
      id: shortId('map'),
      name,
      description,
      format,
      rules: fields.map((f) => ({ sourceName: f.sourceName, targetJoint: f.targetJoint, role: f.role, unit: f.unit })),
      createdAt: nowStr(),
    };
    setMappings((prev) => [tpl, ...prev]);
    notify(`已保存映射模板「${name}」`, 'success');
    return tpl;
  };

  const linkEpisodeToSkill = (episodeId: string, skillId: string, importId?: string) => {
    setImports((prev) =>
      prev.map((imp) =>
        imp.id === importId && !imp.linkedSkillIds.includes(skillId)
          ? { ...imp, linkedSkillIds: [...imp.linkedSkillIds, skillId] }
          : imp
      )
    );
    notify(`已关联轨迹 ${episodeId} 至技能（草稿修订可引用）`, 'success');
  };

  // --- Targets, Components, Environments ---
  const registerComponent: AppContextValue['registerComponent'] = (payload) => {
    const comp: ComponentDef = {
      ...payload,
      id: shortId('comp'),
      missingAssets: [],
      lastProbedAt: nowStr(),
    };
    setComponents((prev) => [...prev, comp]);
    notify(`已登记新组件「${comp.name}」（无需新增页面）`, 'success');
    return comp;
  };

  const toggleComponentAvailability = (componentId: string) => {
    setComponents((prev) =>
      prev.map((c) => {
        if (c.id !== componentId) return c;
        const nextAvail = !c.available;
        return {
          ...c,
          available: nextAvail,
          missingAssets: nextAvail ? [] : [`${c.implementation}_runtime.so`],
          diagnostics: nextAvail ? '组件检测就绪' : '模拟组件离线 / 缺失（完整物理仿真将被拦截）',
          lastProbedAt: nowStr(),
        };
      })
    );
    notify('组件可用性已切换，相关计划兼容性将实时重新计算', 'warn');
  };

  const probeComponent = (componentId: string) => {
    setComponents((prev) =>
      prev.map((c) =>
        c.id === componentId
          ? {
              ...c,
              lastProbedAt: nowStr(),
              diagnostics: c.available ? `复查通过 (${timeOnly()})` : `复查失败：缺少 ${c.missingAssets.join(', ') || '运行库'}`,
            }
          : c
      )
    );
    notify('已完成单组件复查', 'info');
  };

  const saveEnvironmentRevision: AppContextValue['saveEnvironmentRevision'] = (payload) => {
    const env: EnvironmentRevision = {
      id: shortId('env'),
      name: payload.name,
      version: payload.version,
      scene: payload.scene,
      description: payload.description,
      runnerId: 'runner_gpu_a',
      componentIds: payload.componentIds,
      steps: payload.componentIds.map((cid, idx) => {
        const comp = components.find((c) => c.id === cid);
        return {
          stepId: `step_${cid}`,
          name: comp?.name ?? cid,
          componentId: cid,
          dependsOn: idx === 0 ? [] : [`step_${payload.componentIds[0]}`],
          required: !comp?.optional,
          bindings: `${(comp?.inputs ?? []).join(', ')} -> ${(comp?.outputs ?? []).join(', ')}`,
        };
      }),
      createdAt: nowStr(),
    };
    setEnvironments((prev) => [env, ...prev]);
    notify(`已保存环境配置新修订 ${env.name} (${env.version})`, 'success');
    return env;
  };

  const registerTarget: AppContextValue['registerTarget'] = ({ alias, type, endpoint, model, hasGripper }) => {
    const tgt: TargetDevice = {
      id: shortId('target'),
      alias,
      type,
      endpoint,
      accessMethod: type === 'r1_pro' ? '后端托管绑定' : type === 'isaac_sim' ? 'gRPC 运行器' : '整轨测试适配器',
      model,
      tools: hasGripper ? ['right_parallel_gripper_v2'] : [],
      platformReachable: true,
      connected: false,
      readOnly: true,
      feedbackAvailable: true,
      controlOwner: null,
      activeRunId: null,
      rwParts: hasGripper ? ['right_arm', 'right_gripper'] : ['right_arm'],
      readOnlyParts: ['joint_states'],
      supportedModes: type === 'isaac_sim' ? ['pose_replay', 'physics_replay'] : ['hardware_replay'],
      samplingHz: type === 'single_arm_test' ? 25 : 50,
      lastUpdatedAt: nowStr(),
      disabled: false,
      missingPartsReason: hasGripper ? undefined : '未配置 right_gripper 部件',
    };
    setTargets((prev) => [...prev, tgt]);
    notify(`已登记设备「${alias}」`, 'success');
    return tgt;
  };

  const connectTarget: AppContextValue['connectTarget'] = (targetId, { readOnly, fingerprintConfirmed, simulateMismatch }) => {
    const t = targets.find((x) => x.id === targetId);
    if (!t) return { ok: false, message: '设备不存在' };
    if (t.type === 'r1_pro' && simulateMismatch) {
      setTargets((prev) =>
        prev.map((x) =>
          x.id === targetId
            ? { ...x, connected: false, fingerprintStatus: 'mismatch', lastUpdatedAt: nowStr() }
            : x
        )
      );
      return { ok: false, message: '主机指纹不匹配！已拒绝连接（密码未保存至浏览器）。' };
    }
    if (t.type === 'r1_pro' && !fingerprintConfirmed) {
      return { ok: false, message: '首次连接 R1 Pro 需核对并确认主机指纹。' };
    }
    setTargets((prev) =>
      prev.map((x) =>
        x.id === targetId
          ? {
              ...x,
              connected: true,
              readOnly,
              fingerprintStatus: x.type === 'r1_pro' ? 'verified' : x.fingerprintStatus,
              lastUpdatedAt: nowStr(),
            }
          : x
      )
    );
    notify(`已${readOnly ? '只读' : '控制'}连接「${t.alias}」（连接不会触发动作）`, 'success');
    return { ok: true, message: '连接成功' };
  };

  const disconnectTarget = (targetId: string) => {
    setTargets((prev) =>
      prev.map((x) => (x.id === targetId ? { ...x, connected: false, lastUpdatedAt: nowStr() } : x))
    );
    notify('设备连接已断开（不会停止已运行的独立任务）', 'info');
  };

  const toggleTargetDisabled = (targetId: string) => {
    setTargets((prev) =>
      prev.map((x) => (x.id === targetId ? { ...x, disabled: !x.disabled, connected: x.disabled ? x.connected : false } : x))
    );
  };

  const startCaptureRun = (targetId: string, channels: string[], notes: string): RunRecord | null => {
    const tgt = targets.find((t) => t.id === targetId);
    if (!tgt) return null;
    if (sessionRole === 'observer') {
      notify('当前为观察者会话，只读不可发起采集', 'warn');
      return null;
    }
    const id = shortId('run_cap');
    const ts = nowStr();
    const run: RunRecord = {
      id,
      kind: 'capture',
      direction: 'real_capture',
      skillId: null,
      revisionId: null,
      planId: null,
      episodeId: 'ep_real_obs_01',
      parentRunId: null,
      upstreamGroupId: id,
      targetId: tgt.id,
      targetAlias: tgt.alias,
      idempotencyKey: shortId('idem'),
      status: 'running',
      deviceResult: 'not_applicable',
      taskEffect: 'unknown',
      archiveCompleteness: 'pending',
      startedAt: ts,
      updatedAt: ts,
      submittedCount: 0,
      plannedCount: 0,
      recordedSamples: 0,
      durationSec: 0,
      anomalyCategory: 'none',
      paramsSnapshot: {},
      writeParts: [],
      channels,
      lastSeq: 1,
      ownerSession: 'ws-local-01',
      streamConnected: true,
      captureNotes: notes,
      steps: [],
      outputs: [],
      annotations: [],
      events: [
        {
          runId: id,
          seq: 1,
          type: 'run_started',
          tNs: '0',
          timestamp: timeOnly(),
          payload: { message: `开始只读录制（${channels.join(', ')}），无运动输出`, severity: 'info' },
        },
      ],
    };
    setRuns((prev) => [run, ...prev]);
    setTargets((prev) =>
      prev.map((t) => (t.id === targetId ? { ...t, activeRunId: id, controlOwner: 'ws-local-01 (只读录制)' } : t))
    );
    notify(`已启动只读录制 ${id}（刷新页面可恢复）`, 'success');
    return run;
  };

  // --- Workbench Plans & Execution ---
  const generatePlan: AppContextValue['generatePlan'] = (input) => {
    const ep = episodes.find((e) => e.id === input.episodeId);
    const tgt = targets.find((t) => t.id === input.targetId);
    const rev = skills.flatMap((s) => s.revisions).find((r) => r.id === input.revisionId);
    const env = environments.find((e) => e.id === (input.environmentRevisionId || rev?.environmentRevisionId || 'env_pick_cloth_v2'));
    const selectedTracks = ep?.tracks.filter((tr) => input.trackIds.includes(tr.id)) ?? [];

    const missingDependencies: string[] = [];
    const unsupportedItems: string[] = [];
    const approximations: string[] = [];

    if (!tgt || tgt.disabled) {
      unsupportedItems.push('目标设备未选择或已停用');
    } else if (!tgt.supportedModes.includes(input.mode)) {
      unsupportedItems.push(`目标「${tgt.alias}」不支持 ${input.mode} 模式`);
    }

    const requiresGripper =
      selectedTracks.some((tr) => tr.part === 'right_gripper') ||
      rev?.requiredCapabilities.includes('gripper_drive') ||
      false;

    if (tgt && requiresGripper && !tgt.rwParts.includes('right_gripper')) {
      missingDependencies.push('right_gripper（目标设备缺少夹爪执行部件）');
      unsupportedItems.push(`无法在「${tgt.alias}」上执行夹爪动作：${tgt.missingPartsReason || '缺少夹爪'}`);
    }

    // Track role strict validation: observed CANNOT be used as hardware_replay target!
    const hasControlTrack = selectedTracks.some((tr) => tr.role === 'command' || tr.role === 'reference');
    const onlyObserved = selectedTracks.length > 0 && selectedTracks.every((tr) => tr.role === 'observed');

    if (input.mode === 'hardware_replay' && onlyObserved) {
      unsupportedItems.push('所选轨道均为实测反馈 (observed)，平台不会自动将其升级为真机控制目标');
    } else if (input.mode === 'hardware_replay' && !hasControlTrack) {
      unsupportedItems.push('真机回放需要至少一条 command 或 reference 控制轨道');
    }

    // Full cloth physics replay requires libuipc!
    if (input.mode === 'physics_replay' && (rev?.requiredComponents.includes('comp_libuipc') || input.skillId === 'skill_pick_cloth')) {
      const libuipc = components.find((c) => c.id === 'comp_libuipc');
      if (!libuipc || !libuipc.available) {
        missingDependencies.push('libuipc 布料求解器（离线/缺失）');
        unsupportedItems.push('完整捡布物理重算需要 libuipc，当前不可执行（请切换至仅姿态复现或恢复求解器）');
      }
    }

    if (ep?.isSnippet) {
      approximations.push('当前输入为历史片段，非完整动作序列');
    }
    if (ep?.domain === 'paper') {
      approximations.push('部分来源字段存在 deg→rad / mm→m 单位换算');
    }

    const writeParts =
      input.mode === 'pose_replay'
        ? ['right_arm', 'right_gripper'].filter((p) => !tgt || tgt.rwParts.includes(p))
        : input.mode === 'physics_replay'
        ? ['right_arm', 'right_gripper', 'cloth_mesh']
        : ['right_arm', ...(requiresGripper ? ['right_gripper'] : [])]; // Never chassis!

    const durationSec = Number(input.params.duration_sec ?? ep?.durationSec ?? 8.0);
    const hz = tgt?.samplingHz ?? 50;
    const ready = missingDependencies.length === 0 && unsupportedItems.length === 0;

    const plan: ExecutionPlan = {
      id: shortId('plan'),
      createdAt: nowStr(),
      skillId: input.skillId ?? null,
      revisionId: input.revisionId ?? null,
      episodeId: input.episodeId,
      parentRunId: input.parentRunId ?? ep?.parentRunId ?? null,
      trackIds: input.trackIds,
      targetId: input.targetId,
      mode: input.mode,
      environmentRevisionId: env?.id ?? null,
      mappingId: input.mappingId ?? 'map_demo_1',
      clothInitialState: input.clothInitialState || 'tabletop_square_32cm_flat',
      params: input.params,
      ready,
      statusReason: ready ? '所有依赖与写入部件校验通过，可发起一次运行' : unsupportedItems[0] || missingDependencies[0],
      missingDependencies,
      writeParts,
      channels: selectedTracks.flatMap((t) => t.channels),
      controlMode: input.mode === 'pose_replay' ? 'kinematic_pose' : 'joint_position',
      plannedDurationSec: durationSec,
      frequencyHz: hz,
      batchCount: Math.round(durationSec * hz) + 1,
      approximations,
      unsupportedItems,
      diffSummary: [
        {
          label: '动作时长',
          before: `${ep?.durationSec ?? 8.0} s`,
          after: `${durationSec} s`,
        },
        {
          label: '右爪闭合开度',
          before: `${rev?.parameters.find((p) => p.key === 'right_gripper_close_m')?.defaultValue ?? '未设定'} m`,
          after: `${input.params.right_gripper_close_m ?? '未设定'} m`,
        },
        {
          label: '写入部件范围',
          before: '底盘/左臂隔离',
          after: writeParts.join(', '),
        },
      ],
      steps:
        input.mode === 'physics_replay' && env
          ? env.steps.map((s) => ({
              stepId: s.stepId,
              name: s.name,
              componentId: s.componentId,
              required: s.required,
              willCompute: true,
              originNote: '本轮新求解 (computed)',
            }))
          : input.mode === 'pose_replay'
          ? [
              {
                stepId: 'step_pose_replay',
                name: 'Isaac 实测姿态复现（不含布料求解）',
                componentId: 'comp_isaac_runner',
                required: true,
                willCompute: true,
                originNote: '仅姿态复现（如勾选布料重算则标为推算）',
              },
            ]
          : [
              {
                stepId: 'step_hw_dispatch',
                name: '真机控制轨校验与下发',
                componentId: input.targetId,
                required: true,
                willCompute: false,
                originNote: '写入部件不含底盘',
              },
            ],
    };

    setPlans((prev) => [plan, ...prev]);
    return plan;
  };

  const startRunFromPlan: AppContextValue['startRunFromPlan'] = (planId, idempotencyKey) => {
    if (sessionRole === 'observer') {
      return { run: null, error: '当前为观察者会话，只读不可发起执行' };
    }
    // Check idempotency key deduplication (C06/F08!)
    const existingRunId = idempotencyMap[idempotencyKey];
    if (existingRunId) {
      const existing = runs.find((r) => r.id === existingRunId) ?? null;
      if (existing) {
        notify(`幂等去重：已找回原运行 ${existing.id}（无重复发令）`, 'info');
        return { run: existing, deduplicated: true };
      }
    }

    const plan = plans.find((p) => p.id === planId);
    if (!plan) return { run: null, error: '执行计划不存在' };
    if (!plan.ready) return { run: null, error: `计划未就绪：${plan.statusReason}` };

    const tgt = targets.find((t) => t.id === plan.targetId);
    if (!tgt) return { run: null, error: '目标设备不存在' };
    if (tgt.activeRunId) {
      return {
        run: null,
        error: `控制权冲突：设备「${tgt.alias}」正被运行 ${tgt.activeRunId} 占用`,
        conflictRunId: tgt.activeRunId,
      };
    }

    const id = shortId('run');
    const ts = nowStr();
    const rev = skills.flatMap((s) => s.revisions).find((r) => r.id === plan.revisionId);
    const direction: RunRecord['direction'] =
      plan.mode === 'pose_replay'
        ? 'real_to_sim'
        : plan.mode === 'hardware_replay'
        ? 'sim_to_real'
        : 'sim_only';

    const newRun: RunRecord = {
      id,
      kind: 'replay',
      mode: plan.mode,
      direction,
      skillId: plan.skillId ?? null,
      revisionId: plan.revisionId ?? null,
      revisionVersion: rev?.version,
      planId: plan.id,
      episodeId: plan.episodeId,
      parentRunId: plan.parentRunId ?? null,
      upstreamGroupId: plan.parentRunId || plan.episodeId,
      targetId: tgt.id,
      targetAlias: tgt.alias,
      environmentRevisionId: plan.environmentRevisionId,
      idempotencyKey,
      status: 'queued',
      deviceResult: 'pending',
      taskEffect: 'unknown',
      archiveCompleteness: 'pending',
      startedAt: ts,
      updatedAt: ts,
      submittedCount: 0,
      plannedCount: plan.batchCount,
      durationSec: plan.plannedDurationSec,
      anomalyCategory: 'none',
      paramsSnapshot: { ...plan.params },
      writeParts: plan.writeParts,
      channels: plan.channels,
      lastSeq: 1,
      ownerSession: 'ws-local-01',
      streamConnected: true,
      simMetrics:
        plan.mode === 'physics_replay'
          ? { palmMinZ: 0.14, clothMinZ: 0.02, peakContactForceN: 7.2, gripperCloseRatio: 0.88, releaseClearanceCm: 11.4 }
          : undefined,
      steps: plan.steps.map((s) => ({
        stepId: s.stepId,
        name: s.name,
        componentId: s.componentId,
        solverVersion: components.find((c) => c.id === s.componentId)?.version ?? '1.0.0',
        status: 'pending',
        origin: 'computed',
        progress: 0,
        inputSummary: plan.episodeId,
        outputSummary: '待输出',
        validRangeSec: [0, plan.plannedDurationSec],
      })),
      outputs: [],
      annotations: [],
      events: [
        {
          runId: id,
          seq: 1,
          type: 'run_created',
          tNs: '0',
          timestamp: timeOnly(),
          payload: {
            message: `由计划 ${plan.id} 创建运行（幂等键 ${idempotencyKey.slice(0, 12)}）`,
            severity: 'info',
          },
        },
      ],
    };

    setIdempotencyMap((prev) => ({ ...prev, [idempotencyKey]: id }));
    setRuns((prev) => [newRun, ...prev]);
    setTargets((prev) =>
      prev.map((t) => (t.id === tgt.id ? { ...t, activeRunId: id, controlOwner: 'ws-local-01' } : t))
    );
    notify(`已启动运行 ${id}`, 'success');
    return { run: newRun };
  };

  // --- Run controls (P08) ---
  const requestCancelRun = (runId: string) => {
    if (sessionRole === 'observer') {
      notify('观察者会话不可取消运行', 'warn');
      return;
    }
    setRuns((prev) =>
      prev.map((r) => {
        if (r.id !== runId || (r.status !== 'running' && r.status !== 'queued')) return r;
        const seq = r.lastSeq + 1;
        return {
          ...r,
          status: 'cancel_requested',
          anomalyCategory: 'cancel_pending',
          updatedAt: nowStr(),
          lastSeq: seq,
          events: [
            ...r.events,
            {
              runId: r.id,
              seq,
              type: 'cancel_requested',
              tNs: String(Math.round(r.durationSec * 1e9)),
              timestamp: timeOnly(),
              payload: { message: '已请求取消，等待执行端确认（不会提前显示已停机）', severity: 'warn' },
            },
          ],
        };
      })
    );
    notify('已发送取消请求，等待执行端确认', 'warn');
  };

  const confirmCancelRun = (runId: string) => {
    setRuns((prev) =>
      prev.map((r) => {
        if (r.id !== runId || r.status !== 'cancel_requested') return r;
        const seq = r.lastSeq + 1;
        setTargets((ts) => ts.map((t) => (t.activeRunId === r.id ? { ...t, activeRunId: null, controlOwner: null } : t)));
        return {
          ...r,
          status: 'cancelled',
          deviceResult: 'cancelled',
          archiveCompleteness: 'partial',
          updatedAt: nowStr(),
          endedAt: nowStr(),
          lastSeq: seq,
          events: [
            ...r.events,
            {
              runId: r.id,
              seq,
              type: 'run_cancelled',
              tNs: String(Math.round(r.durationSec * 1e9)),
              timestamp: timeOnly(),
              payload: { message: '执行端已确认取消停机，已保存部分记录', severity: 'info' },
            },
          ],
        };
      })
    );
    notify('执行端已确认取消', 'info');
  };

  const finishRecordingRun = (runId: string) => {
    if (sessionRole === 'observer') {
      notify('观察者会话不可结束录制', 'warn');
      return;
    }
    const epId = 'ep_real_obs_01';
    setRuns((prev) =>
      prev.map((r) => {
        if (r.id !== runId || r.kind !== 'capture') return r;
        const seq = r.lastSeq + 1;
        setTargets((ts) => ts.map((t) => (t.activeRunId === r.id ? { ...t, activeRunId: null, controlOwner: null } : t)));
        return {
          ...r,
          status: 'completed',
          deviceResult: 'not_applicable',
          archiveCompleteness: 'complete',
          updatedAt: nowStr(),
          endedAt: nowStr(),
          lastSeq: seq,
          outputs: [
            {
              id: shortId('out_cap'),
              episodeId: epId,
              trackId: 'real.observed.arm',
              name: '只读采集实测轨 (右臂)',
              role: 'observed',
              domain: 'real',
              origin: 'imported',
              completeness: 'complete',
              validRangeSec: [0, Math.max(4, r.durationSec)],
              description: '已同步至轨迹数据列表，可送入 Isaac Sim 复现',
            },
          ],
          events: [
            ...r.events,
            {
              runId: r.id,
              seq,
              type: 'recording_finished',
              tNs: String(Math.round(r.durationSec * 1e9)),
              timestamp: timeOnly(),
              payload: { message: `只读录制已结束，共采集 ${r.recordedSamples ?? 0} 帧`, severity: 'info' },
            },
          ],
        };
      })
    );
    notify('只读录制已结束并归档', 'success');
  };

  const simulateDisconnectRun = (runId: string) => {
    setRuns((prev) =>
      prev.map((r) =>
        r.id === runId
          ? {
              ...r,
              streamConnected: false,
              anomalyCategory: 'disconnected',
              events: [
                ...r.events,
                {
                  runId: r.id,
                  seq: r.lastSeq + 1,
                  type: 'warning',
                  tNs: '0',
                  timestamp: timeOnly(),
                  payload: { message: 'SSE 事件流短暂断开（不代表设备已停止）', severity: 'warn' },
                },
              ],
              lastSeq: r.lastSeq + 1,
            }
          : r
      )
    );
  };

  const reconnectRunStream = (runId: string) => {
    setRuns((prev) =>
      prev.map((r) =>
        r.id === runId
          ? {
              ...r,
              streamConnected: true,
              events: [
                ...r.events,
                {
                  runId: r.id,
                  seq: r.lastSeq + 1,
                  type: 'warning',
                  tNs: '0',
                  timestamp: timeOnly(),
                  payload: { message: `已按 after=${r.lastSeq} 重连事件流，补齐缺口并恢复同一运行`, severity: 'info' },
                },
              ],
              lastSeq: r.lastSeq + 1,
            }
          : r
      )
    );
    notify('事件流已按原运行 ID 与序号恢复', 'success');
  };

  const injectDuplicateEvent = (runId: string) => {
    notify('已收到重复 seq 事件并自动丢弃（无状态重复推进）', 'info');
  };

  const recomputeFailedStep = (runId: string, newFriction: number): RunRecord | null => {
    const src = runs.find((r) => r.id === runId);
    if (!src) return null;
    const id = shortId('run_recomp');
    const ts = nowStr();
    const newRun: RunRecord = {
      ...JSON.parse(JSON.stringify(src)),
      id,
      parentRunId: src.id,
      idempotencyKey: shortId('idem_rc'),
      status: 'running',
      deviceResult: 'pending',
      taskEffect: 'unknown',
      archiveCompleteness: 'pending',
      anomalyCategory: 'none',
      startedAt: ts,
      updatedAt: ts,
      endedAt: undefined,
      submittedCount: 120,
      paramsSnapshot: { ...src.paramsSnapshot, cloth_friction: newFriction },
      lastSeq: 2,
      steps: [
        {
          stepId: 'step_robot_motion',
          name: '机器人运动求解',
          componentId: 'comp_isaac_runner',
          solverVersion: '4.2.0',
          status: 'completed',
          origin: 'reused',
          sourceRunId: src.id,
          progress: 100,
          inputSummary: `复用 ${src.id} 未变化的机器人轨迹`,
          outputSummary: 'robot_state (reused)',
          validRangeSec: [0, src.durationSec],
        },
        {
          stepId: 'step_cloth_contact',
          name: 'libuipc 布料接触求解',
          componentId: 'comp_libuipc',
          solverVersion: '0.9.4',
          status: 'running',
          origin: 'computed',
          progress: 30,
          inputSummary: `重算布料初态 (μ=${newFriction})`,
          outputSummary: '求解中…',
          validRangeSec: [0, src.durationSec],
        },
        {
          stepId: 'step_bundle_compose',
          name: '多轨结果合成导出',
          componentId: 'comp_synthesizer',
          solverVersion: '1.0.2',
          status: 'pending',
          origin: 'computed',
          progress: 0,
          inputSummary: '等待接触求解完成',
          outputSummary: '待输出',
        },
      ],
      events: [
        { runId: id, seq: 1, type: 'run_created', tNs: '0', timestamp: timeOnly(), payload: { message: `从 ${src.id} 派生重算运行（不触发真机，不覆盖原结果）`, severity: 'info' } },
        { runId: id, seq: 2, type: 'step_started', tNs: '500000000', timestamp: timeOnly(), payload: { message: `复用上游机器人部分，使用 μ=${newFriction} 重算 libuipc 接触`, severity: 'info' } },
      ],
      annotations: [],
    };
    setRuns((prev) => [newRun, ...prev]);
    notify(`已创建重算运行 ${id}（复用上游机器人运动部分）`, 'success');
    return newRun;
  };

  const addRunAnnotation: AppContextValue['addRunAnnotation'] = (runId, ann) => {
    if (sessionRole === 'observer') {
      notify('观察者会话不可写入人工标注', 'warn');
      return;
    }
    const created: RunAnnotation = {
      ...ann,
      id: shortId('ann'),
      author: '操作员 (本地会话)',
      createdAt: nowStr(),
    };
    setRuns((prev) =>
      prev.map((r) => {
        if (r.id !== runId) return r;
        const seq = r.lastSeq + 1;
        return {
          ...r,
          taskEffect: ann.overall,
          updatedAt: nowStr(),
          lastSeq: seq,
          annotations: [created, ...r.annotations],
          events: [
            ...r.events,
            {
              runId: r.id,
              seq,
              type: 'annotation_added',
              tNs: '0',
              timestamp: timeOnly(),
              payload: { message: `新增人工标注：${ann.overall}（${ann.note || '无说明'}）`, severity: 'info' },
            },
          ],
        };
      })
    );
    notify(`已保存人工实验标注：${ann.overall}`, 'success');
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setSkills(INITIAL_SKILLS);
    setComponents(INITIAL_COMPONENTS);
    setEnvironments(INITIAL_ENVIRONMENTS);
    setEpisodes(INITIAL_EPISODES);
    setImports(INITIAL_IMPORTS);
    setMappings(INITIAL_MAPPINGS);
    setTargets(INITIAL_TARGETS);
    setRuns(INITIAL_RUNS);
    setPlans([]);
    setIdempotencyMap({});
    setSessionRole('operator');
    setBackendReachable(true);
    setHistory([{ page: 'skills' }]);
    notify('已重置所有合成演示数据', 'info');
  };

  return (
    <AppContext.Provider
      value={{
        apiMode: false,
        route,
        navigate,
        goBack,
        setDraftDirty,
        backendReachable,
        setBackendReachable,
        sessionRole,
        setSessionRole,
        theme,
        setTheme,
        toggleTheme,
        toast,
        notify,
        clearToast,
        skills,
        components,
        environments,
        episodes,
        imports,
        mappings,
        targets,
        runs,
        plans,
        activeRun,
        skillFilters,
        setSkillFilters,
        createSkill,
        toggleArchiveSkill,
        cloneSkillFromRevision,
        deriveRevision,
        updateDraftRevision,
        publishRevision,
        createImport,
        resolveImportInterpretation,
        updateImportFields,
        retryFailedImport,
        normalizeImport,
        saveMappingTemplate,
        linkEpisodeToSkill,
        registerComponent,
        toggleComponentAvailability,
        probeComponent,
        saveEnvironmentRevision,
        registerTarget,
        connectTarget,
        disconnectTarget,
        toggleTargetDisabled,
        startCaptureRun,
        generatePlan,
        startRunFromPlan,
        requestCancelRun,
        confirmCancelRun,
        finishRecordingRun,
        simulateDisconnectRun,
        reconnectRunStream,
        injectDuplicateEvent,
        recomputeFailedStep,
        addRunAnnotation,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const AppProvider = apiMode ? ApiProvider : DemoProvider;

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
