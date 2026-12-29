import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Minus,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { SimPipelineGraph, SpotlightFrame } from '../components/CreativeWidgets';
import { MODE_LABELS } from '../data/seed';
import { useApp } from '../store/AppContext';
import { EnvironmentRevision, TargetDevice } from '../types/domain';
import { isMockTarget, LOOPBACK_TARGET } from '../api/plans';
import { activeRun } from '../api/review';

import SIM_MESH_BANNER from '../assets/images/sim_isaac_mesh_1798516854781.jpg';

export const TargetsEnvPage: React.FC = () => {
  const {
    apiMode,
    notify,
    targets: catalog,
    runs,
    components,
    environments,
    navigate,
    connectTarget,
    disconnectTarget,
    toggleTargetDisabled,
    registerTarget,
    startCaptureRun,
    toggleComponentAvailability,
    probeComponent,
    registerComponent,
    saveEnvironmentRevision,
    sessionRole,
  } = useApp();

  const targets = apiMode ? catalog.map(target => {
    const current = runs.find(run => run.targetId === target.id && activeRun(run));
    const previous = runs.find(run => run.id === target.activeRunId);
    return {...target, activeRunId: current?.id ?? (previous ? null : target.activeRunId)};
  }) : catalog;

  const [tab, setTab] = useState<'targets' | 'components'>('targets');

  const [connectModalTarget, setConnectModalTarget] = useState<TargetDevice | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [fpConfirmed, setFpConfirmed] = useState(false);
  const [simMismatch, setSimMismatch] = useState(false);
  const [connectReadOnly, setConnectReadOnly] = useState(true);
  const [connectError, setConnectError] = useState('');

  const [captureTarget, setCaptureTarget] = useState<TargetDevice | null>(null);
  const [capChannels, setCapChannels] = useState<string[]>(['arm.observed', 'gripper.observed']);
  const [capNotes, setCapNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [parent, setParent] = useState<EnvironmentRevision | null>(null);
  const [environmentName, setEnvironmentName] = useState('');
  const [extraComponents, setExtraComponents] = useState<string[]>([]);

  const [showCompModal, setShowCompModal] = useState(false);
  const [compName, setCompName] = useState('');
  const [compImpl, setCompImpl] = useState('custom_force_probe');
  const [compVersion, setCompVersion] = useState('0.1.0');
  const [compCap, setCompCap] = useState('telemetry_probe');

  const [showTargetModal, setShowTargetModal] = useState(false);
  const [tgtAlias, setTgtAlias] = useState('');
  const [tgtType, setTgtType] = useState<TargetDevice['type']>('single_arm_test');
  const [tgtHasGripper, setTgtHasGripper] = useState(false);

  const handleConfirmConnect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectModalTarget) return;
    const res = connectTarget(connectModalTarget.id, {
      readOnly: connectReadOnly,
      fingerprintConfirmed: fpConfirmed,
      simulateMismatch: simMismatch,
    });
    setTempPassword('');
    if (!res.ok) {
      setConnectError(res.message);
      return;
    }
    setConnectError('');
    setConnectModalTarget(null);
  };

  const handleStartCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !captureTarget || !capChannels.length || sessionRole === 'observer') return;
    setSubmitting(true);
    try {
      const run = await startCaptureRun(captureTarget.id, capChannels, capNotes);
      if (run) {
        setCaptureTarget(null);
        navigate({ page: 'run_detail', runId: run.id });
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : '录制请求失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEnvironment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parent || submitting || !environmentName.trim() || sessionRole === 'observer') return;
    setSubmitting(true);
    try {
      const revision = await saveEnvironmentRevision({
        parentRevisionId: parent.id, name: environmentName.trim(), version: parent.version, scene: parent.scene,
        description: `派生自 ${parent.id}`, componentIds: [...parent.componentIds, ...extraComponents],
      });
      setParent(null);
      notify(`已保存 ${revision.name} · ${revision.version}`, 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : '保存环境失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterComponent = (e: React.FormEvent) => {
    e.preventDefault();
    registerComponent({
      name: compName.trim() || '可选测量测试组件',
      implementation: compImpl.trim() || 'custom_plugin',
      version: compVersion.trim() || '0.1.0',
      requiredVersion: '>=0.1.0',
      role: '可选插件测量组件',
      runnerId: 'runner_gpu_a',
      location: 'plugin://sandbox',
      available: true,
      optional: true,
      capabilities: [compCap.trim() || 'custom_metric'],
      inputs: ['robot_state'],
      outputs: ['synthetic_measurement'],
      parameters: { sample_hz: 10 },
      diagnostics: '通过统一组件登记机制接入',
    });
    setShowCompModal(false);
    setCompName('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            设备与仿真环境
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {apiMode ? '仅展示虚拟设备、R1 Pro 隔离回环与本地仿真环境。真机连接和控制均已禁用。'
              : '管理 R1 Pro 真机、Isaac Sim 与测试台，维护求解器组件并发起只读录制。连接本身不会触发动作。'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="apple-segmented inline-flex items-center text-[12px] font-medium shrink-0">
            <button
              onClick={() => setTab('targets')}
              className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
                tab === 'targets'
                  ? 'apple-segmented-active'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              设备列表 ({targets.length})
            </button>
            <button
              onClick={() => setTab('components')}
              className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
                tab === 'components'
                  ? 'apple-segmented-active'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              组件与环境 ({components.length})
            </button>
          </div>

          {!apiMode && (tab === 'targets' ? (
            <button
              disabled={sessionRole === 'observer'}
              onClick={() => setShowTargetModal(true)}
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              登记设备
            </button>
          ) : (
            <button
              disabled={sessionRole === 'observer'}
              onClick={() => setShowCompModal(true)}
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              登记新组件
            </button>
          ))}
        </div>
      </div>

      {tab === 'targets' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {targets.map((tgt) => (
              <SpotlightFrame
                key={tgt.id}
                chamfer={tgt.type === 'r1_pro' || tgt.type === 'isaac_sim'}
                accent={
                  tgt.fingerprintStatus === 'mismatch'
                    ? 'rose'
                    : tgt.connected
                    ? tgt.readOnly
                      ? 'cyan'
                      : 'emerald'
                    : 'blue'
                }
                className={tgt.disabled ? 'opacity-65' : ''}
              >
                <div data-target-id={tgt.id} className="p-6 space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <Cpu className="w-4 h-4 text-cyan-400" />
                        <h2 className="font-display text-lg font-semibold text-white">{tgt.alias}</h2>
                      </div>
                      <div className="text-xs font-mono text-slate-400 mt-1">{tgt.endpoint}</div>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        tgt.connected
                          ? tgt.readOnly
                            ? 'text-cyan-300'
                            : 'text-emerald-300'
                          : 'text-slate-500'
                      }`}
                    >
                      {apiMode ? (tgt.disabled ? '○ 缺少依赖' : '● 可用') :
                        tgt.connected ? (tgt.readOnly ? '● 只读已连接' : '● 已连接') : '○ 未连接'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 py-4 border-y border-white/[0.07] text-xs">
                    <div>
                      <div className="text-slate-500">平台服务</div>
                      <div className="font-medium text-emerald-300 mt-0.5">
                        {tgt.platformReachable ? '可达' : '不可达'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{apiMode ? '录制通道' : '反馈状态'}</div>
                      <div className="font-medium text-slate-200 mt-0.5">
                        {apiMode ? tgt.captureChannels?.length : tgt.feedbackAvailable ? '可用' : '无反馈'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{apiMode ? '提交方式' : '采样频率'}</div>
                      <div className="font-mono-num text-slate-200 mt-0.5">{apiMode ? tgt.accessMethod : `${tgt.samplingHz} Hz`}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{apiMode ? '当前任务' : '控制归属'}</div>
                      <div className="font-mono text-slate-300 truncate mt-0.5">{(apiMode ? tgt.activeRunId : tgt.controlOwner) || '空闲'}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-slate-500">{apiMode ? '支持部件' : '可读写部件'}</div>
                      <div className="font-mono break-words text-cyan-200/90 mt-0.5">{tgt.rwParts.join(' · ')}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-slate-500">支持回放模式</div>
                      <div className="text-slate-200 mt-0.5">
                        {tgt.supportedModes.map((m) => apiMode && m === 'hardware_replay' ? '回环回放' : MODE_LABELS[m]).join(' / ')}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">最近更新</div>
                      <div className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                        {apiMode ? tgt.lastUpdatedAt : tgt.lastUpdatedAt.slice(11)}
                      </div>
                    </div>
                  </div>

                  {tgt.fingerprintStatus === 'mismatch' && (
                    <div className="flex items-center gap-2 text-xs text-rose-200 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3.5 py-2.5">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                      主机指纹校验不匹配，已拒绝建立连接。
                    </div>
                  )}

                  {tgt.missingPartsReason && (
                    <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3.5 py-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                      {tgt.missingPartsReason}
                    </div>
                  )}

                  {tgt.activeRunId && (
                    <div className="flex items-center justify-between text-xs bg-cyan-500/10 border border-cyan-400/25 rounded-lg px-3.5 py-2.5 text-cyan-200">
                      <span>
                        活动任务：<span className="font-mono">{tgt.activeRunId}</span>
                      </span>
                      <button
                        onClick={() => navigate({ page: 'run_detail', runId: tgt.activeRunId! })}
                        className="font-medium underline"
                      >
                        定位任务
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {!apiMode && (!tgt.connected ? (
                        <button
                          disabled={tgt.disabled || sessionRole === 'observer'}
                          onClick={() => {
                            setConnectError('');
                            setConnectModalTarget(tgt);
                            setFpConfirmed(tgt.type !== 'r1_pro');
                            setSimMismatch(false);
                          }}
                          className="btn-primary-glow px-3.5 py-2 rounded-lg text-xs font-medium disabled:opacity-40 whitespace-nowrap"
                        >
                          {tgt.type === 'r1_pro' ? '核对指纹并连接' : '连接设备'}
                        </button>
                      ) : (
                        <button
                          disabled={sessionRole === 'observer'}
                          onClick={() => disconnectTarget(tgt.id)}
                          className="px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
                        >
                          断开连接
                        </button>
                      ))}

                      {(!apiMode || isMockTarget(tgt.id) || tgt.id === LOOPBACK_TARGET) && <button
                        disabled={tgt.disabled || sessionRole === 'observer' || (apiMode && !!tgt.activeRunId)}
                        onClick={() => {
                          if (apiMode) {
                            const channels = tgt.captureChannels || [];
                            setCapChannels(tgt.id === LOOPBACK_TARGET ? channels.filter(channel =>
                              ['observed.torso', 'observed.arm_left', 'observed.arm_right', 'observed.gripper_left', 'observed.gripper_right'].includes(channel)
                            ) : channels);
                          }
                          setCaptureTarget(tgt);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        只读录制
                      </button>}
                    </div>

                    <div className="flex items-center gap-3">
                      {!apiMode && <button
                        onClick={() => toggleTargetDisabled(tgt.id)}
                        disabled={sessionRole === 'observer'}
                        className="text-xs text-slate-400 hover:text-white disabled:opacity-40"
                      >
                        {tgt.disabled ? '启用' : '停用'}
                      </button>}
                      <button
                        onClick={() => navigate({ page: 'workbench', workbenchSource: { targetId: tgt.id } })}
                        className="px-3 py-2 rounded-lg border border-white/12 text-xs text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        前往回放
                      </button>
                    </div>
                  </div>
                </div>
              </SpotlightFrame>
            ))}
          </div>

          {/* Device Capability Matrix */}
          <SpotlightFrame accent="cyan" className="overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">设备能力与模式矩阵</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  直观比对各目标的部件读写权限与支持的回放模式，避免误下发不兼容轨迹。
                </p>
              </div>
              <span className="font-mono text-[11px] text-cyan-300/80">{apiMode ? '仅离线目标' : '底盘与左臂默认隔离'}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center">
                <thead className="text-slate-400 border-b border-white/[0.08] bg-white/[0.02]">
                  <tr>
                    <th className="px-5 py-3 text-left font-medium">目标设备</th>
                    <th className="px-3 py-3 font-medium">right_arm</th>
                    <th className="px-3 py-3 font-medium">right_gripper</th>
                    <th className="px-3 py-3 font-medium">cloth_mesh</th>
                    <th className="px-3 py-3 font-medium">姿态复现</th>
                    <th className="px-3 py-3 font-medium">物理重算</th>
                    <th className="px-3 py-3 font-medium">{apiMode ? '回环回放' : '真机回放'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {targets.map((t) => {
                    const cells = [
                      t.rwParts.includes('right_arm'),
                      t.rwParts.includes('right_gripper'),
                      t.rwParts.includes('cloth_mesh'),
                      t.supportedModes.includes('pose_replay'),
                      t.supportedModes.includes('physics_replay'),
                      t.supportedModes.includes('hardware_replay'),
                    ];
                    return (
                      <tr key={t.id} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-3 text-left">
                          <div className="font-medium text-white">{t.alias}</div>
                          <div className="font-mono text-[10px] text-slate-500">{t.model}</div>
                        </td>
                        {cells.map((ok, i) => (
                          <td key={i} className="px-3 py-3">
                            {ok ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/[0.03] border border-white/[0.07] text-slate-600">
                                <Minus className="w-3 h-3" />
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SpotlightFrame>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Atmospheric Sim Mesh Visual Showcase */}
          <SpotlightFrame className="min-h-[190px]">
            <div className="preserve-dark relative h-full min-h-[190px] flex items-end overflow-hidden">
              <img
                src={SIM_MESH_BANNER}
                alt="Isaac Sim 与 libuipc 可变形布料接触求解网格"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0B0B0D]/90 via-[#0B0B0D]/60 to-transparent" />
              <div className="relative z-10 p-6 max-w-2xl space-y-1.5">
                <div className="text-xs font-mono text-[#64D2FF] font-medium">Isaac Sim · libuipc · XT 碰撞几何</div>
                <h2 className="font-display text-xl font-semibold text-white">组合仿真求解器与插件注册表</h2>
                <p className="text-xs text-white/80 leading-relaxed">
                  {apiMode ? '组件由后端注册。可复查本机依赖，选择已登记的可选组件并保存新环境修订。' :
                    '统一管理各求解组件版本与可用性。切换 libuipc 状态后，下方依赖拓扑与回放工作台会立即同步重算兼容性。'}
                </p>
              </div>
            </div>
          </SpotlightFrame>

          {/* Live Simulation Dependency Graph */}
          {!apiMode && <SpotlightFrame accent="cyan" className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-white">实时仿真求解链路</h3>
              <span className="text-[11px] text-slate-400">切换表格中组件可用性可即时观察链路变化</span>
            </div>
            <SimPipelineGraph
              nodes={(() => {
                const isaac = components.find((c) => c.id === 'comp_isaac');
                const libuipc = components.find((c) => c.id === 'comp_libuipc');
                const xt = components.find((c) => c.id === 'comp_xt_collision');
                const gripper = components.find((c) => c.id === 'comp_gripper_drv');
                const upstreamOk = Boolean(isaac?.available && libuipc?.available && xt?.available);
                return [
                  {
                    id: 'isaac',
                    label: 'Isaac Sim 宿主',
                    sub: isaac ? `v${isaac.version}` : '未登记',
                    status: isaac?.available ? 'ok' : 'offline',
                  },
                  {
                    id: 'libuipc',
                    label: 'libuipc 布料求解',
                    sub: libuipc ? `v${libuipc.version}` : '未登记',
                    status: libuipc?.available ? 'ok' : 'offline',
                  },
                  {
                    id: 'xt',
                    label: 'XT 碰撞几何',
                    sub: xt ? `v${xt.version}` : '未登记',
                    status: xt?.available ? 'ok' : 'offline',
                  },
                  {
                    id: 'drv',
                    label: '右爪驱动适配',
                    sub: gripper ? `v${gripper.version}` : 'v1.0',
                    status: gripper ? (gripper.available ? 'ok' : 'offline') : 'ok',
                  },
                  {
                    id: 'out',
                    label: '结果轨迹合成',
                    sub: upstreamOk ? '物理重算就绪' : '受上游阻断',
                    status: upstreamOk ? 'ok' : 'failed',
                  },
                ];
              })()}
            />
          </SpotlightFrame>}

          <SpotlightFrame accent="blue" className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-white/[0.08] bg-white/[0.02]">
                  <tr>
                    <th className="px-5 py-3 font-medium">组件名称与用途</th>
                    <th className="px-5 py-3 font-medium">版本</th>
                    <th className="px-5 py-3 font-medium">运行位置</th>
                    <th className="px-5 py-3 font-medium">输入 / 输出</th>
                    <th className="px-5 py-3 font-medium">诊断状态</th>
                    <th className="px-5 py-3 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {components.map((c) => (
                    <tr key={c.id} data-component-id={c.id} className={!c.available ? 'bg-rose-500/[0.06]' : 'hover:bg-white/[0.02]'}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2 font-medium text-white">
                          <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                          {c.name}
                          {c.optional && <span className="text-[11px] text-slate-400">· 可选</span>}
                        </div>
                        <div className="text-slate-400 mt-0.5">{c.role}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono-num">
                        <div className="text-slate-200">{c.version}</div>
                        <div className="text-[10px] text-slate-500">{apiMode ? '契约' : '要求'} {c.requiredVersion}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px] text-slate-400">{c.location}</td>
                      <td className="px-5 py-3.5 font-mono text-[10px] text-slate-400">
                        <div>in: {c.inputs.join(', ')}</div>
                        <div>out: {c.outputs.join(', ')}</div>
                      </td>
                      <td className="px-5 py-3.5 max-w-xs">
                        <span className={c.available ? 'text-emerald-300 font-medium' : 'text-rose-300 font-medium'}>
                          {c.available ? '● 可用' : '✖ 缺失 / 离线'}
                        </span>
                        <div className="text-[11px] text-slate-400 mt-1">{c.diagnostics}</div>
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          disabled={apiMode && sessionRole === 'observer'}
                          onClick={() => probeComponent(c.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          复查
                        </button>
                        {!apiMode && <button
                          disabled={sessionRole === 'observer'}
                          onClick={() => toggleComponentAvailability(c.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium disabled:opacity-40 ${
                            c.available
                              ? 'border-amber-400/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                              : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                          }`}
                        >
                          {c.available ? '模拟缺失' : '恢复可用'}
                        </button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SpotlightFrame>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {environments.map((env) => (
              <SpotlightFrame key={env.id} accent="emerald" className="p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="font-display font-semibold text-white text-sm">
                    {env.name} <span className="font-mono text-cyan-300/80 ml-1">{env.version}</span>
                  </div>
                  {(!apiMode || env.id !== 'mock_env_v1') && <button data-environment-id={env.id}
                    disabled={sessionRole === 'observer'}
                    onClick={() => {
                      if (apiMode) {
                        setParent(env);
                        setEnvironmentName(env.name);
                        setExtraComponents([]);
                        return;
                      }
                      saveEnvironmentRevision({
                        name: env.name,
                        version: `${env.version}.${Math.floor(Math.random() * 9 + 1)}`,
                        scene: env.scene,
                        description: `派生自 ${env.id}`,
                        componentIds: env.componentIds,
                      });
                    }}
                    className="text-cyan-300 hover:underline disabled:opacity-40"
                  >
                    保存新修订
                  </button>}
                </div>
                <div className="font-mono text-[11px] text-slate-400">{env.scene}</div>
                <p className="text-slate-300/90 leading-relaxed">{env.description}</p>
                <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-400">
                  {env.steps.map((s) => s.name).join(' → ')}
                </div>
              </SpotlightFrame>
            ))}
          </div>
        </div>
      )}

      {parent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <form onSubmit={handleSaveEnvironment} className="glass-panel rounded-2xl w-full max-w-md p-6 space-y-4 text-xs text-slate-200">
            <h2 className="font-display text-base font-semibold">保存环境修订</h2>
            <p className="text-slate-400 break-all">父修订 {parent.id} · {parent.componentIds.join(' → ')}</p>
            <label className="block">环境名称
              <input className="studio-input w-full mt-2 px-3 py-2 rounded-lg" maxLength={160} required
                value={environmentName} onChange={e => setEnvironmentName(e.target.value)} />
            </label>
            {components.filter(c => c.optional && !parent.componentIds.includes(c.id)).map(c => (
              <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={extraComponents.includes(c.id)}
                  onChange={e => setExtraComponents(e.target.checked ? [...extraComponents, c.id] : extraComponents.filter(id => id !== c.id))} />
                添加可选组件 {c.name} · {c.outputs.join(', ')}
              </label>
            ))}
            <div className="flex justify-end gap-3">
              <button type="button" disabled={submitting} onClick={() => setParent(null)}>取消</button>
              <button type="submit" disabled={submitting || !environmentName.trim()} className="btn-primary-glow px-4 py-2 rounded-lg">确认保存</button>
            </div>
          </form>
        </div>
      )}

      {/* Connect Modal */}
      {connectModalTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">连接 {connectModalTarget.alias}</h2>
              <button onClick={() => setConnectModalTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmConnect} className="p-6 space-y-4 text-xs">
              {connectModalTarget.type === 'r1_pro' && (
                <>
                  <div className="p-3 rounded-lg bg-black/30 border border-white/10 space-y-1">
                    <div className="text-slate-400">待核对主机指纹</div>
                    <div className="font-mono text-[11px] text-cyan-200 break-all">
                      {connectModalTarget.expectedFingerprint}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fpConfirmed}
                      onChange={(e) => setFpConfirmed(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    <span>我已核对并信任该设备指纹</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-amber-300">
                    <input
                      type="checkbox"
                      checked={simMismatch}
                      onChange={(e) => setSimMismatch(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>模拟指纹不匹配</span>
                  </label>
                  <div>
                    <label className="block text-slate-300 mb-1.5">当次连接密码（不写入浏览器存储）</label>
                    <input
                      type="password"
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="模拟输入，关闭后立即清空"
                      className="studio-input w-full px-3 py-2 rounded-lg"
                    />
                  </div>
                </>
              )}

              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={connectReadOnly}
                  onChange={(e) => setConnectReadOnly(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>以只读模式连接（连接成功不会触发动作）</span>
              </label>

              {connectError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-400/30 text-rose-200">
                  {connectError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectModalTarget(null)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-slate-300 hover:bg-white/[0.06]"
                >
                  取消
                </button>
                <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg font-medium">
                  建立连接
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Capture Modal */}
      {captureTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">只读录制 · {captureTarget.alias}</h2>
              <button disabled={submitting} onClick={() => setCaptureTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleStartCapture} className="max-h-[75vh] overflow-y-auto p-6 space-y-4 text-xs">
              <p className="text-slate-400">{apiMode ? '使用隔离回环生成合成记录。录制自动结束，无控制指令发出。' :
                '只读采集不会产生任何运动输出，刷新页面后仍可找回进行中的录制。'}</p>
              <div className="space-y-2">
                <div className="font-medium text-slate-200">选择通道</div>
                {(apiMode ? captureTarget.captureChannels ?? [] : ['arm.observed', 'gripper.observed', 'palm.pose']).map((ch) => (
                  <label key={ch} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={capChannels.includes(ch)}
                      onChange={(e) =>
                        setCapChannels((prev) =>
                          e.target.checked ? [...prev, ch] : prev.filter((x) => x !== ch)
                        )
                      }
                      className="accent-cyan-400"
                    />
                    <span className="font-mono">{ch}</span>
                  </label>
                ))}
              </div>
              {!apiMode && <div>
                <label className="block font-medium text-slate-200 mb-1.5">录制说明</label>
                <input
                  value={capNotes}
                  onChange={(e) => setCapNotes(e.target.value)}
                  placeholder="例如：真机捡包布示教录制"
                  className="studio-input w-full px-3 py-2 rounded-lg"
                />
              </div>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setCaptureTarget(null)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-slate-300"
                >
                  取消
                </button>
                <button type="submit" disabled={submitting || !capChannels.length || sessionRole === 'observer'} className="btn-primary-glow px-4 py-2 rounded-lg font-medium disabled:opacity-40">
                  {submitting ? '正在启动…' : '开始只读录制'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Component Modal */}
      {showCompModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">登记新仿真组件 / 插件</h2>
              <button onClick={() => setShowCompModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRegisterComponent} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 mb-1.5">组件名称</label>
                <input
                  required
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="例如：滑移检测测量插件"
                  className="studio-input w-full px-3 py-2 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1.5">实现标识</label>
                  <input
                    value={compImpl}
                    onChange={(e) => setCompImpl(e.target.value)}
                    className="studio-input w-full px-3 py-2 font-mono rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1.5">版本</label>
                  <input
                    value={compVersion}
                    onChange={(e) => setCompVersion(e.target.value)}
                    className="studio-input w-full px-3 py-2 font-mono rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1.5">能力声明</label>
                <input
                  value={compCap}
                  onChange={(e) => setCompCap(e.target.value)}
                  className="studio-input w-full px-3 py-2 font-mono rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCompModal(false)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-slate-300"
                >
                  取消
                </button>
                <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg font-medium">
                  登记组件
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Target Modal */}
      {showTargetModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">登记新设备</h2>
              <button onClick={() => setShowTargetModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                registerTarget({
                  alias: tgtAlias.trim() || '新测试设备',
                  type: tgtType,
                  endpoint: `mock://${tgtType}-${Math.floor(Math.random() * 90 + 10)}`,
                  model: tgtHasGripper ? 'R1 Pro (双臂+右爪)' : '无夹爪单臂测试台',
                  hasGripper: tgtHasGripper,
                });
                setShowTargetModal(false);
                setTgtAlias('');
              }}
              className="p-6 space-y-4 text-xs"
            >
              <div>
                <label className="block text-slate-300 mb-1.5">设备别名</label>
                <input
                  required
                  value={tgtAlias}
                  onChange={(e) => setTgtAlias(e.target.value)}
                  placeholder="例如：实验室单臂测试架"
                  className="studio-input w-full px-3 py-2 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1.5">设备类型</label>
                <select
                  value={tgtType}
                  onChange={(e) => setTgtType(e.target.value as TargetDevice['type'])}
                  className="studio-input w-full px-3 py-2 rounded-lg"
                >
                  <option value="single_arm_test">无夹爪单臂测试台</option>
                  <option value="r1_pro">R1 Pro 真机</option>
                  <option value="isaac_sim">Isaac Sim 仿真节点</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tgtHasGripper}
                  onChange={(e) => setTgtHasGripper(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>配备右夹爪</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTargetModal(false)}
                  className="px-4 py-2 rounded-lg border border-white/15 text-slate-300"
                >
                  取消
                </button>
                <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg font-medium">
                  确认登记
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
