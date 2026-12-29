import { useCallback, useState } from 'react';
import type { ComponentDef, EnvironmentRevision, ExecutionPlan, ReplayMode, TargetDevice } from '../types/domain';
import { get, job, post, type Notice } from './client';

type Items<T> = { items: T[] };
type Target = {
  target_id: string; name: string; type: 'mock' | 'simulation' | 'r1pro'; synthetic: boolean;
  available: boolean; parts: string[]; channels: string[]; modes: ReplayMode[]; delivery: string;
  active_run_id: string | null; connection?: { access?: string } | null;
};
type Component = {
  component_id: string; implementation: string; step_id: string; runner_id: string;
  version: string; contract_version: string; capabilities: string[]; inputs: string[]; outputs: string[];
  required: boolean; available: boolean; issues: string[];
};
type Step = {
  step_id: string; implementation: string; runner_id: string; required: boolean; available: boolean;
  depends_on: string[]; bindings: Record<string, string>; params: Record<string, unknown>; issues: string[];
};
type Dependency = { implementation: string; issues: string[] };
type Environment = {
  environment_id: string; environment_revision_id: string; name: string; description: string; number: number;
  created_ns: string | null; steps: Step[]; available: boolean;
  missing_dependencies: Dependency[]; optional_missing: Dependency[];
};
type PlanInput = Pick<ExecutionPlan, 'skillId' | 'revisionId' | 'episodeId' | 'parentRunId' | 'trackIds'
  | 'targetId' | 'mode' | 'environmentRevisionId' | 'mappingId' | 'params'> & {
    scenario?: 'normal' | 'warning' | 'lost_result' | 'rejected';
  };
type Plan = {
  plan_id: string; skill_id: string | null; revision_id: string | null; episode_id: string;
  parent_run_id: string | null; track_ids: string[] | null; target_id: string; target: Target; synthetic: boolean;
  mode: ReplayMode; environment_revision_id: string; mapping_id: string | null; params: PlanInput['params'];
  status: 'ready' | 'unsupported'; reasons: { code: string; [field: string]: unknown }[];
  missing_dependencies: Dependency[]; required_parts: string[]; tracks: { names: string[] }[];
  duration_ns: string; planned_count: number; granularity: 'none' | 'trajectory' | 'sample';
  environment: Environment | null; conversion_report?: { notes?: string[] } | null;
};

export const isMockTarget = (id: string) => id === 'mock_robot_a' || id === 'mock_robot_b';
export const SIMULATION_TARGET = 'isaac_e4_xt';
export const LOOPBACK_TARGET = 'r1_loopback';

function allowedTarget(t: Target) {
  return (t.type === 'mock' && t.synthetic && isMockTarget(t.target_id)) ||
    (t.type === 'r1pro' && t.synthetic && t.target_id === LOOPBACK_TARGET && t.connection?.access === 'loopback') ||
    (t.type === 'simulation' && t.target_id === SIMULATION_TARGET);
}

function toTarget(t: Target): TargetDevice {
  return {
    id: t.target_id, alias: t.name, type: t.type === 'mock' ? 'mock' : t.type === 'simulation' ? 'isaac_sim' : 'r1_pro',
    endpoint: t.target_id, model: t.name, tools: [], accessMethod: t.delivery,
    platformReachable: true, connected: t.available, readOnly: !t.synthetic,
    feedbackAvailable: t.channels.length > 0, controlOwner: null, activeRunId: t.active_run_id,
    rwParts: t.parts, readOnlyParts: [], captureChannels: t.channels, supportedModes: t.modes,
    samplingHz: 0, lastUpdatedAt: new Date().toLocaleTimeString(), disabled: !t.available,
  };
}

function toComponent(c: Component): ComponentDef {
  return {
    id: c.component_id, name: c.component_id, implementation: c.implementation,
    version: c.version, requiredVersion: c.contract_version, role: c.capabilities.join(' · '),
    runnerId: c.runner_id, location: c.runner_id, available: c.available, optional: !c.required,
    capabilities: c.capabilities, inputs: c.inputs, outputs: c.outputs, parameters: {},
    missingAssets: c.issues, diagnostics: c.issues.join(' · '), lastProbedAt: new Date().toISOString(),
  };
}

const dependencyText = (d: Dependency) => [d.implementation, ...d.issues].join(' · ');

function toEnvironment(env: Environment): EnvironmentRevision {
  return {
    id: env.environment_revision_id, name: env.name, version: 'v' + env.number, scene: env.environment_revision_id,
    description: [env.description, env.available ? '必需组件可用' : '缺少必需组件',
      ...env.missing_dependencies.map(dependencyText),
      ...env.optional_missing.map(d => '可选 · ' + dependencyText(d))].filter(Boolean).join('；'),
    runnerId: env.steps.map(s => s.runner_id).join(', '),
    // /environments lists component IDs, whereas POST returns full components.
    componentIds: env.steps.map(s => s.implementation),
    steps: env.steps.map(s => ({
      stepId: s.step_id, name: s.implementation, componentId: s.implementation,
      dependsOn: s.depends_on, required: s.required, bindings: JSON.stringify(s.bindings),
    })),
    createdAt: env.created_ns ? new Date(Number(BigInt(env.created_ns) / 1000000n)).toISOString() : '',
  };
}

const reasons: Record<string, string> = {
  missing_parts: '目标缺少部件', missing_dependencies: '缺少必需依赖', environment_mismatch: '环境与修订不匹配',
  wrong_track_role: '轨道用途不匹配', missing_track_role: '缺少适用的轨道', missing_control_target: '缺少控制目标',
  missing_control_intent: '需要 isaac.command.body 与 reference.gripper 两条轨道',
  missing_measured_body: '缺少实测姿态', missing_xt_drive: '缺少 XT 驱动策略', palm_coverage: '掌轨覆盖不足',
  preview_only: '轨迹仅供预览', missing_capabilities: '环境能力不足', drive_coverage: '夹爪驱动覆盖不足',
};

export function toExecutionPlan(p: Plan): ExecutionPlan {
  const problems = p.reasons.map(({ code, details, ...rest }) => {
    const label = reasons[code] || code;
    return Object.keys(rest).length ? label + ' ' + JSON.stringify(rest) : label;
  });
  return {
    id: p.plan_id, createdAt: '', skillId: p.skill_id, revisionId: p.revision_id,
    episodeId: p.episode_id, parentRunId: p.parent_run_id, trackIds: p.track_ids ?? [],
    targetId: p.target_id, mode: p.mode, environmentRevisionId: p.environment_revision_id,
    mappingId: p.mapping_id, params: p.params, ready: p.status === 'ready',
    statusReason: problems.join('；') || (p.synthetic ? '仅执行合成回环，不会连接真机或运行求解器。' : '由本地仿真环境执行，无真机控制。'),
    missingDependencies: p.missing_dependencies.map(dependencyText), writeParts: p.required_parts,
    channels: p.tracks.flatMap(t => t.names), controlMode: p.granularity,
    plannedDurationSec: Number(p.duration_ns) / 1e9, frequencyHz: 0, batchCount: p.planned_count,
    approximations: p.conversion_report?.notes ?? [], unsupportedItems: problems, diffSummary: [],
    steps: (p.environment?.steps ?? []).map(step => ({
      stepId: step.step_id, name: step.implementation, componentId: step.implementation,
      required: step.required, willCompute: step.available, originNote: step.issues.join(' · ') || '可用',
    })),
  };
}

export function usePlans(notify: Notice, enabled: boolean) {
  const [targets, setTargets] = useState<TargetDevice[]>([]);
  const [components, setComponents] = useState<ComponentDef[]>([]);
  const [environments, setEnvironments] = useState<EnvironmentRevision[]>([]);
  const [plans, setPlans] = useState<ExecutionPlan[]>([]);

  const refreshPlans = useCallback(async () => {
    if (!enabled) return;
    const [t, c, e] = await Promise.all([
      get<Items<Target>>('/targets'), get<Items<Component>>('/components'), get<Items<Environment>>('/environments'),
    ]);
    setTargets(t.items.filter(allowedTarget).map(toTarget));
    setComponents(c.items.map(toComponent));
    setEnvironments(e.items.map(toEnvironment));
  }, [enabled]);

  async function generatePlan(input: PlanInput): Promise<ExecutionPlan> {
    const target = targets.find(t => t.id === input.targetId);
    if (!enabled || !target || !target.supportedModes.includes(input.mode)) throw new Error('请选择支持该模式的离线目标');
    if (!isMockTarget(target.id) && !input.episodeId) throw new Error('请为仿真或隔离回环计划选择标准轨迹');
    const { plan_id } = await job<{ plan_id: string }>('/plans', {
      target_id: input.targetId, mode: input.mode, episode_id: input.episodeId || undefined,
      revision_id: input.revisionId || undefined, parent_run_id: input.parentRunId || undefined,
      track_ids: input.trackIds.length ? input.trackIds : undefined,
      environment_revision_id: input.environmentRevisionId || undefined, mapping_id: input.mappingId || undefined,
      params: input.params, scenario: input.scenario,
    });
    const snapshot = await get<Plan>('/plans/' + encodeURIComponent(plan_id));
    if (snapshot.plan_id !== plan_id || snapshot.target_id !== target.id || snapshot.target.target_id !== target.id ||
        snapshot.synthetic !== (target.id !== SIMULATION_TARGET) || snapshot.target.synthetic !== snapshot.synthetic ||
        snapshot.mode !== input.mode) {
      throw new Error('返回的计划或目标与请求不符，已阻止启动');
    }
    const plan = toExecutionPlan(snapshot);
    setPlans(previous => [plan, ...previous]);
    return plan;
  }

  async function probeComponent(componentId: string) {
    if (!enabled) return;
    try {
      const env = environments.find(e => e.componentIds.includes(componentId));
      if (env) await post('/environments/' + encodeURIComponent(env.id) + '/probe');
      await refreshPlans();
      notify('已更新组件和环境状态', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : '组件复查失败', 'error');
    }
  }

  async function saveEnvironmentRevision(input: {
    name: string; description: string; parentRevisionId?: string; componentIds: string[];
  }) {
    if (!enabled || !input.parentRevisionId) throw new Error('未选择父修订');
    const parent = await get<Environment>('/environments/' + encodeURIComponent(input.parentRevisionId));
    const steps = parent.steps.map(({ step_id, implementation, required, depends_on, bindings, params }) =>
      ({ step_id, implementation, required, depends_on, bindings, params }));
    // Optional components must be registered by the backend. No client-specified executable or binding.
    const { items } = await get<Items<Component>>('/components');
    const additional = items.filter(c => !c.required && input.componentIds.includes(c.component_id) &&
      !steps.some(s => s.implementation === c.component_id));
    const saved = await post<Environment>('/environments', {
      parent_revision_id: input.parentRevisionId, environment_id: parent.created_ns ? parent.environment_id : undefined,
      name: input.name, description: input.description,
      steps: [...steps, ...additional.map(c => ({ step_id: c.step_id, implementation: c.component_id }))],
    });
    const revision = toEnvironment(saved);
    setEnvironments(previous => [revision, ...previous]);
    return revision;
  }

  function unavailable(): never {
    throw new Error('离线联调不支持设备连接、设备注册或更改后端组件目录');
  }

  return {
    targets, components, environments, plans, generatePlan, refreshPlans, probeComponent, saveEnvironmentRevision,
    registerTarget: unavailable, connectTarget: unavailable, disconnectTarget: unavailable, toggleTargetDisabled: unavailable,
    registerComponent: unavailable, toggleComponentAvailability: unavailable,
  };
}
