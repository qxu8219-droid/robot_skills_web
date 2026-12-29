import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileCheck2,
  GitBranch,
  Play,
  RotateCcw,
} from 'lucide-react';
import { DomainBadge, RoleBadge } from '../components/Badges';
import { ChassisIsolationDiagram } from '../components/CreativeWidgets';
import { MODE_LABELS } from '../data/seed';
import { useApp } from '../store/AppContext';
import { ExecutionPlan, ReplayMode } from '../types/domain';

const MODE_OPTIONS: {
  id: ReplayMode;
  label: string;
  desc: string;
}[] = [
  {
    id: 'pose_replay',
    label: '姿态复现',
    desc: '将真机实测轨迹送入 Isaac 复现姿态，无需布料物理求解器。',
  },
  {
    id: 'physics_replay',
    label: '物理重算',
    desc: '联合 Isaac Sim 与 libuipc 完整计算布料接触与控制目标。',
  },
  {
    id: 'hardware_replay',
    label: '真机回放',
    desc: '下发至真机执行端，仅接受明确控制语义的指令或参考轨道。',
  },
];

export const WorkbenchPage: React.FC = () => {
  const {
    route,
    navigate,
    skills,
    episodes,
    targets,
    environments,
    components,
    generatePlan,
    startRunFromPlan,
    sessionRole,
    notify,
  } = useApp();

  const src = route.workbenchSource;

  const [episodeId, setEpisodeId] = useState(src?.episodeId || 'ep_sim_demo_01');
  const [skillId, setSkillId] = useState(src?.skillId || 'skill_pick_cloth');
  const [revisionId, setRevisionId] = useState(src?.revisionId || 'rev_pick_v2');
  const [parentRunId, setParentRunId] = useState<string | null>(src?.parentRunId ?? null);
  const [targetId, setTargetId] = useState(src?.targetId || 'target_isaac_sim');
  const [mode, setMode] = useState<ReplayMode>(src?.mode || 'physics_replay');
  const [envId, setEnvId] = useState('env_pick_cloth_v2');
  const [clothInit, setClothInit] = useState('tabletop_square_32cm_flat');

  const ep = episodes.find((e) => e.id === episodeId) || episodes[0];
  const [trackIds, setTrackIds] = useState<string[]>(
    src?.trackIds && src.trackIds.length > 0
      ? src.trackIds
      : ep.tracks.filter((t) => t.role !== 'event').map((t) => t.id)
  );

  const [paramDuration, setParamDuration] = useState<string>(
    String(src?.params?.duration_sec ?? ep.durationSec)
  );
  const [paramGripClose, setParamGripClose] = useState<string>(
    String(src?.params?.right_gripper_close_m ?? 0.009)
  );
  const [paramGripForce, setParamGripForce] = useState<string>(
    String(src?.params?.right_gripper_force_n ?? 22)
  );
  const [paramFriction, setParamFriction] = useState<string>(
    String(src?.params?.cloth_friction ?? 0.65)
  );

  const [currentPlan, setCurrentPlan] = useState<ExecutionPlan | null>(null);
  const [planStale, setPlanStale] = useState(false);
  const [idemKey, setIdemKey] = useState('');
  const [launchError, setLaunchError] = useState<{ msg: string; conflictRunId?: string } | null>(null);

  useEffect(() => {
    const found = episodes.find((e) => e.id === episodeId);
    if (!found) return;
    const defaultTracks =
      mode === 'hardware_replay'
        ? found.tracks.filter((t) => t.role === 'command' || t.role === 'reference').map((t) => t.id)
        : found.tracks.map((t) => t.id);
    setTrackIds(defaultTracks.length > 0 ? defaultTracks : found.tracks.map((t) => t.id));
    setPlanStale(true);
  }, [episodeId]);

  const markStale = () => {
    if (currentPlan) setPlanStale(true);
  };

  const selectedTarget = targets.find((t) => t.id === targetId);
  const libuipc = components.find((c) => c.id === 'comp_libuipc');
  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) || MODE_OPTIONS[1];

  const previewWriteParts = useMemo(
    () =>
      currentPlan?.writeParts ??
      (mode === 'physics_replay'
        ? ['right_arm', 'right_gripper', 'cloth_mesh']
        : ['right_arm', 'right_gripper']),
    [currentPlan, mode]
  );

  const handleGeneratePlan = () => {
    const plan = generatePlan({
      skillId: skillId || null,
      revisionId: revisionId || null,
      episodeId,
      parentRunId,
      trackIds,
      targetId,
      mode,
      environmentRevisionId: envId,
      clothInitialState: clothInit,
      params: {
        duration_sec: Number(paramDuration) || ep.durationSec,
        right_gripper_close_m: Number(paramGripClose),
        right_gripper_force_n: Number(paramGripForce),
        cloth_friction: Number(paramFriction),
      },
    });
    setCurrentPlan(plan);
    setPlanStale(false);
    setIdemKey(`idem_${plan.id}_${Date.now().toString(36)}`);
    setLaunchError(null);
    if (plan.ready) {
      notify(`计划 ${plan.id} 已校验就绪（尚未启动设备）`, 'success');
    } else {
      notify(`计划存在阻断项：${plan.statusReason}`, 'warn');
    }
  };

  const handleStartRun = (reuseKey?: string) => {
    if (!currentPlan || planStale) return;
    const key = reuseKey || idemKey;
    const res = startRunFromPlan(currentPlan.id, key);
    if (res.run) {
      setLaunchError(null);
      navigate({ page: 'run_detail', runId: res.run.id });
    } else {
      setLaunchError({ msg: res.error || '启动失败', conflictRunId: res.conflictRunId });
    }
  };

  const handleResetParams = () => {
    setParamDuration(String(ep.durationSec));
    setParamGripClose('0.009');
    setParamGripForce('22');
    setParamFriction('0.65');
    markStale();
    notify('参数已恢复为默认值', 'info');
  };

  const selectAllTracks = () => {
    setTrackIds(ep.tracks.filter((t) => t.role !== 'event').map((t) => t.id));
    markStale();
  };

  const selectControlTracksOnly = () => {
    const ctrl = ep.tracks.filter((t) => t.role === 'command' || t.role === 'reference').map((t) => t.id);
    if (ctrl.length === 0) {
      notify('当前轨迹不包含指令或参考轨道', 'warn');
      return;
    }
    setTrackIds(ctrl);
    markStale();
  };

  const selectedTracks = useMemo(
    () => ep.tracks.filter((t) => trackIds.includes(t.id)),
    [ep, trackIds]
  );

  const paramRows = [
    {
      label: '动作时长',
      unit: 's',
      value: paramDuration,
      setter: setParamDuration,
      min: 2,
      max: 25,
      step: 0.5,
    },
    {
      label: '右爪闭合',
      unit: 'm',
      value: paramGripClose,
      setter: setParamGripClose,
      min: 0.002,
      max: 0.04,
      step: 0.001,
    },
    {
      label: '夹持力上限',
      unit: 'N',
      value: paramGripForce,
      setter: setParamGripForce,
      min: 5,
      max: 45,
      step: 1,
    },
    {
      label: '布料摩擦系数',
      unit: 'μ',
      value: paramFriction,
      setter: setParamFriction,
      min: 0.1,
      max: 1.2,
      step: 0.05,
    },
  ];

  const statusDotClass =
    currentPlan && !planStale
      ? currentPlan.ready
        ? 'bg-[#34C759]'
        : 'bg-[#FF3B30]'
      : currentPlan && planStale
      ? 'bg-[#FF9500]'
      : 'bg-[#0071E3] dark:bg-[#0A84FF]';

  const statusHeadline = currentPlan
    ? planStale
      ? '配置已改动，需重新校验'
      : currentPlan.ready
      ? '校验通过，等待手动启动'
      : '存在阻断项，已禁止启动'
    : '预检就绪，尚未生成计划';

  return (
    /* Single Unified Edge-to-Edge Open Studio Document (Zero nested boxes) */
    <div className="glass-panel rounded-[22px] overflow-hidden">
      {/* Unified Top Command Bar */}
      <header className="px-6 lg:px-8 py-5 border-b border-black/[0.07] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-[22px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              回放工作台
            </h1>
            {parentRunId && (
              <button
                type="button"
                onClick={() => navigate({ page: 'run_detail', runId: parentRunId })}
                className="inline-flex items-center gap-1 text-[11.5px] font-mono text-[#0071E3] dark:text-[#409CFF] hover:underline"
              >
                <GitBranch className="w-3.5 h-3.5" />
                {parentRunId}
              </button>
            )}
          </div>
          <p className="text-[12px] text-[#86868B] mt-0.5">{activeModeMeta.desc}</p>
        </div>

        {/* Center-Right Integrated Mode Segmented Switcher */}
        <div className="apple-segmented inline-flex items-center text-[12.5px] font-medium">
          {MODE_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                if (item.id === 'hardware_replay') setTargetId('target_r1_pro_01');
                else setTargetId('target_isaac_sim');
                markStale();
              }}
              className={`px-4 py-1.5 rounded-[8px] transition-all whitespace-nowrap ${
                mode === item.id
                  ? 'apple-segmented-active'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Seamless Two-Pane Split (Left Editorial Form / Right Hairline Inspector) */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* LEFT PANE: Editorial Open-Canvas Rows separated strictly by whitespace & 1px hairlines */}
        <div className="xl:col-span-8 px-6 lg:px-8 divide-y divide-black/[0.06] dark:divide-white/[0.07]">
          {/* Section 1: Source Trajectory & Skill */}
          <section className="py-7 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                轨迹来源
              </h2>
              <p className="text-[12px] text-[#86868B] leading-relaxed">
                选择标准轨迹与关联技能修订，作为本次执行的输入基准。
              </p>
              <div className="pt-1.5">
                <DomainBadge domain={ep.domain} />
              </div>
            </div>

            <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                  标准轨迹
                </label>
                <select
                  value={episodeId}
                  onChange={(e) => {
                    setEpisodeId(e.target.value);
                    const found = episodes.find((x) => x.id === e.target.value);
                    setParentRunId(found?.parentRunId ?? null);
                  }}
                  className="studio-input w-full px-3.5 py-2.5 rounded-[10px] text-[13px]"
                >
                  {episodes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                  技能与修订
                </label>
                <select
                  value={`${skillId}::${revisionId}`}
                  onChange={(e) => {
                    const [sid, rid] = e.target.value.split('::');
                    setSkillId(sid);
                    setRevisionId(rid);
                    markStale();
                  }}
                  className="studio-input w-full px-3.5 py-2.5 rounded-[10px] text-[13px]"
                >
                  {skills.flatMap((s) =>
                    s.revisions.map((r) => (
                      <option key={r.id} value={`${s.id}::${r.id}`}>
                        {s.name} · {r.version} ({r.variant})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </section>

          {/* Section 2: Input Tracks Ledger (Zero mini-cards, pure hairline rows) */}
          <section className="py-7 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
            <div className="md:col-span-4 space-y-1.5">
              <h2 className="text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                输入轨道
              </h2>
              <p className="text-[12px] text-[#86868B] leading-relaxed">
                实测反馈轨不会自动升格为控制目标。当前已勾选{' '}
                <span className="font-mono-num text-[#1D1D1F] dark:text-[#F5F5F7] font-medium">
                  {selectedTracks.length} / {ep.tracks.length}
                </span>{' '}
                条。
              </p>
              <div className="flex items-center gap-3 pt-1 text-[12px]">
                <button
                  type="button"
                  onClick={selectAllTracks}
                  className="text-[#0071E3] dark:text-[#409CFF] hover:underline font-medium"
                >
                  全选数据轨
                </button>
                <span className="text-black/15 dark:text-white/15">|</span>
                <button
                  type="button"
                  onClick={selectControlTracksOnly}
                  className="text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white"
                >
                  仅控制轨
                </button>
              </div>
            </div>

            <div className="md:col-span-8 divide-y divide-black/[0.06] dark:divide-white/[0.06] border-y border-black/[0.06] dark:border-white/[0.06]">
              {ep.tracks.map((tr) => {
                const checked = trackIds.includes(tr.id);
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      setTrackIds((prev) =>
                        prev.includes(tr.id) ? prev.filter((x) => x !== tr.id) : [...prev, tr.id]
                      );
                      markStale();
                    }}
                    className={`w-full py-3.5 px-2 -mx-2 flex items-center justify-between gap-4 text-left transition-colors rounded-[8px] ${
                      checked
                        ? 'bg-[#0071E3]/[0.045] dark:bg-[#0A84FF]/[0.08]'
                        : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0 transition-colors border ${
                          checked
                            ? 'bg-[#0071E3] dark:bg-[#0A84FF] border-transparent text-white'
                            : 'border-black/20 dark:border-white/25'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          {tr.name}
                        </div>
                        <div className="font-mono text-[11px] text-[#86868B] mt-0.5 truncate">
                          {tr.id}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-num text-[11.5px] text-[#86868B] hidden sm:inline">
                        {tr.sampleRateHz} Hz
                      </span>
                      <RoleBadge role={tr.role} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 3: Execution Target & Environment */}
          <section className="py-7 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                目标设备与环境
              </h2>
              <p className="text-[12px] text-[#86868B] leading-relaxed">
                切换目标不会自动下发动作，底盘移动能力默认保持隔离。
              </p>
            </div>

            <div className="md:col-span-8 space-y-4">
              <div className={`grid grid-cols-1 ${mode !== 'hardware_replay' ? 'sm:grid-cols-2' : ''} gap-4`}>
                <div className="space-y-1.5">
                  <label className="text-[11.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                    目标设备
                  </label>
                  <select
                    value={targetId}
                    onChange={(e) => {
                      setTargetId(e.target.value);
                      markStale();
                    }}
                    className="studio-input w-full px-3.5 py-2.5 rounded-[10px] text-[13px]"
                  >
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.alias} ({t.rwParts.join(', ')})
                      </option>
                    ))}
                  </select>
                </div>

                {mode !== 'hardware_replay' && (
                  <div className="space-y-1.5">
                    <label className="text-[11.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                      仿真环境配置
                    </label>
                    <select
                      value={envId}
                      onChange={(e) => {
                        setEnvId(e.target.value);
                        markStale();
                      }}
                      className="studio-input w-full px-3.5 py-2.5 rounded-[10px] text-[13px]"
                    >
                      {environments.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name} ({e.version})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {mode === 'physics_replay' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px]">
                  <span
                    className={`inline-flex items-center gap-2 font-medium ${
                      libuipc?.available
                        ? 'text-[#1A7F37] dark:text-[#30D158]'
                        : 'text-[#C92A2A] dark:text-[#FF6961]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        libuipc?.available ? 'bg-[#34C759]' : 'bg-[#FF3B30]'
                      }`}
                    />
                    libuipc 布料接触求解器：
                    {libuipc?.available ? `已就绪 (v${libuipc.version})` : '缺失或离线（无法执行完整仿真）'}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'targets' })}
                    className="text-[#0071E3] dark:text-[#409CFF] hover:underline font-medium"
                  >
                    前往管理组件 →
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Section 4: Parameter Sliders (Open tabular rows, ZERO mini-boxes) */}
          <section className="py-7 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
            <div className="md:col-span-4 space-y-1.5">
              <h2 className="text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                本轮参数快照
              </h2>
              <p className="text-[12px] text-[#86868B] leading-relaxed">
                仅作用于本次执行计划，不会修改原技能修订的参数默认值。
              </p>
              <button
                type="button"
                onClick={handleResetParams}
                className="inline-flex items-center gap-1 text-[12px] text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white pt-1"
              >
                <RotateCcw className="w-3 h-3" />
                恢复默认参数
              </button>
            </div>

            <div className="md:col-span-8 space-y-5">
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {paramRows.map((row) => {
                  const numVal = Number(row.value) || row.min;
                  return (
                    <div key={row.label} className="py-3.5 first:pt-0 flex flex-wrap sm:flex-nowrap items-center gap-4">
                      <span className="w-28 shrink-0 text-[13px] font-medium text-[#1D1D1F] dark:text-[#E5E5EA]">
                        {row.label}
                      </span>
                      <input
                        type="range"
                        min={row.min}
                        max={row.max}
                        step={row.step}
                        value={Math.min(row.max, Math.max(row.min, numVal))}
                        onChange={(e) => {
                          row.setter(e.target.value);
                          markStale();
                        }}
                        className="flex-1 min-w-[120px] accent-[#0071E3] dark:accent-[#0A84FF] cursor-pointer h-1.5"
                      />
                      <div className="w-24 shrink-0 flex items-baseline justify-end gap-1 font-mono-num">
                        <input
                          type="number"
                          step={row.step}
                          value={row.value}
                          onChange={(e) => {
                            row.setter(e.target.value);
                            markStale();
                          }}
                          className="w-16 text-right bg-transparent text-[14px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none border-b border-transparent focus:border-[#0071E3]"
                        />
                        <span className="text-[11px] text-[#86868B]">{row.unit}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {mode === 'physics_replay' && (
                <div className="pt-2 flex flex-wrap sm:flex-nowrap items-center gap-4">
                  <span className="w-28 shrink-0 text-[13px] font-medium text-[#1D1D1F] dark:text-[#E5E5EA]">
                    布料初态
                  </span>
                  <select
                    value={clothInit}
                    onChange={(e) => {
                      setClothInit(e.target.value);
                      markStale();
                    }}
                    className="studio-input flex-1 px-3 py-2 rounded-[10px] font-mono text-[12px]"
                  >
                    <option value="tabletop_square_32cm_flat">tabletop_square_32cm_flat (平铺方布)</option>
                    <option value="tabletop_square_32cm_folded_corner">tabletop_square_32cm_folded_corner (折角初态)</option>
                  </select>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT PANE: Seamless Frosted Inspector Rail (border-l only, NO nested card soup) */}
        <aside className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-black/[0.07] dark:border-white/[0.08] bg-[#FAFAFC]/70 dark:bg-white/[0.018] px-6 lg:px-7 py-7 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            {/* Inspector Status Header */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
                  执行计划
                </span>
                {currentPlan && (
                  <span className="font-mono text-[11px] text-[#86868B]">{currentPlan.id}</span>
                )}
              </div>
              <p className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">{statusHeadline}</p>
            </div>

            {/* Open Chassis Isolation Schematic */}
            <div className="-mx-2">
              <ChassisIsolationDiagram writeParts={previewWriteParts} />
            </div>

            {/* Clean Hairline Summary Rows */}
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] border-y border-black/[0.06] dark:border-white/[0.06] text-[12.5px]">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#86868B]">执行模式</span>
                <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">{MODE_LABELS[mode]}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#86868B]">目标设备</span>
                <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                  {selectedTarget?.alias || '未选择'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#86868B]">轨道与时长</span>
                <span className="font-mono-num text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {selectedTracks.length} 条 · {Number(paramDuration) || ep.durationSec}s
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#86868B] shrink-0">写入边界</span>
                <span className="font-mono text-[11.5px] font-medium text-[#0071E3] dark:text-[#409CFF] truncate">
                  {previewWriteParts.join(' · ')}
                </span>
              </div>
              {currentPlan && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#86868B]">频率 / 帧数</span>
                  <span className="font-mono-num text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {currentPlan.frequencyHz} Hz · {currentPlan.batchCount} 帧
                  </span>
                </div>
              )}
            </div>

            {/* Subtle Left-Accent Validation Notice (No heavy box!) */}
            {currentPlan && (
              <div className="space-y-4 text-[12px]">
                {planStale && (
                  <div className="pl-3 border-l-2 border-[#FF9500] text-[#B25000] dark:text-[#FF9F0A] py-0.5">
                    输入或参数已变动，当前旧计划已失效，请重新生成计划。
                  </div>
                )}

                <div
                  className={`pl-3 border-l-2 py-0.5 space-y-1 ${
                    currentPlan.ready
                      ? 'border-[#34C759] text-[#1A7F37] dark:text-[#30D158]'
                      : 'border-[#FF3B30] text-[#C92A2A] dark:text-[#FF6961]'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {currentPlan.ready ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {currentPlan.ready ? '安全与依赖校验通过' : '存在阻断项，暂不可运行'}
                  </div>
                  <p className="text-[11.5px] opacity-90 leading-relaxed">{currentPlan.statusReason}</p>
                  {currentPlan.missingDependencies.length > 0 && (
                    <ul className="list-disc list-inside text-[11px] space-y-0.5 pt-0.5">
                      {currentPlan.missingDependencies.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {currentPlan.steps.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-[#86868B]">计划步骤</div>
                    <div className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                      {currentPlan.steps.map((s) => (
                        <div key={s.stepId} className="flex items-center justify-between py-2 gap-2">
                          <span className="text-[#1D1D1F] dark:text-[#E5E5EA]">{s.name}</span>
                          <span className="text-[11px] text-[#86868B]">{s.originNote}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {currentPlan.approximations.length > 0 && (
                  <div className="pl-3 border-l-2 border-[#FF9500]/60 text-[11px] text-[#B25000] dark:text-[#FF9F0A] space-y-0.5">
                    {currentPlan.approximations.map((a) => (
                      <div key={a}>{a}</div>
                    ))}
                  </div>
                )}

                {launchError && (
                  <div className="pl-3 border-l-2 border-[#FF3B30] text-[#C92A2A] dark:text-[#FF6961] space-y-1">
                    <div>{launchError.msg}</div>
                    {launchError.conflictRunId && (
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'run_detail', runId: launchError.conflictRunId })}
                        className="underline font-medium"
                      >
                        查看冲突任务 {launchError.conflictRunId}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Unified Launch Actions */}
          <div className="space-y-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.07]">
            <button
              type="button"
              onClick={handleGeneratePlan}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full text-[13px] font-medium transition-all ${
                !currentPlan || planStale
                  ? 'btn-primary-glow'
                  : 'border border-black/[0.12] dark:border-white/[0.14] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              <FileCheck2 className="w-4 h-4" />
              {currentPlan ? (planStale ? '重新生成计划' : '重新校验计划') : '生成并校验计划'}
            </button>

            {currentPlan && (
              <button
                type="button"
                disabled={!currentPlan.ready || planStale || sessionRole === 'observer'}
                onClick={() => handleStartRun()}
                className="btn-primary-glow w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full text-[13px] font-medium disabled:opacity-40"
              >
                <Play className="w-4 h-4" />
                启动一次运行
              </button>
            )}

            {selectedTarget?.activeRunId && (
              <div className="text-[11px] text-[#B25000] dark:text-[#FF9F0A] text-center">
                目标设备正被 {selectedTarget.activeRunId} 占用
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-[#86868B] pt-1">
              <span className="font-mono truncate max-w-[140px]">
                {currentPlan ? idemKey : '不自动驱动真机'}
              </span>
              <button
                type="button"
                onClick={() => navigate({ page: 'data_inspect', episodeId })}
                className="inline-flex items-center gap-1 font-medium text-[#0071E3] dark:text-[#409CFF] hover:underline shrink-0"
              >
                预览曲线
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
