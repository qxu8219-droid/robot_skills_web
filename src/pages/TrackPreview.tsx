import { useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SampleTrack } from '../api/libraryAdapters';
import { get } from '../api/client';
import type { EpisodeTrack } from '../types/domain';
import { RoleBadge } from '../components/Badges';

const COLORS = ['#0071E3', '#5E5CE6', '#34C759', '#FF9500', '#FF3B30'];

// Each track has an independent clock. Use its own sample index and validity mask.
export function TrackPreview({ episode }: {
  episode: { id: string; tracks: Pick<EpisodeTrack, 'id' | 'role'>[] };
}) {
  const [trackId, setTrackId] = useState(episode.tracks[0]?.id);
  const [data, setData] = useState<SampleTrack>();
  const [error, setError] = useState('');
  const [frame, setFrame] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const track = episode.tracks.find(t => t.id === trackId);

  useEffect(() => {
    if (!trackId) return;
    const controller = new AbortController();
    const query = new URLSearchParams({track_ids: trackId, max_points: '500'});
    setError('');
    setData(undefined);
    setFrame(0);
    get<{tracks: SampleTrack[]}>(`/episodes/${encodeURIComponent(episode.id)}/samples?${query}`, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const next = result.tracks.find(t => t.track_id === trackId);
        if (!next?.t_ns.length) throw new Error('所选轨道无可用采样点');
        setData(next);
        setSelected(next.names.slice(0, 3).map((_, i) => i));
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [episode.id, trackId]);

  const rows = data?.t_ns.map((ns, i) => ({
    t: Number(ns) / 1e9,
    values: data.values[i].map((v, j) => data.valid[i][j] && v != null ? Number(v) : null),
  })) ?? [];
  return (
    <section className="glass-panel rounded-2xl p-6 space-y-4">
      <div className="flex gap-3 items-center flex-wrap">
        <h2 className="font-display text-sm font-semibold text-white">时间轴与多通道曲线</h2>
        <select aria-label="预览轨道" className="studio-input rounded-lg p-2 text-xs max-w-full" value={trackId}
          onChange={e => setTrackId(e.target.value)}>
          {episode.tracks.map(t => <option key={t.id} value={t.id}>{t.id}</option>)}
        </select>
        {track && <RoleBadge role={track.role} />}
      </div>
      {error && <p className="text-rose-300">{error}</p>}
      {!error && !data && <p>{trackId ? '正在读取轨迹…' : '无可预览的通道'}</p>}
      {data && trackId === data.track_id && <>
        <p className="text-xs text-slate-400">
          显示 {rows.length} / {data.total_count} 个采样点 · 缺失值保留为空 · 点击通道切换曲线
        </p>
        <div className="flex flex-wrap gap-2 max-h-40 overflow-auto">
          {data.names.map((name, i) => (
            <button key={name} aria-pressed={selected.includes(i)}
              onClick={() => setSelected(prev => prev.includes(i) ? prev.filter(j => j !== i) : [...prev, i])}
              className="rounded-md border border-white/10 px-2 py-1 font-mono text-xs text-slate-400 aria-pressed:bg-white/10 aria-pressed:text-white">
              {name} · {rows[frame]?.values[i] ?? '—'} {data.units[i]}
            </button>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={rows}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" />
            <XAxis type="number" dataKey="t" unit="s" domain={['dataMin', 'dataMax']} />
            <YAxis />
            <Tooltip />
            <Legend />
            {rows[frame] && <ReferenceLine x={rows[frame].t} stroke="#22D3EE" />}
            {selected.map(i => <Line key={i} name={data.names[i] + ' (' + data.units[i] + ')'}
              dataKey={`values[${i}]`} stroke={COLORS[i % COLORS.length]} type="linear" connectNulls={false}
              isAnimationActive={false} dot={rows.length < 20} />)}
          </LineChart>
        </ResponsiveContainer>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <input aria-label="采样点" className="flex-1" type="range" min="0" max={rows.length-1}
            value={frame} onChange={e => setFrame(Number(e.target.value))} />
          <span className="font-mono">#{frame + 1} · {data.t_ns[frame]} ns</span>
        </div>
      </>}
    </section>
  );
}
