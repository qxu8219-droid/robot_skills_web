import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileUp,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { DomainBadge, RoleBadge } from '../components/Badges';
import { SpotlightFrame } from '../components/CreativeWidgets';
import { get } from '../api/client';
import { useApp } from '../store/AppContext';
import { ImportRecord, SourceDomain } from '../types/domain';

const FORMAT_REGISTRY: { id: ImportRecord['format']; label: string; desc: string }[] = [
  { id: 'paper_npz', label: '论文 NPZ', desc: '无元数据头的数组支持人工消歧' },
  { id: 'xt_json', label: 'XT 运行 JSON', desc: '兼容旧版无工具标定片段' },
  { id: 'r1traj', label: 'r1traj 标准包', desc: '含关节名与单位声明' },
  { id: 'mcap_r1pro', label: 'R1 Pro MCAP', desc: '指定话题配置与配套清单' },
  { id: 'isaac_bundle', label: 'Isaac 导出包', desc: '分离控制指令与观测轨道' },
];

export const DataImportsPage: React.FC = () => {
  const {
    apiMode,
    imports,
    episodes,
    skills,
    navigate,
    createImport,
    resolveImportInterpretation,
    retryFailedImport,
    sessionRole,
  } = useApp();

  const [tab, setTab] = useState<'imports' | 'episodes'>('imports');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceDomain>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedFormat, setSelectedFormat] = useState<ImportRecord['format']>('paper_npz');
  const [manifestName, setManifestName] = useState('');

  const [sidecar, setSidecar] = useState<File>();
  const [uploading, setUploading] = useState(false);
  const [catalog, setCatalog] = useState<typeof FORMAT_REGISTRY>([]);
  const [catalogError, setCatalogError] = useState('');
  const [importerId, setImporterId] = useState('');
  useEffect(() => {
    if (!apiMode) return;
    const controller = new AbortController();
    get<{items: {importer_id: string; name: string; version: string; extensions: string[]}[]}>('/importers', controller.signal)
      .then(({ items }) => setCatalog(items.map(row => ({
        id: row.importer_id, label: row.name, desc: row.extensions.join(' / ') + ' · v' + row.version,
      }))))
      .catch(error => { if (!controller.signal.aborted) setCatalogError(error.message); });
    return () => controller.abort();
  }, [apiMode]);
  const formats = apiMode ? catalog : FORMAT_REGISTRY;

  const filteredImports = useMemo(() => {
    return imports.filter((imp) => {
      if (sourceFilter !== 'all' && imp.source !== sourceFilter) return false;
      if (statusFilter !== 'all' && imp.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          imp.fileName.toLowerCase().includes(q) ||
          imp.fileIdentity.toLowerCase().includes(q) ||
          imp.parser.toLowerCase().includes(q) ||
          imp.purpose.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [imports, query, sourceFilter, statusFilter]);

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    try {
      const row = await createImport({
        file, sidecar, importerId: importerId || undefined,
        fileName: file.name, manifestName: manifestName || undefined,
        format: apiMode ? importerId : selectedFormat,
        fileSizeBytes: file.size, simulateAmbiguous: !apiMode && selectedFormat === 'paper_npz',
      });
      setTab('imports');
      setQuery('');
      setSourceFilter('all');
      setStatusFilter('all');
      if (row) setSidecar(undefined);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            轨迹数据与导入
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            管理本地上传日志、真机录制与仿真导出包，识别重复文件并确认多义轨迹来源。
          </p>
        </div>

        <div className="apple-segmented inline-flex items-center text-[12px] font-medium shrink-0">
          <button
            onClick={() => setTab('imports')}
            className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
              tab === 'imports'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            导入任务 ({imports.length})
          </button>
          <button
            onClick={() => setTab('episodes')}
            className={`px-4 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
              tab === 'episodes'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            标准轨迹 ({episodes.length})
          </button>
        </div>
      </div>

      {/* Upload Dropzone & Format Specs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SpotlightFrame className="lg:col-span-2">
          <div className="relative p-6 space-y-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <FileUp className="w-4 h-4 text-cyan-400" />
              上传主文件与配套清单
            </h2>
            <div className="flex items-center gap-2">
              <select
                aria-label="导入器"
                value={apiMode ? importerId : selectedFormat}
                onChange={(e) => apiMode ? setImporterId(e.target.value) : setSelectedFormat(e.target.value)}
                className="studio-input px-2.5 py-1.5 text-xs rounded-lg"
              >
                {apiMode && <option value="">自动识别格式</option>}
                {formats.filter(f => f.id !== 'generic_npz').map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              {!apiMode && <input
                value={manifestName}
                onChange={(e) => setManifestName(e.target.value)}
                placeholder="配套清单名（可选）"
                className="studio-input px-2.5 py-1.5 text-xs rounded-lg w-40"
              />}
            </div>
          </div>

          <label className="group flex flex-col items-center justify-center border border-dashed border-cyan-400/30 rounded-xl py-8 px-4 bg-cyan-500/[0.03] hover:bg-cyan-500/[0.06] hover:border-cyan-400/60 cursor-pointer transition-all">
            <Upload className="w-7 h-7 text-cyan-400/80 mb-2.5 group-hover:scale-105 transition-transform" />
            <div className="text-sm font-medium text-slate-100">
              {uploading ? '正在上传与解析…' : '选择本地轨迹文件 (.npz / .json / .r1traj / .mcap / .zip)'}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {apiMode ? '选择主文件后立即上传到本地后端。仅使用获准的合成数据。' : '当前在本地合成环境内解析，不会外传真实实验文件'}
            </div>
            <input
              type="file"
              aria-label="上传主文件"
              disabled={uploading || sessionRole === 'observer'}
              onChange={handleFileInput}
              className="hidden"
            />
          </label>

          {apiMode ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <label className="cursor-pointer text-cyan-300">
                先选择配套清单（可选）
                <input type="file" className="hidden" disabled={uploading || sessionRole === 'observer'}
                  onChange={e => { setSidecar(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {sidecar && <button onClick={() => setSidecar(undefined)}>{sidecar.name} ×</button>}
              <p>自定义 NPZ 请选择自动识别，再到检查页指定字段和角色。</p>
            </div>
          ) : <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-500">快捷演示样本：</span>
            <button
              disabled={sessionRole === 'observer'}
              onClick={() =>
                createImport({
                  fileName: `pick_cloth_col_shuffled_${Math.floor(Math.random() * 90 + 10)}.npz`,
                  format: 'paper_npz',
                  fileSizeBytes: 184200,
                  simulateAmbiguous: true,
                })
              }
              className="px-3 py-1.5 rounded-lg border border-indigo-400/30 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-40"
            >
              同形待消歧 NPZ
            </button>
            <button
              disabled={sessionRole === 'observer'}
              onClick={() =>
                createImport({
                  fileName: 'pick_cloth_demo_a.npz',
                  format: 'paper_npz',
                  fileSizeBytes: 184200,
                  simulateDuplicate: true,
                })
              }
              className="px-3 py-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
            >
              重复文件检查
            </button>
            <button
              disabled={sessionRole === 'observer'}
              onClick={() =>
                createImport({
                  fileName: 'broken_missing_manifest.mcap',
                  format: 'mcap_r1pro',
                  fileSizeBytes: 64200,
                  simulateFail: true,
                })
              }
              className="px-3 py-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
            >
              失败重试样例
            </button>
          </div>}
          </div>
        </SpotlightFrame>

        <SpotlightFrame accent="blue" className="p-6 space-y-3">
          <h2 className="font-display text-sm font-semibold text-white">支持格式清单</h2>
          <div className="divide-y divide-white/[0.06]">
            {catalogError && <p className="text-xs text-rose-300">无法加载导入器 · {catalogError}</p>}
            {formats.map((f) => (
              <div key={f.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200">{f.label}</span>
                  <span className="font-mono text-[11px] text-cyan-300/80">{f.id}</span>
                </div>
                <div className="text-slate-400 mt-0.5">{f.desc}</div>
              </div>
            ))}
          </div>
        </SpotlightFrame>
      </div>

      {tab === 'imports' ? (
        <div className="space-y-4">
          <div className="glass-panel rounded-xl p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选文件名、哈希身份或解析器…"
                className="studio-input w-full pl-9 pr-3 py-2 text-sm rounded-lg"
              />
            </div>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | SourceDomain)}
              className="studio-input px-3 py-2 text-xs rounded-lg"
            >
              <option value="all">全部来源</option>
              <option value="paper">论文参考</option>
              <option value="real">真机采集</option>
              <option value="sim">仿真生成</option>
              <option value="synthetic">合成</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="studio-input px-3 py-2 text-xs rounded-lg"
            >
              <option value="all">全部状态</option>
              <option value="needs_disambiguation">待消歧</option>
              <option value="ready_to_map">待映射</option>
              <option value="normalized">已归一化</option>
              <option value="failed">解析失败</option>
            </select>
          </div>

          <div className="space-y-4">
            {!filteredImports.length && <p className="text-sm text-slate-400">暂无匹配的导入任务</p>}
            {filteredImports.map((imp) => (
              <div
                key={imp.id}
                className={`glass-panel rounded-2xl p-5 space-y-4 ${
                  imp.status === 'needs_disambiguation'
                    ? 'border-amber-400/35'
                    : imp.status === 'failed'
                    ? 'border-rose-400/35'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-white">{imp.fileName}</span>
                      <span className="text-slate-600">·</span>
                      <DomainBadge domain={imp.source} />
                      <span className="text-slate-600">·</span>
                      <span className="font-mono text-xs text-slate-400">
                        {imp.parser} {imp.parserVersion && 'v' + imp.parserVersion}
                      </span>
                      {imp.status === 'needs_disambiguation' && (
                        <span className="text-xs text-amber-300 font-medium">▲ 待确认来源语义</span>
                      )}
                      {imp.status === 'normalized' && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-300 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          已归一化
                        </span>
                      )}
                      {imp.status === 'failed' && (
                        <span className="text-xs text-rose-300 font-medium">✖ 解析失败</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono-num">
                      <span>{imp.id}</span>
                      <span>{imp.fileIdentity}</span>
                      {(!apiMode || imp.fields.length > 0) && <>
                        <span>{imp.durationSec} s</span>
                        <span>{imp.rawColumnCount} 列</span>
                      </>}
                      {imp.manifestName && <span>清单 {imp.manifestName}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {imp.status === 'failed' && (
                      <button
                        onClick={() => retryFailedImport(imp.id)}
                        disabled={sessionRole === 'observer'}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-400/40 bg-rose-500/10 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {apiMode ? '重新解析原文件' : '修正后重试'}
                      </button>
                    )}
                    <button
                      onClick={() =>
                        navigate({
                          page: 'data_inspect',
                          importId: imp.id,
                          episodeId: imp.normalizedEpisodeId ?? undefined,
                        })
                      }
                      className="btn-primary-glow inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium"
                    >
                      {imp.status === 'normalized' ? '打开检查与预览' : '进入检查与映射'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Slim progress line */}
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        imp.status === 'failed'
                          ? 'bg-rose-400'
                          : imp.status === 'needs_disambiguation'
                          ? 'bg-amber-400'
                          : imp.status === 'normalized'
                          ? 'bg-emerald-400'
                          : 'bg-cyan-400'
                      }`}
                      style={{ width: `${imp.progress}%` }}
                    />
                  </div>
                  <span className="font-mono-num w-10 text-right">{imp.progress}%</span>
                </div>

                {imp.errorReason && (
                  <div className="flex items-center gap-2 text-xs text-rose-200 bg-rose-500/10 border border-rose-400/25 rounded-lg px-3.5 py-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                    {imp.errorReason}
                  </div>
                )}

                {imp.duplicateOfImportId && (
                  <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3.5 py-2.5">
                    <Copy className="w-4 h-4 shrink-0 text-amber-400" />
                    {imp.duplicateItems[0]}（原记录 {imp.duplicateOfImportId}，可直接复用）。
                  </div>
                )}

                {imp.candidateInterpretations.length > 1 && (
                  <div className="bg-amber-500/[0.06] border border-amber-400/25 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-medium text-amber-200">
                      检测到多种合理轨道含义，请确认本次数据来源：
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {imp.candidateInterpretations.map((opt) => {
                        const selected =
                          imp.selectedInterpretation?.role === opt.role &&
                          imp.selectedInterpretation?.domain === opt.domain;
                        return (
                          <button
                            key={`${opt.role}-${opt.domain}`}
                            disabled={sessionRole === 'observer'}
                            onClick={() => resolveImportInterpretation(imp.id, opt.role, opt.domain)}
                            className={`text-left p-3 rounded-lg border text-xs transition-colors ${
                              selected
                                ? 'bg-cyan-500/15 border-cyan-400/60 text-white'
                                : 'bg-white/[0.03] border-white/10 hover:border-amber-300/50 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-white">{opt.label}</span>
                              <RoleBadge role={opt.role} />
                            </div>
                            <div className="text-slate-400 mt-1">{opt.detail}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex flex-wrap gap-3">
                    {imp.missingItems.length > 0 && (
                      <span className="text-amber-300/90">缺失：{imp.missingItems.join('、')}</span>
                    )}
                    {imp.duplicateItems.length > 0 && !imp.duplicateOfImportId && (
                      <span className="text-amber-300/90">重复项：{imp.duplicateItems.join('、')}</span>
                    )}
                  </div>
                  {imp.linkedSkillIds.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span>关联技能</span>
                      {imp.linkedSkillIds.map((sid) => {
                        const s = skills.find((x) => x.id === sid);
                        return (
                          <button
                            key={sid}
                            onClick={() => navigate({ page: 'skill_detail', skillId: sid })}
                            className="text-cyan-300 hover:underline"
                          >
                            {s?.name || sid}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-white/[0.08] bg-white/[0.02]">
                <tr>
                  <th className="px-5 py-3 font-medium">标准轨迹</th>
                  <th className="px-5 py-3 font-medium">来源</th>
                  <th className="px-5 py-3 font-medium">轨道角色</th>
                  <th className="px-5 py-3 font-medium">时长</th>
                  <th className="px-5 py-3 font-medium">模型与布面</th>
                  <th className="px-5 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {episodes.length === 0 && <tr><td colSpan={6} className="p-5 text-slate-400">暂无标准轨迹，完成导入和归一化后可在这里预览。</td></tr>}
                {episodes.map((ep) => (
                  <tr key={ep.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-white">{ep.title}</div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">{ep.id}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <DomainBadge domain={ep.domain} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {ep.tracks.map((tr) => (
                          <RoleBadge key={tr.id} role={tr.role} />
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono-num text-slate-200">
                      {ep.durationSec} s
                      {ep.isSnippet && <span className="ml-2 text-amber-300">片段</span>}
                    </td>
                    <td className="px-5 py-3.5 text-slate-300">
                      {apiMode ? ep.robotCandidate || '模型未标明' : ep.hasModelAsset ? '有模型' : '无模型'} ·{' '}
                      {ep.clothDataMode === 'computed_this_run'
                        ? '本轮布面'
                        : ep.clothDataMode === 'cached_history'
                        ? '历史布面'
                        : '无布面'}
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => navigate({ page: 'data_inspect', episodeId: ep.id })}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                      >
                        检查预览
                      </button>
                      <button
                        onClick={() =>
                          navigate({
                            page: 'workbench',
                            workbenchSource: { episodeId: ep.id, parentRunId: ep.parentRunId ?? undefined },
                          })
                        }
                        className="btn-primary-glow px-3 py-1.5 rounded-lg font-medium"
                      >
                        去回放
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
