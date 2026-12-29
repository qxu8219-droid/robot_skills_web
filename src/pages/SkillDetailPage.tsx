import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  GitBranch,
  GitCompare,
  Lock,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { DomainBadge, EffectBadge, StatusBadge } from '../components/Badges';
import { SpotlightFrame } from '../components/CreativeWidgets';
import { useApp } from '../store/AppContext';
import { PhaseMark, SkillRevision } from '../types/domain';

export const SkillDetailPage: React.FC = () => {
  const {
    apiMode,
    route,
    navigate,
    setDraftDirty,
    skills,
    episodes,
    environments,
    components,
    runs,
    deriveRevision,
    updateDraftRevision: persist,
    publishRevision,
    sessionRole,
    notify,
  } = useApp();

  const skill = skills.find((s) => s.id === route.skillId) ?? (!route.skillId ? skills[0] : undefined);
  const [selectedRevId, setSelectedRevId] = useState(route.revisionId);
  const [compareRevId, setCompareRevId] = useState('');
  const [newPhaseName, setNewPhaseName] = useState('');
  const [edit, setEdit] = useState<Partial<SkillRevision>>({});
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(edit).length > 0;
  useEffect(() => {
    if (!dirty) return;
    setDraftDirty(true);
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      setDraftDirty(false);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [dirty, setDraftDirty]);

  const base = skill?.revisions.find(r => r.id === (selectedRevId || skill.activeRevisionId));
  if (!skill || !base) return (
    <div className="glass-panel p-6">未找到指定技能或修订。
      <button className="text-cyan-300" onClick={() => navigate({ page: 'skills' })}>返回技能库</button>
    </div>
  );
  const rev = {...base, ...edit};
  const isLocked = saving || rev.status === 'published' || sessionRole === 'observer' || (apiMode && skill.archived);
  const updateDraftRevision = (skillId: string, id: string, changes: Partial<SkillRevision>) => {
    if (!apiMode) return persist(skillId, id, changes);
    setEdit(prev => ({ ...prev, ...changes }));
  };
  const save = async () => {
    if (!dirty) return true;
    setSaving(true);
    try {
      const result = await persist(skill.id, rev.id, edit);
      if (result) setEdit({});
      return result;
    } finally {
      setSaving(false);
    }
  };
  const env = environments.find((e) => e.id === rev.environmentRevisionId);
  const relatedRuns = runs.filter((r) => r.skillId === skill.id);
  const compareRev = skill.revisions.find((r) => r.id === compareRevId);

  const handleDerive = async () => {
    const derived = await deriveRevision(skill.id, rev.id);
    if (derived) setSelectedRevId(derived.id);
  };

  const handleAddPhase = () => {
    if (!newPhaseName.trim() || isLocked) return;
    const next: PhaseMark = {
      id: `ph_${Math.random().toString(36).slice(2, 6)}`,
      name: newPhaseName.trim(),
      startSec: Math.max(0, rev.durationSec - 1),
      endSec: rev.durationSec,
    };
    updateDraftRevision(skill.id, rev.id, { phases: [...rev.phases, next] });
    setNewPhaseName('');
    if (!apiMode) notify('已添加阶段标记（不改动原始采样点）', 'info');
  };

  const handleUpdatePhase = (id: string, patch: Partial<PhaseMark>) => {
    if (isLocked) return;
    updateDraftRevision(skill.id, rev.id, {
      phases: rev.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const handleDeletePhase = (id: string) => {
    if (isLocked) return;
    updateDraftRevision(skill.id, rev.id, {
      phases: rev.phases.filter((p) => p.id !== id),
    });
  };

  const handleUpdateParam = (key: string, val: string) => {
    if (isLocked) return;
    updateDraftRevision(skill.id, rev.id, {
      parameters: rev.parameters.map((p) =>
        p.key === key ? { ...p, defaultValue: val === '' ? null : Number.isNaN(Number(val)) ? val : Number(val) } : p
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            onClick={() => navigate({ page: 'skills' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/[0.03] text-xs text-slate-300 hover:bg-white/[0.08]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回技能库
          </button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-2xl font-semibold text-white">{skill.name}</h1>
              <DomainBadge domain={rev.source} />
              {rev.isPreviewSnippet && (
                <span className="text-xs text-amber-300">· 仅预览片段</span>
              )}
            </div>
            <div className="text-xs font-mono text-slate-500 mt-0.5">
              {skill.id} · {rev.id} {rev.parentRevisionId ? `(派生自 ${rev.parentRevisionId})` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {apiMode && dirty && (
            <button disabled={isLocked} className="btn-primary-glow rounded-lg px-3 py-2 text-xs" onClick={save}>
              {saving ? '正在保存…' : '保存草稿'}
            </button>
          )}
          <button
            onClick={handleDerive}
            disabled={sessionRole === 'observer' || (apiMode && (skill.archived || rev.status !== 'published'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.09] disabled:opacity-40"
          >
            <GitBranch className="w-3.5 h-3.5" />
            派生新修订
          </button>
          {rev.status === 'draft' && (
            <button
              onClick={async () => { if (await save()) publishRevision(skill.id, rev.id); }}
              disabled={isLocked || (apiMode && !rev.episodeId)}
              title={apiMode && !rev.episodeId ? '请先关联标准轨迹' : undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-medium hover:bg-emerald-500/30 disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              发布并锁定
            </button>
          )}
          <button
            disabled={apiMode && (rev.status !== 'published' || !rev.episodeId)}
            title={apiMode && rev.status === 'draft' ? '请先发布修订' : undefined}
            onClick={() =>
              navigate({
                page: 'workbench',
                workbenchSource: {
                  skillId: skill.id,
                  revisionId: rev.id,
                  trackIds: rev.trackIds,
                  episodeId: rev.episodeId ?? (apiMode ? undefined : episodes[0]?.id),
                },
              })
            }
            className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium"
          >
            <Play className="w-3.5 h-3.5" />
            送入回放工作台
          </button>
        </div>
      </div>

      {/* Revision selector strip */}
      <SpotlightFrame accent="cyan" className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-400 mr-1">修订版本</span>
          {skill.revisions.map((r) => (
            <button
              key={r.id}
              onClick={async () => { if (await save()) setSelectedRevId(r.id); }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                r.id === rev.id
                  ? 'bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 font-medium'
                  : 'border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {r.status === 'published' && <Lock className="w-3 h-3 opacity-70" />}
              {r.version} · {r.variant}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <GitCompare className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={compareRevId}
            onChange={(e) => setCompareRevId(e.target.value)}
            className="studio-input px-2.5 py-1.5 rounded-lg text-xs"
          >
            <option value="">对比其他修订…</option>
            {skill.revisions
              .filter((r) => r.id !== rev.id)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  对比 {r.version} ({r.variant})
                </option>
              ))}
          </select>
        </div>
      </SpotlightFrame>

      {rev.status === 'published' && (
        <div className="text-xs text-slate-400 flex items-center gap-2 px-1">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          当前修订 <span className="font-mono text-slate-200">{rev.version}</span> 已发布锁定，确保历史运行始终可追溯；如需改动请派生新修订。
        </div>
      )}

      {/* Optional Revision Diff */}
      {compareRev && (
        <div className="glass-panel rounded-xl p-5 space-y-3 border-cyan-500/25">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-cyan-200">
              修订差异对比：{rev.version} vs {compareRev.version}
            </h2>
            <button onClick={() => setCompareRevId('')} className="text-xs text-slate-400 hover:text-white">
              关闭
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-white/[0.08]">
                <tr>
                  <th className="py-2 pr-4 font-medium">项目</th>
                  <th className="py-2 pr-4 font-medium">{rev.version} ({rev.variant})</th>
                  <th className="py-2 font-medium">{compareRev.version} ({compareRev.variant})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                <tr>
                  <td className="py-2.5 text-slate-400">关联轨迹</td>
                  <td className="py-2.5 font-mono text-slate-200">{rev.episodeId || '未关联'}</td>
                  <td className="py-2.5 font-mono text-slate-200">{compareRev.episodeId || '未关联'}</td>
                </tr>
                {rev.parameters.map((p) => {
                  const other = compareRev.parameters.find((x) => x.key === p.key);
                  const diff = String(p.defaultValue) !== String(other?.defaultValue);
                  return (
                    <tr key={p.key} className={diff ? 'bg-amber-500/10' : ''}>
                      <td className="py-2.5 text-slate-300">{p.label}</td>
                      <td className="py-2.5 font-mono-num text-white">
                        {p.defaultValue ?? '未设定'} {p.unit}
                      </td>
                      <td className="py-2.5 font-mono-num text-slate-300">
                        {other?.defaultValue ?? '未设定'} {other?.unit ?? p.unit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Basic info */}
          <div className="glass-panel rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-sm font-semibold text-white">修订信息与关联轨迹</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="text-slate-400 block mb-1.5">变体名称</label>
                <input
                  disabled={isLocked}
                  value={rev.variant}
                  onChange={(e) => updateDraftRevision(skill.id, rev.id, { variant: e.target.value })}
                  className="studio-input w-full px-3 py-2 rounded-lg"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1.5">关联标准轨迹</label>
                <div className="flex gap-2">
                  <select
                    disabled={isLocked}
                    value={rev.episodeId || ''}
                    onChange={(e) =>
                      updateDraftRevision(skill.id, rev.id, { episodeId: e.target.value || null })
                    }
                    className="studio-input flex-1 px-3 py-2 rounded-lg"
                  >
                    <option value="">未关联</option>
                    {episodes.map((ep) => (
                      <option key={ep.id} value={ep.id}>
                        {ep.title}{apiMode && ' · ' + ep.id.slice(0, 11)}
                      </option>
                    ))}
                  </select>
                  {rev.episodeId && (
                    <button
                      onClick={() => navigate({ page: 'data_inspect', episodeId: rev.episodeId! })}
                      className="px-3 py-2 border border-white/15 rounded-lg text-slate-200 hover:bg-white/[0.06] shrink-0"
                    >
                      检查
                    </button>
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-400 block mb-1.5">修订说明</label>
                <textarea
                  disabled={isLocked}
                  value={rev.notes}
                  onChange={(e) => updateDraftRevision(skill.id, rev.id, { notes: e.target.value })}
                  rows={2}
                  className="studio-input w-full px-3 py-2 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Phase timeline editor */}
          <SpotlightFrame chamfer accent="cyan">
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">阶段时间轴</h2>
                <p className="text-xs text-slate-400 mt-0.5">编辑阶段标记不会改变原始轨迹采样点</p>
              </div>
              <span className="text-xs font-mono-num text-cyan-300">总时长 {apiMode ? rev.durationSec : rev.durationSec.toFixed(1)} s</span>
            </div>

            <div className="h-10 rounded-lg overflow-hidden flex border border-slate-900/10 dark:border-white/10 bg-slate-100 dark:bg-slate-950/60">
              {rev.phases.map((p, idx) => {
                const widthPct = Math.max(4, ((p.endSec - p.startSec) / Math.max(0.1, rev.durationSec)) * 100);
                const colors = [
                  'bg-slate-200 text-slate-800 dark:bg-slate-700/60 dark:text-slate-100',
                  'bg-blue-100 text-blue-900 dark:bg-blue-600/50 dark:text-blue-100',
                  'bg-cyan-100 text-cyan-900 dark:bg-cyan-500/45 dark:text-cyan-50',
                  'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/45 dark:text-emerald-50',
                  'bg-amber-100 text-amber-900 dark:bg-amber-500/45 dark:text-amber-50',
                  'bg-indigo-100 text-indigo-900 dark:bg-indigo-500/45 dark:text-indigo-100',
                ];
                return (
                  <div
                    key={p.id}
                    style={{ width: `${widthPct}%` }}
                    className={`flex items-center justify-center text-[11px] font-medium border-r border-white/60 dark:border-black/30 last:border-r-0 truncate px-1 ${colors[idx % colors.length]}`}
                  >
                    {p.name}
                  </div>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-400 border-b border-white/[0.08]">
                  <tr>
                    <th className="text-left py-2 font-medium">阶段</th>
                    <th className="text-left py-2 font-medium w-24">开始 (s)</th>
                    <th className="text-left py-2 font-medium w-24">结束 (s)</th>
                    <th className="text-left py-2 font-medium">备注</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {rev.phases.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-2">
                        <input
                          disabled={isLocked}
                          value={p.name}
                          onChange={(e) => handleUpdatePhase(p.id, { name: e.target.value })}
                          className="studio-input w-full px-2.5 py-1.5 rounded-md"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          step={0.1}
                          disabled={isLocked}
                          value={p.startSec}
                          onChange={(e) => handleUpdatePhase(p.id, { startSec: Number(e.target.value) })}
                          className="studio-input w-full px-2.5 py-1.5 font-mono-num rounded-md"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          step={0.1}
                          disabled={isLocked}
                          value={p.endSec}
                          onChange={(e) => handleUpdatePhase(p.id, { endSec: Number(e.target.value) })}
                          className="studio-input w-full px-2.5 py-1.5 font-mono-num rounded-md"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          disabled={isLocked}
                          value={p.note || ''}
                          onChange={(e) => handleUpdatePhase(p.id, { note: e.target.value })}
                          className="studio-input w-full px-2.5 py-1.5 rounded-md"
                        />
                      </td>
                      <td className="py-2 text-right">
                        {!isLocked && (
                          <button
                            onClick={() => handleDeletePhase(p.id)}
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!isLocked && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder="新阶段名称（如：二次调整）"
                  className="studio-input px-3 py-1.5 text-xs rounded-lg flex-1"
                />
                <button
                  onClick={handleAddPhase}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/[0.06]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增阶段
                </button>
              </div>
            )}
          </div>
          </SpotlightFrame>

          {/* Parameters */}
          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">参数定义</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-400 border-b border-white/[0.08]">
                  <tr>
                    <th className="text-left py-2 font-medium">参数</th>
                    <th className="text-left py-2 font-medium">用途</th>
                    <th className="text-left py-2 font-medium w-32">默认值</th>
                    <th className="text-left py-2 font-medium w-24">历史实参</th>
                    <th className="text-left py-2 font-medium">说明</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {rev.parameters.map((p) => (
                    <tr key={p.key}>
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-slate-200">{p.label}</div>
                        <div className="font-mono text-[10px] text-slate-500">{p.key}</div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <span className={p.group === 'plan' ? 'text-cyan-300' : 'text-slate-400'}>
                          {p.group === 'plan' ? '影响计划' : '历史记录'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            disabled={isLocked}
                            value={p.defaultValue === null ? '' : String(p.defaultValue)}
                            placeholder="未设定"
                            onChange={(e) => handleUpdateParam(p.key, e.target.value)}
                            className="studio-input w-20 px-2 py-1 font-mono-num rounded-md"
                          />
                          <span className="text-slate-500">{p.unit}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 font-mono-num text-slate-300">
                        {p.historicalValue === null || p.historicalValue === undefined
                          ? '未设定'
                          : `${p.historicalValue} ${p.unit}`}
                      </td>
                      <td className="py-2.5 text-slate-400">{p.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">仿真环境与组件依赖</h2>
              <button
                onClick={() => navigate({ page: 'targets' })}
                className="text-xs text-cyan-300 hover:underline"
              >
                管理组件
              </button>
            </div>
            <select
              disabled={isLocked}
              value={rev.environmentRevisionId}
              onChange={(e) => updateDraftRevision(skill.id, rev.id, { environmentRevisionId: e.target.value })}
              className="studio-input w-full px-3 py-2 text-xs rounded-lg"
            >
              {apiMode && <option value="">未指定</option>}
              {environments.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.version})
                </option>
              ))}
            </select>
            {env && <div className="text-[11px] font-mono text-slate-500">{env.scene}</div>}
            <div className="divide-y divide-white/[0.06] pt-1">
              {apiMode && rev.requiredCapabilities.length > 0 && (
                <div className="py-2 text-xs">所需能力 · {rev.requiredCapabilities.join(' / ')}</div>
              )}
              {rev.requiredComponents.map((cid) => {
                const comp = components.find((c) => c.id === cid);
                const ok = comp?.available ?? false;
                return (
                  <div key={cid} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-slate-200">{comp?.name || cid}</div>
                      <div className="font-mono text-[10px] text-slate-500">{comp?.version || '未知'}</div>
                    </div>
                    <span className={ok ? 'text-emerald-300' : 'text-rose-300'}>
                      {ok ? '● 就绪' : '✖ 缺失'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">任务语义记录</h2>
            {apiMode && rev.sourceDetails && (
              <details className="text-xs text-slate-300">
                <summary className="cursor-pointer">查看已保存的机器人、工具、坐标变换与抓点标定</summary>
                <pre className="mt-2 max-h-64 overflow-auto">{JSON.stringify(rev.sourceDetails, null, 2)}</pre>
              </details>
            )}
            <p className="text-[11px] text-slate-400">
              {apiMode ? '下方可补充文字说明，已保存的标定数据请展开上方明细查看。' : '仅保存意图、工具与抓点坐标语义，未知项保留为空。'}
            </p>
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['intent', '任务意图'],
                  ['targetObject', '操作对象'],
                  ['referenceFrame', '参考坐标系'],
                  ['rightTcp', '右工具中心点 (TCP)'],
                  ['graspAnchor', '抓取锚点'],
                  ['releaseAnchor', '释放锚点'],
                  ['dataSource', '数据来源'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="text-slate-400 block mb-1">{label}</label>
                  <input
                    disabled={isLocked}
                    value={rev.semantics[field] ?? ''}
                    placeholder={apiMode ? '未填写说明' : '未知 / 未标定'}
                    onChange={(e) =>
                      updateDraftRevision(skill.id, rev.id, {
                        semantics: { ...rev.semantics, [field]: e.target.value || null },
                      })
                    }
                    className="studio-input w-full px-2.5 py-1.5 rounded-md font-mono text-[11px]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">历史运行</h2>
            {relatedRuns.length === 0 ? (
              <div className="text-xs text-slate-500">暂无关联运行记录</div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {relatedRuns.slice(0, 4).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => navigate({ page: 'run_detail', runId: r.id })}
                    className="w-full text-left py-3 hover:bg-white/[0.02] transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-cyan-200">{r.id}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {r.revisionVersion || r.revisionId}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={r.status} />
                      <EffectBadge effect={r.taskEffect} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
