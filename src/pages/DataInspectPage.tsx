import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Pause,
  Play,
  RefreshCw,
  Save,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { download, job } from '../api/client';
import type { LibraryImport, LibraryEpisode } from '../api/libraryAdapters';
import { ClothPreview } from '../components/ClothPreview';
import { TrackPreview } from './TrackPreview';
import { DomainBadge, RoleBadge } from '../components/Badges';
import { JointAngleDial, SpotlightFrame } from '../components/CreativeWidgets';
import { RobotCanvasPreview } from '../components/RobotCanvasPreview';
import { JOINT_LABELS } from '../data/seed';
import { useApp } from '../store/AppContext';
import { SourceFieldInfo, TrackRole } from '../types/domain';

const JOINT_KEYS = [
  'right_shoulder_pitch',
  'right_shoulder_roll',
  'right_elbow_pitch',
  'right_wrist_pitch',
  'right_gripper_width',
];

const LINE_COLORS = ['#0071E3', '#5E5CE6', '#34C759', '#FF9500', '#FF3B30'];

export const DataInspectPage: React.FC = () => {
  const {
    apiMode,
    route,
    navigate,
    imports,
    episodes,
    skills,
    mappings,
    updateImportFields,
    normalizeImport,
    saveMappingTemplate,
    linkEpisodeToSkill,
    notify,
    sessionRole,
    theme,
  } = useApp();
  const isLight = theme === 'light';

  const imp = route.importId ? imports.find((i) => i.id === route.importId) : undefined;
  const ep = useMemo(() => {
    if (route.episodeId) return episodes.find((e) => e.id === route.episodeId);
    if (imp?.normalizedEpisodeId) return episodes.find((e) => e.id === imp.normalizedEpisodeId);
    return apiMode ? undefined : episodes[0];
  }, [route.episodeId, imp, episodes, apiMode]);

  const inspection = apiMode ? imp as LibraryImport | undefined : undefined;
  const report = apiMode ? (ep as LibraryEpisode | undefined)?.report : undefined;
  const [importer, setImporter] = useState('');
  const [options, setOptions] = useState('');
  const [mappingId, setMappingId] = useState('');
  const [converting, setConverting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const availableSkills = skills.filter(s => !s.archived);
  const needsSelection = Boolean(inspection?.rawFields);

  const normalize = async () => {
    if (!imp) return;
    setConverting(true);
    try {
      const parsed: unknown = options.trim() ? JSON.parse(options) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('导入选项必须是 JSON 对象');
      const normalized = await normalizeImport(imp.id, apiMode ? {
        importer_id: importer || undefined,
        options: options.trim() ? parsed as Record<string, unknown> : undefined,
        mapping_id: mappingId || undefined,
      } : undefined);
      if (normalized) navigate({ page: 'data_inspect', importId: imp.id, episodeId: normalized.id });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setConverting(false);
    }
  };

  const exportPackage = async () => {
    if (!ep) return;
    setExporting(true);
    try {
      const result = await job<{asset_id: string}>('/exports', { episode_id: ep.id });
      await download('/assets/' + result.asset_id + '/content', ep.id + '.zip');
      notify('标准轨迹包已导出', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setExporting(false);
    }
  };

  const [selectedJoints, setSelectedJoints] = useState<string[]>([
    'right_shoulder_roll',
    'right_elbow_pitch',
    'right_gripper_width',
  ]);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewSpeed, setPreviewSpeed] = useState(1);
  const [showCloth, setShowCloth] = useState(true);
  const [tplName, setTplName] = useState('');
  const [linkSkillId, setLinkSkillId] = useState(availableSkills[0]?.id || '');

  const samples = ep?.samples ?? [];
  const currentSample = samples[Math.min(frameIdx, Math.max(0, samples.length - 1))];

  useEffect(() => {
    if (!playing || samples.length === 0) return;
    const ms = Math.max(40, Math.round(180 / previewSpeed));
    const t = window.setInterval(() => {
      setFrameIdx((idx) => (idx + 1) % samples.length);
    }, ms);
    return () => window.clearInterval(t);
  }, [playing, previewSpeed, samples.length]);

  const chartData = useMemo(() => {
    return samples.map((s) => ({
      t: Number(s.t.toFixed(2)),
      ...s.values,
    }));
  }, [samples]);

  const toggleJoint = (k: string) => {
    setSelectedJoints((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const handleFieldChange = (idx: number, patch: Partial<SourceFieldInfo>) => {
    if (!imp || sessionRole === 'observer') return;
    const next = imp.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    updateImportFields(imp.id, next);
  };

  const handleApplyTemplate = (tplId: string) => {
    if (!imp || sessionRole === 'observer') return;
    if (apiMode) {
      setMappingId(tplId);
      return;
    }
    const tpl = mappings.find((m) => m.id === tplId);
    if (!tpl) return;
    const next = imp.fields.map((f, idx) => {
      const matched = tpl.rules[idx];
      return matched
        ? { ...f, targetJoint: matched.targetJoint, role: matched.role, unit: matched.unit, conversion: 'exact' as const }
        : f;
    });
    updateImportFields(imp.id, next);
    notify(`已应用映射模板「${tpl.name}」`, 'success');
  };

  const handleExportReport = () => {
    const payload = {
      episodeId: ep?.id,
      importId: imp?.id,
      conversionReport: report ?? imp?.conversionReport,
      tracks: ep?.tracks,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ep?.id || imp?.id || 'trajectory'}_report.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出转换报告 JSON', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            onClick={() => navigate({ page: 'data' })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-white/[0.03] text-xs text-slate-300 hover:bg-white/[0.08]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回列表
          </button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-2xl font-semibold text-white">
                {imp ? imp.fileName : ep?.title}
              </h1>
              {ep && <DomainBadge domain={ep.domain} />}
              {ep?.isSnippet && <span className="text-xs text-amber-300">· 片段数据</span>}
            </div>
            <div className="text-xs font-mono text-slate-500 mt-0.5">
              {imp ? `${imp.id} (${imp.fileIdentity})` : ''} {ep ? `· ${ep.id}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {apiMode && ep && (
            <button disabled={sessionRole === 'observer' || exporting} onClick={exportPackage}
              className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-40">
              {exporting ? '正在导出…' : '导出标准轨迹包'}
            </button>
          )}
          <button
            disabled={apiMode && !ep}
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.09]"
          >
            <Download className="w-3.5 h-3.5" />
            导出报告
          </button>
          {imp && (
            <button
              disabled={sessionRole === 'observer' || converting || imp.status === 'failed' || imp.status === 'parsing' || (needsSelection && !importer)}
              onClick={normalize}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-medium hover:bg-emerald-500/30 disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {converting ? '正在归一化…' : '确认归一化'}
            </button>
          )}
          {ep && (
            <button
              onClick={() =>
                navigate({
                  page: 'workbench',
                  workbenchSource: { episodeId: ep.id, parentRunId: ep.parentRunId ?? undefined },
                })
              }
              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium"
            >
              <Play className="w-3.5 h-3.5" />
              进入回放台
            </button>
          )}
        </div>
      </div>

      {apiMode && !imp && !ep && <p>未找到该导入记录或标准轨迹。</p>}
      {apiMode && imp?.errorReason && <p className="text-rose-300">{imp.errorReason}</p>}
      {needsSelection && inspection && (
        <div className="glass-panel rounded-2xl p-6 space-y-3 text-xs">
          <h2 className="font-display text-sm font-semibold text-white">确认导入器与轨道含义</h2>
          {inspection.candidates.length === 0 ? (
            <p className="text-amber-300">未识别文件格式，请检查文件并在导入页选择对应解析器。</p>
          ) : <>
            <select className="studio-input rounded-lg p-2" value={importer} aria-label="确认导入器"
              onChange={e => { setImporter(e.target.value); setOptions(''); }}>
              <option value="">选择导入器…</option>
              {inspection.candidates.map(id => <option key={id}>{id}</option>)}
            </select>
            {importer === 'generic_npz' && (
              <label className="block">字段映射选项（JSON）。按原始文件确认时间、列名、单位、来源域和角色。
                <textarea className="studio-input mt-2 w-full p-2 font-mono" rows={4}
                  placeholder='{"time_field":"t","time_unit":"s","value_field":"q","names_field":"names","units":"rad","source_domain":"synthetic","role":"observed","track_id":"observed.joints"}'
                  value={options} onChange={e => setOptions(e.target.value)} />
              </label>
            )}
            <pre className="max-h-60 overflow-auto">{JSON.stringify(inspection.rawFields, null, 2)}</pre>
          </>}
        </div>
      )}
      {apiMode && ep && <TrackPreview key={ep.id} episode={ep} />}
      {apiMode && ep && ep.clothDataMode !== 'none' && <ClothPreview key={'mesh-' + ep.id} episodeId={ep.id} />}

      {/* Preview Split */}
      {ep && !apiMode && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <SpotlightFrame chamfer accent="cyan" className="lg:col-span-5">
              <div className="p-5 flex flex-col gap-4 h-full">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-white">运动学与布面预览</h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">本地回放倍速不影响设备运行速度</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCloth}
                      onChange={(e) => setShowCloth(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    布面网格
                  </label>
                </div>

                <RobotCanvasPreview episode={ep} sample={currentSample} showCloth={showCloth} />

                <div className="space-y-3 mt-auto rounded-xl bg-[#050a14]/80 border border-white/[0.08] p-3.5">
                  <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, samples.length - 1)}
                  value={frameIdx}
                  onChange={(e) => setFrameIdx(Number(e.target.value))}
                  className="flex-1 accent-cyan-400"
                />
                <span className="font-mono-num text-xs text-cyan-300 w-16 text-right">
                  {currentSample?.t.toFixed(2) ?? '0.00'} s
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setFrameIdx((i) => Math.max(0, i - 1))}
                    className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-white/[0.06]"
                    title="上一帧"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setPlaying((p) => !p)}
                    className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {playing ? '暂停' : '播放'}
                  </button>
                  <button
                    onClick={() => setFrameIdx((i) => Math.min(samples.length - 1, i + 1))}
                    className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-white/[0.06]"
                    title="下一帧"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">倍速</span>
                  <select
                    value={previewSpeed}
                    onChange={(e) => setPreviewSpeed(Number(e.target.value))}
                    className="studio-input px-2.5 py-1.5 rounded-lg font-mono text-xs"
                  >
                    <option value={0.25}>0.25x</option>
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={4}>4x</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {ep.phases.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      const idx = samples.findIndex((s) => s.t >= p.startSec);
                      if (idx >= 0) setFrameIdx(idx);
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] border border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200 transition-colors"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
            </div>
            </SpotlightFrame>

          <SpotlightFrame accent="blue" className="lg:col-span-7 p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">时间轴与多通道曲线</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  缺失采样保持断开，不会补零绘制
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {JOINT_KEYS.map((k, idx) => {
                  const active = selectedJoints.includes(k);
                  return (
                    <button
                      key={k}
                      onClick={() => toggleJoint(k)}
                      className={`px-2.5 py-1 text-[11px] rounded-md border transition-colors ${
                        active
                          ? 'bg-white/10 text-white border-white/25'
                          : 'bg-transparent text-slate-400 border-white/[0.08] hover:text-slate-200'
                      }`}
                    >
                      <span
                        className="inline-block w-1.5 h-1.5 rounded-full mr-1.5"
                        style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                      />
                      {JOINT_LABELS[k]?.split(' ')[0] || k}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 min-h-[290px]">
              <ResponsiveContainer width="100%" height={290}>
                <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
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
                  <Legend wrapperStyle={{ fontSize: '11px', color: isLight ? '#475569' : '#94A3B8' }} />
                  {currentSample && (
                    <ReferenceLine x={Number(currentSample.t.toFixed(2))} stroke={isLight ? '#0891B2' : '#22D3EE'} strokeDasharray="3 3" />
                  )}
                  {selectedJoints.map((k) => {
                    const colorIdx = JOINT_KEYS.indexOf(k);
                    return (
                      <Line
                        key={k}
                        type="monotone"
                        dataKey={k}
                        name={JOINT_LABELS[k] || k}
                        stroke={LINE_COLORS[colorIdx % LINE_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SpotlightFrame>
        </div>

        {/* Live-Synced Joint Angle Arc Dials */}
        <SpotlightFrame accent="emerald" className="p-4">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="font-display text-xs font-semibold text-white">实时关节与接触读数仪</span>
            <span className="font-mono-num text-[11px] text-cyan-300">
              帧 #{frameIdx + 1} / {samples.length} · t = {currentSample?.t.toFixed(2) ?? '0.00'}s
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <JointAngleDial
              label="右肩俯仰"
              value={currentSample?.values.right_shoulder_pitch ?? null}
              min={-1.6}
              max={1.6}
              unit="rad"
              color="#22D3EE"
            />
            <JointAngleDial
              label="右肩侧摆"
              value={currentSample?.values.right_shoulder_roll ?? null}
              min={-1.2}
              max={1.2}
              unit="rad"
              color="#60A5FA"
            />
            <JointAngleDial
              label="右肘俯仰"
              value={currentSample?.values.right_elbow_pitch ?? null}
              min={-2.0}
              max={0.8}
              unit="rad"
              color="#34D399"
            />
            <JointAngleDial
              label="右爪开度"
              value={currentSample?.values.right_gripper_width ?? null}
              min={0}
              max={0.09}
              unit="m"
              color="#FBBF24"
            />
            <JointAngleDial
              label="接触反力"
              value={currentSample?.values.contact_force_n ?? null}
              min={0}
              max={30}
              unit="N"
              color="#FB7185"
            />
          </div>
        </SpotlightFrame>
        </div>
      )}

      {/* Field Mapping Table */}
      {imp && (!apiMode || imp.fields.length > 0) && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">字段映射核对</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                列序打乱时仍可按名核对，重新解析不会覆盖原始文件
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                onChange={(e) => {
                  if (apiMode || e.target.value) handleApplyTemplate(e.target.value);
                  if (!apiMode) e.target.value = '';
                }}
                aria-label="映射模板"
                defaultValue=""
                className="studio-input px-2.5 py-1.5 text-xs rounded-lg"
              >
                <option value="">套用映射模板…</option>
                {mappings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <input
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="新模板名称"
                className="studio-input px-2.5 py-1.5 text-xs rounded-lg w-32"
              />
              <button
                disabled={Boolean(mappingId) || !tplName.trim() || sessionRole === 'observer'}
                onClick={() => {
                  saveMappingTemplate({
                    name: tplName.trim(),
                    description: `从 ${imp.fileName} 保存`,
                    format: imp.format,
                    fields: imp.fields,
                  });
                  setTplName('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                保存模板
              </button>
              {!apiMode && <button
                disabled={sessionRole === 'observer'}
                onClick={() => notify('已按当前映射重新解析预览（原文件保持只读）', 'info')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/[0.06]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                重解析
              </button>}
            </div>
          </div>

          {mappingId && (
            <details className="text-xs text-slate-300">
              <summary>归一化将使用所选模板，展开核对模板内容</summary>
              <pre className="max-h-64 overflow-auto">{mappings.find(m => m.id === mappingId)?.description}</pre>
            </details>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-white/[0.08]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">列序</th>
                  <th className="px-3 py-2.5 font-medium">源字段</th>
                  <th className="px-3 py-2.5 font-medium">目标标准关节</th>
                  <th className="px-3 py-2.5 font-medium">轨道角色</th>
                  <th className="px-3 py-2.5 font-medium">单位</th>
                  <th className="px-3 py-2.5 font-medium">转换</th>
                  <th className="px-3 py-2.5 font-medium">{apiMode ? '预览缺失' : '缺失'}</th>
                  <th className="px-3 py-2.5 font-medium">样本预览</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {imp.fields.map((f, idx) => (
                  <tr key={JSON.stringify([f.trackId, f.sourceName])}>
                    <td className="px-3 py-2.5 font-mono-num text-slate-500">#{f.index}</td>
                    <td className="px-3 py-2.5 font-mono text-white">{f.trackId && <div className="text-slate-400">{f.trackId}</div>}{f.sourceName}</td>
                    <td className="px-3 py-2.5">
                      {apiMode ? <input
                        aria-label={'目标通道 ' + f.trackId + ' ' + f.sourceName}
                        disabled={Boolean(mappingId) || sessionRole === 'observer'}
                        value={f.targetJoint}
                        onChange={e => handleFieldChange(idx, {targetJoint: e.target.value})}
                        className="studio-input px-2 py-1 rounded-md font-mono text-[11px]"
                      /> : <select
                        disabled={sessionRole === 'observer'}
                        value={f.targetJoint}
                        onChange={(e) => handleFieldChange(idx, { targetJoint: e.target.value, conversion: 'exact' })}
                        className="studio-input px-2 py-1 rounded-md font-mono text-[11px]"
                      >
                        {JOINT_KEYS.map((jk) => (
                          <option key={jk} value={jk}>
                            {jk}
                          </option>
                        ))}
                      </select>}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        disabled={apiMode || sessionRole === 'observer'}
                        value={f.role}
                        onChange={(e) => handleFieldChange(idx, { role: e.target.value as TrackRole })}
                        className="studio-input px-2 py-1 rounded-md text-[11px]"
                      >
                        <option value="reference">计划参考</option>
                        <option value="command">已发指令</option>
                        <option value="observed">实测反馈</option>
                        <option value="event">事件</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">
                      {f.sourceUnit} → {apiMode ? <input
                        disabled={Boolean(mappingId) || sessionRole === 'observer'}
                        aria-label={'目标单位 ' + f.trackId + ' ' + f.sourceName}
                        value={f.unit} className="studio-input rounded-md w-16 p-1"
                        onChange={e => handleFieldChange(idx, {unit: e.target.value, conversion: e.target.value === f.sourceUnit ? 'exact' : 'unit_scale'})}
                      /> : f.unit}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          f.conversion === 'exact'
                            ? 'text-emerald-300'
                            : f.conversion === 'unit_scale'
                            ? 'text-cyan-300'
                            : f.conversion === 'approx'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                        }
                      >
                        {f.conversion === 'exact'
                          ? '精确'
                          : f.conversion === 'unit_scale'
                          ? '单位换算'
                          : f.conversion === 'approx'
                          ? '近似'
                          : '未匹配'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono-num">
                      <span className={f.missingCount > 0 ? 'text-amber-300' : 'text-slate-500'}>
                        {f.samplePreview.length ? f.missingCount : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono-num text-[11px] text-slate-400">
                      [{f.samplePreview.map((v) => (v === null ? 'null' : v)).join(', ')}]
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report & Link */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-2xl p-6 space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-white">转换报告与轨道清单</h3>
          {apiMode && ep?.sourceDetails && (
            <details>
              <summary className="cursor-pointer">机器人、工具与任务语义</summary>
              <pre className="mt-2 max-h-64 overflow-auto">{JSON.stringify(ep.sourceDetails, null, 2)}</pre>
            </details>
          )}
          {report ? (
            <details>
              <summary className="cursor-pointer">已生成转换报告，展开查看每条轨道的映射及采样结果</summary>
              <pre className="max-h-64 overflow-auto">{JSON.stringify(report, null, 2)}</pre>
            </details>
          ) : apiMode && ep ? <p>此轨迹没有导入转换报告。</p> : imp?.conversionReport ? (
            <div className="grid grid-cols-2 gap-2.5 text-slate-300">
              <div>
                通道数：{imp.conversionReport.channelsBefore} →{' '}
                <span className="font-mono-num text-white font-medium">{imp.conversionReport.channelsAfter}</span>
              </div>
              <div>
                时长：{imp.conversionReport.durationBeforeSec}s →{' '}
                <span className="font-mono-num text-white font-medium">{imp.conversionReport.durationAfterSec}s</span>
              </div>
              <div className="col-span-2 text-slate-400">夹爪语义：{imp.conversionReport.gripperSemantic}</div>
              <div className="col-span-2 text-slate-400">时间修正：{imp.conversionReport.timeCorrectionNote}</div>
            </div>
          ) : (
            <div className="text-slate-500">核对上方映射后点击「确认归一化」生成转换报告。</div>
          )}
          {ep && (
            <div className="pt-2 divide-y divide-white/[0.06]">
              {ep.tracks.map((tr) => (
                <div key={tr.id} className="flex items-center justify-between py-2">
                  <span className="font-mono text-slate-200">{tr.id}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 font-mono text-[11px]">{tr.frame}</span>
                    <RoleBadge role={tr.role} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-white">关联至技能</h3>
          <p className="text-slate-400">关联后草稿修订可引用该标准轨迹，不会覆盖已发布版本。</p>
          {apiMode && !availableSkills.length && <button className="text-cyan-300" onClick={() => navigate({ page: 'skills' })}>前往技能库</button>}
          <div className="flex items-center gap-2.5">
            <select
              value={linkSkillId}
              onChange={(e) => setLinkSkillId(e.target.value)}
              className="studio-input flex-1 px-3 py-2 rounded-lg"
            >
              {!availableSkills.length && <option value="">请先到技能库创建草稿</option>}
              {availableSkills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              disabled={!ep || !linkSkillId || sessionRole === 'observer'}
              onClick={() => ep && linkEpisodeToSkill(ep.id, linkSkillId, imp?.id)}
              className="btn-primary-glow px-4 py-2 rounded-lg font-medium disabled:opacity-40 whitespace-nowrap"
            >
              关联技能
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
