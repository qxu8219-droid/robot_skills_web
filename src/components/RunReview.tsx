import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { ClothPreview } from './ClothPreview';
import { TrackPreview } from '../pages/TrackPreview';
import { get } from '../api/client';
import { activeRun, Comparison, exportRun, Lineage, ReviewOptions } from '../api/review';
import { useApp } from '../store/AppContext';
import type { RunRecord } from '../types/domain';

function useReview<T>(path: string | null, revision: number) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([path, revision, attempt]);
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    get<T>(path, controller.signal)
      .then(data => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch(err => { if (!controller.signal.aborted) setState({ key, error: String(err) }); });
    return () => controller.abort();
  }, [path, key]);
  const current = state?.key === key ? state : undefined;
  const placeholder = current?.error ? (
    <div role="alert" className="text-amber-300 break-words">
      {current.error}
      <button className="ml-3 text-cyan-300 underline" onClick={() => setAttempt(n => n + 1)}>重试</button>
    </div>
  ) : <p role="status" className="text-slate-400">正在读取复盘数据…</p>;
  return { data: current?.data, placeholder };
}

export function RunLineage({ run }: { run: RunRecord }) {
  const { navigate } = useApp();
  const { data, placeholder } = useReview<Lineage>(
    '/runs/' + encodeURIComponent(run.id) + '/lineage', run.outputs.length
  );
  const node = data?.nodes.find(n => n.run_id === run.id);
  const openRun = (id: string) => (
    <button className="font-mono text-cyan-300 hover:underline break-all text-left"
      onClick={() => navigate({ page: 'run_detail', runId: id })}>{id}</button>
  );
  return (
    <div className="glass-panel rounded-2xl p-6 space-y-3 text-xs break-all">
      <h2 className="font-display text-sm font-semibold text-white">运行来源与去向</h2>
      {!data ? placeholder : <>
        {run.planId && <div>计划 · {run.planId}</div>}
        {node?.revision_id && <div>修订 · {node.revision_id}</div>}
        {node?.input_episode_id && (
          <button className="text-cyan-300 hover:underline text-left"
            onClick={() => navigate({ page: 'data_inspect', episodeId: node.input_episode_id! })}>
            输入轨迹 · {node.input_episode_id}
          </button>
        )}
        {data.edges.map(e => (
          <div key={[e.upstream, e.downstream, e.relationship].join('/')} className="space-y-1">
            <div className="text-slate-400">
              {e.relationship === 'input' ? '上游输入' : e.relationship === 'recompute' ? '重算来源' : e.relationship}
              · {e.verified ? '引用已核对' : '引用待核对'}
            </div>
            {openRun(e.upstream)} → {e.downstream === run.id ? '本轮' : openRun(e.downstream)}
          </div>
        ))}
        {data.children.map(id => <div key={id}>下游 · {openRun(id)}</div>)}
        {!data.edges.length && !data.children.length && <div className="text-slate-400">暂无关联运行</div>}
        {data.issues.map((issue, i) => (
          <div key={i} className="text-amber-300">
            {issue.run_id === run.id ? '本轮' : issue.run_id} · {issue.reason === 'no_output' ? '暂无输出' : issue.reason}
          </div>
        ))}
        {data.truncated && <div className="text-amber-300">来源较多，仅展示部分关联。</div>}
      </>}
    </div>
  );
}

export function RunExport({ run, other, options, archive = false, bridge = false }: {
  run: RunRecord; other?: RunRecord; options?: ReviewOptions; archive?: boolean; bridge?: boolean;
}) {
  const { sessionRole, notify } = useApp();
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      await exportRun(run, bridge ? 'b11' : archive ? 'complete' : 'report', other?.id, options);
      notify('已请求浏览器保存文件', 'success');
    } catch (err) {
      notify('导出失败 · ' + String(err), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button onClick={start} disabled={busy || sessionRole !== 'operator' || activeRun(run) || (other && activeRun(other))}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.09] disabled:opacity-40">
      <Download className="w-3.5 h-3.5" />
      {busy ? '正在导出…' : bridge ? '导出控制目标 B11' : archive ? '导出轨迹 ZIP' : other ? '导出对比报告' : options ? '导出当前对齐报告' : '导出复盘报告'}
    </button>
  );
}

const numberText = (n: number | null) => n == null ? '—' : Number(n.toPrecision(6)).toString();
const seconds = (ns: string | null) => ns === null ? '—' : Number(ns) / 1e9 + ' s';

function ReviewMetrics({ report }: { report: Comparison }) {
  const reasons: Record<string, string> = {
    no_archive: '没有归档数据', no_comparable_tracks: '没有可比较的共同轨道',
    planned_markers_only: '仅有计划标记，缺少实际发生时刻', missing_anchor: '缺少对齐锚点',
  };
  return <>
    {!report.comparisons.length && <p className="text-slate-400">没有可用的数值轨道对比。</p>}
    {report.notes.map(note => <p className="text-slate-400" key={note}>{note}</p>)}
    {report.unavailable.map((item, i) => (
      <div key={i} className="text-amber-300 break-all">
        {[item.left_track, item.right_track].filter(Boolean).join(' ↔ ')} 不可比 · {reasons[item.reason] || item.reason}
      </div>
    ))}
    {report.comparisons.map((pair, i) => (
      <section className="glass-panel rounded-2xl p-5 space-y-2" key={i}>
        <h3 className="font-mono text-sm text-white break-all">{pair.left_track} ↔ {pair.right_track}</h3>
        <p className="text-slate-400">对齐依据 · {pair.basis}{pair.estimated && '（估算）'}</p>
        <div className="overflow-x-auto">
          <table className="text-left w-full whitespace-nowrap">
            <thead className="text-slate-400"><tr>
              {['通道', '有效样本', '覆盖率', '首末有效时刻', '均方根偏差', '最大绝对偏差'].map(s =>
                <th className="py-2 pr-4 font-medium" key={s}>{s}</th>)}
            </tr></thead>
            <tbody className="font-mono-num divide-y divide-white/[0.06]">
              {pair.channels.map(c => <tr key={c.name}>
                <td className="pr-4 py-2">{c.name} {c.unit && '(' + c.unit + ')'}</td>
                <td className="pr-4">{c.valid_count} / {c.count}</td>
                <td className="pr-4">{c.count ? (100 * c.coverage).toFixed(2) + '%' : '—'}</td>
                <td className="pr-4">{seconds(c.start_ns)} – {seconds(c.end_ns)}</td>
                <td className="pr-4 text-cyan-300">{numberText(c.rmse)}</td>
                <td>{numberText(c.max)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </section>
    ))}
    {report.events.map((event, i) => (
      <div key={i} className="text-slate-300">
        {event.name || '事件'} · 匹配 {event.valid_count ?? '—'} / {event.count ?? '—'} · 首次差值 {seconds(event.first_delta_ns ?? null)}
      </div>
    ))}
  </>;
}

export function RunComparison({ run }: { run: RunRecord }) {
  const { runs, route } = useApp();
  const [otherId, setOtherId] = useState(route.compareRunId ?? '');
  const [alignment, setAlignment] = useState<ReviewOptions['alignment']>('auto');
  const [anchor, setAnchor] = useState('');
  const other = runs.find(r => r.id === otherId);
  const [settledAnchor, setSettledAnchor] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledAnchor(anchor.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [anchor]);
  const needsAnchor = alignment === 'phase' || alignment === 'event';
  const options: ReviewOptions = { alignment, ...(needsAnchor && { anchor: anchor.trim() }) };
  const query = new URLSearchParams({ ...options, ...(otherId && { other_run_id: otherId }) });
  const hint = activeRun(run) || (other && activeRun(other)) ? '运行结束后可复盘。'
    : otherId && !other ? '所选对照运行不可用，请重新选择。'
    : needsAnchor && !anchor.trim() ? '请填写对齐锚点。'
    : needsAnchor && settledAnchor !== anchor.trim() ? '等待输入完成…' : '';
  const { data, placeholder } = useReview<Comparison>(
    hint ? null : '/runs/' + encodeURIComponent(run.id) + '/comparison?' + query,
    run.lastSeq + (other?.lastSeq ?? 0)
  );
  return (
    <div className="space-y-4 text-xs">
      <div className="glass-panel rounded-xl p-4 flex flex-wrap items-center gap-3">
        <span className="text-slate-400">对比轮次</span>
        <select value={otherId} aria-label="对比轮次" onChange={e => setOtherId(e.target.value)}
          className="studio-input max-w-full px-3 py-1.5 rounded-lg font-mono">
          <option value="">单轮复盘</option>
          {runs.filter(r => r.id !== run.id).map(r =>
            <option key={r.id} value={r.id}>{r.id} ({r.targetAlias})</option>)}
        </select>
        <select value={alignment} aria-label="对齐方式" onChange={e => setAlignment(e.target.value as ReviewOptions['alignment'])}
          className="studio-input px-3 py-1.5 rounded-lg">
          <option value="auto">自动对齐</option>
          <option value="relative">相对时间</option>
          <option value="phase">阶段对齐</option>
          <option value="event">事件对齐</option>
        </select>
        {needsAnchor && <input value={anchor} aria-label="对齐锚点" maxLength={512}
          onChange={e => setAnchor(e.target.value)} placeholder={alignment === 'phase' ? '例如 close' : '例如 event.phase:close'}
          className="studio-input px-3 py-1.5 rounded-lg" />}
        {data && (other || alignment !== 'auto') && <RunExport run={run} other={other} options={options} />}
      </div>
      {hint || (data ? <ReviewMetrics report={data} /> : placeholder)}
    </div>
  );
}

export function RunSamples({ run }: { run: RunRecord }) {
  const {episodes} = useApp();
  const [selectedId, setSelectedId] = useState('');
  const outputs = run.outputs.filter(o => o.role !== 'event');
  const episodeIds = [...new Set(outputs.map(o => o.episodeId))];
  const id = episodeIds.includes(selectedId) ? selectedId : episodeIds[0];
  if (!id) return null;
  const tracks = outputs.filter(o => o.episodeId === id)
    .map(o => ({ id: o.trackId, role: o.role }))
    .sort((a, b) => Number(b.role === 'observed') - Number(a.role === 'observed'));
  return <>
    {episodeIds.length > 1 &&
      <select className="studio-input max-w-full rounded-lg px-3 py-1.5" aria-label="输出轨迹"
        value={id} onChange={e => setSelectedId(e.target.value)}>
        {episodeIds.map(value => <option key={value}>{value}</option>)}
      </select>}
    {episodes.some(e => e.id === id && e.clothDataMode !== 'none') && <ClothPreview key={'mesh-' + id} episodeId={id} />}
    <TrackPreview key={id} episode={{ id, tracks }} />
  </>;
}
