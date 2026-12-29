import React, { useMemo, useState } from 'react';
import { GitCompare, Play, Search, Sliders } from 'lucide-react';
import {
  CompletenessBadge,
  DeviceResultBadge,
  EffectBadge,
  StatusBadge,
} from '../components/Badges';
import { MetricRing, SpotlightFrame } from '../components/CreativeWidgets';
import { MODE_LABELS } from '../data/seed';
import { useApp } from '../store/AppContext';
import { TaskEffect } from '../types/domain';
import { activeRun, API_MODE_LABELS, reviewSource } from '../api/review';

const DIRECTION_LABELS: Record<string, string> = {
  real_to_sim: '真机 → 仿真',
  sim_to_real: '仿真 → 真机',
  sim_only: '仿真重算',
  real_capture: '只读录制',
  real_replay: '真机回放',
};

export const RunsPage: React.FC = () => {
  const { apiMode, runs, skills, targets, navigate } = useApp();

  const modes = apiMode ? API_MODE_LABELS : MODE_LABELS;
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('all');
  const [targetFilter, setTargetFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [effectFilter, setEffectFilter] = useState<'all' | TaskEffect>('all');
  const [anomalyFilter, setAnomalyFilter] = useState('all');
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);

  const groupCounts = useMemo(() => {
    const map: Record<string, number> = {};
    runs.forEach((r) => {
      if (!r.upstreamGroupId) return;
      map[r.upstreamGroupId] = (map[r.upstreamGroupId] || 0) + 1;
    });
    return map;
  }, [runs]);

  const filtered = useMemo(() => {
    return runs.filter((r) => {
      if (dateFilter && r.startedAt.slice(0, 10) !== dateFilter) return false;
      if (skillFilter !== 'all' && r.skillId !== skillFilter) return false;
      if (targetFilter !== 'all' && r.targetId !== targetFilter) return false;
      if (kindFilter !== 'all') {
        if (kindFilter === 'capture' && r.kind !== 'capture') return false;
        if (kindFilter !== 'capture' && r.mode !== kindFilter) return false;
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (effectFilter !== 'all' && r.taskEffect !== effectFilter) return false;
      if (anomalyFilter !== 'all' && r.anomalyCategory !== anomalyFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          r.id.toLowerCase().includes(q) ||
          r.targetId.toLowerCase().includes(q) ||
          r.outputs.some(o => o.episodeId.toLowerCase().includes(q)) ||
          r.targetAlias.toLowerCase().includes(q) ||
          (r.parentRunId || '').toLowerCase().includes(q) ||
          (r.revisionVersion || r.revisionId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [runs, query, dateFilter, skillFilter, targetFilter, kindFilter, statusFilter, effectFilter, anomalyFilter]);

  const canCompare = selectedForCompare.length === 2 && selectedForCompare.every(
    id => runs.some(r => r.id === id && (!apiMode || !activeRun(r)))
  );

  const toggleCompare = (id: string) => {
    setSelectedForCompare((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            运行记录
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            查看进行中与历史回放、只读录制。发送完成、设备回报与人工任务效果各自独立记录。
          </p>
        </div>

        <button
          disabled={!canCompare}
          onClick={() =>
            navigate({
              page: 'run_detail',
              runId: selectedForCompare[0],
              compareRunId: selectedForCompare[1],
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 text-xs font-medium hover:bg-cyan-500/25 disabled:opacity-35 whitespace-nowrap"
        >
          <GitCompare className="w-3.5 h-3.5" />
          对比所选 ({selectedForCompare.length}/2)
        </button>
      </div>

      {/* Outcome Separation Triad */}
      {(() => {
        const total = Math.max(1, runs.length);
        const sendDone = runs.filter((r) => r.status === 'completed').length;
        const deviceDone = runs.filter(
          (r) => r.deviceResult === 'completed' || r.deviceResult === 'accepted'
        ).length;
        const humanSuccess = runs.filter((r) => r.taskEffect === 'success').length;
        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SpotlightFrame className="p-4">
              <MetricRing
                label="① 发送 / 执行完成"
                value={String(sendDone)}
                unit={`/ ${runs.length}`}
                percent={(sendDone / total) * 100}
                color="#0071E3"
                sublabel="指令序列已送达或录制结束"
              />
            </SpotlightFrame>
            <SpotlightFrame className="p-4">
              <MetricRing
                label="② 设备已接收 / 完成"
                value={String(deviceDone)}
                unit={`/ ${runs.length}`}
                percent={(deviceDone / total) * 100}
                color="#5E5CE6"
                sublabel="仅反映执行端状态反馈"
              />
            </SpotlightFrame>
            <SpotlightFrame className="p-4">
              <MetricRing
                label="③ 人工已验证成功"
                value={String(humanSuccess)}
                unit={`/ ${runs.length}`}
                percent={(humanSuccess / total) * 100}
                color="#34C759"
                sublabel="不等于发送完成，需人工标注"
              />
            </SpotlightFrame>
          </div>
        );
      })()}

      {/* Filters */}
      <SpotlightFrame accent="cyan" className="p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索运行 ID、上游 ID 或设备…"
            className="studio-input w-full pl-9 pr-3 py-2 text-sm rounded-lg"
          />
        </div>
        {apiMode && <input
          type="date" aria-label="运行日期" title="运行日期" value={dateFilter}
          onChange={e => setDateFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        />}
        <select
          value={skillFilter}
          onChange={(e) => setSkillFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部技能</option>
          {skills.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部设备</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.alias}
            </option>
          ))}
        </select>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部类型</option>
          <option value="physics_replay">仿真物理重算</option>
          <option value="pose_replay">{modes.pose_replay}</option>
          <option value="hardware_replay">{modes.hardware_replay}</option>
          <option value="capture">只读录制</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部状态</option>
          <option value="queued">等待执行</option>
          <option value="running">运行中</option>
          <option value="finishing">收尾中</option>
          <option value="unknown">状态未知</option>
          <option value="cancel_requested">取消待确认</option>
          <option value="completed">已完成</option>
          <option value="failed">失败</option>
          <option value="cancelled">已取消</option>
        </select>
        <select
          value={effectFilter}
          onChange={(e) => setEffectFilter(e.target.value as 'all' | TaskEffect)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部任务效果</option>
          <option value="success">仅任务成功</option>
          <option value="failure">仅任务失败</option>
          <option value="unknown">未知 / 待标注</option>
        </select>
        <select
          value={anomalyFilter}
          onChange={(e) => setAnomalyFilter(e.target.value)}
          className="studio-input px-3 py-2 text-xs rounded-lg"
        >
          <option value="all">全部异常</option>
          <option value="none">无异常</option>
          {apiMode ? <option value="disconnected">结果未知</option> : <option value="contact_failed">接触求解失败</option>}
          <option value="partial_archive">部分归档</option>
          <option value="cancel_pending">取消待确认</option>
        </select>
      </SpotlightFrame>

      {/* Table */}
      <SpotlightFrame accent="blue" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-400 border-b border-white/[0.08] bg-white/[0.02]">
              <tr>
                <th className="px-4 py-3 text-center font-medium whitespace-nowrap">对比</th>
                <th className="px-4 py-3 font-medium">运行记录</th>
                <th className="px-4 py-3 font-medium">目标 / 方向</th>
                <th className="px-4 py-3 font-medium">进度</th>
                <th className="px-4 py-3 font-medium">执行状态</th>
                <th className="px-4 py-3 font-medium">设备回报</th>
                <th className="px-4 py-3 font-medium">任务效果</th>
                <th className="px-4 py-3 font-medium">归档</th>
                <th className="px-4 py-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center text-slate-500">
                    {apiMode && !runs.length ? '暂无运行记录。可到回放工作台生成计划，再启动模拟回放。' : '无匹配的运行记录'}
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const skill = skills.find((s) => s.id === r.skillId);
                  const isGrouped = (groupCounts[r.upstreamGroupId] || 0) > 1;
                  const checked = selectedForCompare.includes(r.id);
                  const next = apiMode ? reviewSource(r, r.mode === 'physics_replay' ? 'command' : 'observed') : undefined;
                  return (
                    <tr
                      key={r.id}
                      className={`transition-colors ${checked ? 'bg-cyan-500/[0.08]' : 'hover:bg-white/[0.03]'}`}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={'对比 ' + r.id}
                          disabled={apiMode && activeRun(r)}
                          onChange={() => toggleCompare(r.id)}
                          className="accent-cyan-400 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          onClick={() => navigate({ page: 'run_detail', runId: r.id })}
                          className="text-left font-mono font-semibold text-cyan-300 hover:underline break-all min-w-44"
                        >
                          {r.id}
                        </button>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{skill?.name || (r.kind === 'capture' ? '只读采集' : '未关联技能')}</span>
                          {(r.revisionVersion || r.revisionId) && (
                            <span className="font-mono text-slate-500 break-all">· {r.revisionVersion || r.revisionId}</span>
                          )}
                          {isGrouped && <span className="text-indigo-300">· 同源对照</span>}
                        </div>
                        {r.parentRunId && (
                          <div className="font-mono text-[10px] text-slate-500 mt-0.5 break-all">
                            上游 {r.parentRunId}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-slate-100">{r.targetAlias}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {apiMode && r.synthetic ? (r.kind === 'capture' ? '合成录制' : '合成回环')
                            : apiMode && r.direction === 'sim_only' ? '仿真' : DIRECTION_LABELS[r.direction] || r.direction}
                          {r.mode ? ' · ' + modes[r.mode] : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-num text-slate-200">
                        {r.kind === 'capture' ? (
                          <span>
                            {r.recordedSamples ?? 0} 帧 · {r.durationSec.toFixed(1)}s
                          </span>
                        ) : (
                          <span>
                            {apiMode && !r.plannedCount ? '—' : r.submittedCount + '/' + r.plannedCount}
                          </span>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">{r.startedAt.slice(5, 16)}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <DeviceResultBadge result={r.deviceResult} />
                      </td>
                      <td className="px-4 py-3.5">
                        <EffectBadge effect={r.taskEffect} />
                      </td>
                      <td className="px-4 py-3.5">
                        <CompletenessBadge completeness={r.archiveCompleteness} />
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          title={apiMode ? (next ? '选用本轮输出前往工作台' : '暂无完整可复用的输出') : '沿用参数前往回放台'}
                          disabled={apiMode && !next}
                          onClick={() =>
                            navigate({
                              page: 'workbench',
                              workbenchSource: apiMode ? next : {
                                episodeId: r.episodeId,
                                skillId: r.skillId ?? undefined,
                                revisionId: r.revisionId ?? undefined,
                                parentRunId: r.id,
                                mode: r.mode,
                                targetId: r.targetId,
                                params: r.paramsSnapshot,
                              },
                            })
                          }
                          className="p-2 rounded-lg border border-white/12 text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-30"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => navigate({ page: 'run_detail', runId: r.id })}
                          className="btn-primary-glow inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full font-medium"
                        >
                          <Play className="w-3 h-3" />
                          详情
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SpotlightFrame>
    </div>
  );
};
