import { useEffect, useRef, useState } from 'react';
import { base, get, headers } from '../api/client';

type Chunk = { count: number; start_ns: string; end_ns: string };
type Cloth = {
  count: number; vertex_count: number; chunks: Chunk[];
  metadata: { frame?: string; unit?: string; origin?: string; component?: string };
};
type Episode = {
  source: string;
  metadata: { mesh_index?: { cloth?: Cloth }; synthetic?: boolean };
  lineage: { origin?: string; run_id?: string; parents?: { contact?: { origin?: string; reused_from?: string } } };
};
type Mesh = {
  chunk: Chunk; times: BigInt64Array; vertices: Float32Array | Float64Array; faces: Uint32Array;
  low: number[]; high: number[];
};

async function readMesh(path: string, cloth: Cloth, chunk: Chunk, signal: AbortSignal): Promise<Mesh> {
  // The index names the last sample. The HTTP window excludes its end.
  const query = new URLSearchParams({ start_ns: chunk.start_ns, end_ns: String(BigInt(chunk.end_ns) + 1n) });
  const response = await fetch(base + path + '/meshes/cloth?' + query, {
    headers: headers(), signal, redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw new Error('布面读取失败，HTTP ' + response.status);
  const [{ unzipSync }, { load }, buffer] = await Promise.all([
    import('fflate'), import('npyjs'), response.arrayBuffer(),
  ]);
  const files = unzipSync(new Uint8Array(buffer), {
    filter: file => ['vertices.npy', 'faces.npy', 't_ns.npy'].includes(file.name) && file.originalSize <= 128 * 1024 * 1024,
  });
  const [v, f, t] = await Promise.all(['vertices', 'faces', 't_ns'].map(key => load(files[key + '.npy'])));
  const vertices = v.data;
  const times = t.data;
  if (v.fortranOrder || f.fortranOrder || t.fortranOrder ||
      !(vertices instanceof Float64Array || vertices instanceof Float32Array) ||
      v.shape.join() !== [chunk.count, cloth.vertex_count, 3].join() ||
      vertices.length !== chunk.count * cloth.vertex_count * 3 ||
      f.shape.length !== 2 || f.shape[1] !== 3 || !/^[iu]/.test(f.dtype) ||
      !(times instanceof BigInt64Array) || times.length !== chunk.count ||
      times[0] !== BigInt(chunk.start_ns) || times[times.length - 1] !== BigInt(chunk.end_ns)) {
    throw new Error('布面帧数、时间或网格格式与索引不符');
  }
  const indices = f.data as Int32Array | BigInt64Array;
  if (!indices.length || indices.length !== f.shape[0] * 3) throw new Error('三角面数量不符');
  const faces = new Uint32Array(indices.length);
  for (let i = 0; i < faces.length; i++) {
    const n = Number(indices[i]);
    if (n < 0 || n >= cloth.vertex_count) throw new Error('三角面索引越界');
    faces[i] = n;
  }
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i++) {
    const value = vertices[i];
    if (!Number.isFinite(value)) throw new Error('无效的布面坐标');
    low[i % 3] = Math.min(value, low[i % 3]);
    high[i % 3] = Math.max(value, high[i % 3]);
  }
  return { chunk, vertices, times, faces, low, high };
}

// Orthographic projection with a depth buffer for folds. Use one world scale for all frames in the window.
function draw(canvas: HTMLCanvasElement, mesh: Mesh, frame: number, yaw: number, pitch: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const {width, height} = canvas;
  const {low, high, vertices, faces, times} = mesh;
  const stride = vertices.length / times.length;
  const points = vertices.subarray(stride * frame, stride * (frame + 1));
  const size = high.map((x, i) => x - low[i]);
  const center = low.map((x, i) => x + size[i] / 2);
  const sin = Math.sin(yaw), cos = Math.cos(yaw), up = Math.sin(pitch), front = Math.cos(pitch);
  const spanX = Math.abs(cos) * size[0] + Math.abs(sin) * size[1];
  const spanY = (Math.abs(sin) * size[0] + Math.abs(cos) * size[1]) * up + front * size[2];
  const scale = 0.88 * Math.min(width / Math.max(spanX, 1e-9), height / Math.max(spanY, 1e-9));
  const projected = new Float64Array(stride);
  for (let i = 0; i < stride; i += 3) {
    const x = points[i] - center[0], y = points[i + 1] - center[1], z = points[i + 2] - center[2];
    const forward = x * sin + y * cos;
    projected[i] = width / 2 + scale * (x * cos - y * sin);
    projected[i + 1] = height / 2 - scale * (forward * up + z * front);
    projected[i + 2] = scale * (z * up - forward * front);
  }
  const pixels = ctx.createImageData(width, height);
  const depth = new Float32Array(width * height).fill(-Infinity);
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3;
    const x0 = projected[a], y0 = projected[a + 1], z0 = projected[a + 2];
    const dx = projected[b] - x0, dy = projected[b + 1] - y0, dz = projected[b + 2] - z0;
    const ex = projected[c] - x0, ey = projected[c + 1] - y0, ez = projected[c + 2] - z0;
    const nx = dy * ez - dz * ey, ny = dz * ex - dx * ez, area = dx * ey - dy * ex;
    if (Math.abs(area) < 1e-8) continue;
    const light = 0.58 + 0.42 * Math.abs((0.35 * nx - 0.42 * ny + 0.83 * area) / Math.hypot(nx, ny, area));
    const left = Math.max(0, Math.ceil(x0 + Math.min(0, dx, ex)));
    const right = Math.min(width - 1, Math.floor(x0 + Math.max(0, dx, ex)));
    const top = Math.max(0, Math.ceil(y0 + Math.min(0, dy, ey)));
    const bottom = Math.min(height - 1, Math.floor(y0 + Math.max(0, dy, ey)));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const u = ((x - x0) * ey - (y - y0) * ex) / area;
        const v = ((y - y0) * dx - (x - x0) * dy) / area;
        const w = 1 - u - v;
        if (Math.min(u, v, w) < 0) continue;
        const z = z0 + dz * u + ez * v;
        const index = y * width + x;
        if (z <= depth[index]) continue;
        depth[index] = z;
        const elevation = (w * points[a + 2] + u * points[b + 2] + v * points[c + 2] - low[2]) / (size[2] || 1);
        const shade = light * (Math.min(u, v, w) < 0.04 ? 0.77 : 1);
        pixels.data[index * 4] = (65 + 55 * elevation) * shade;
        pixels.data[index * 4 + 1] = (134 + 116 * elevation) * shade;
        pixels.data[index * 4 + 2] = (245 - 30 * elevation) * shade;
        pixels.data[index * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

function ClothViewer({episodeId}: {episodeId: string}) {
  const path = '/episodes/' + encodeURIComponent(episodeId);
  const [episode, setEpisode] = useState<Episode>();
  const [mesh, setMesh] = useState<Mesh>();
  const [frame, setFrame] = useState(0);
  const [angle, setAngle] = useState({yaw: -0.35, pitch: 0.58});
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const cloth = episode?.metadata.mesh_index?.cloth;
  let index = frame;
  const chunk = cloth?.chunks.find(item => {
    if (index < item.count) return true;
    index -= item.count;
    return false;
  });
  const current = mesh && mesh.chunk === chunk ? mesh : undefined;

  useEffect(() => {
    const controller = new AbortController();
    get<Episode>(path, controller.signal)
      .then(value => { if (!controller.signal.aborted) setEpisode(value); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    if (!cloth || !chunk) return;
    const controller = new AbortController();
    setError('');
    // Skip intermediate chunks crossed while dragging the global frame slider.
    const timer = setTimeout(() => {
      readMesh(path, cloth, chunk, controller.signal)
        .then(data => { if (!controller.signal.aborted) setMesh(data); })
        .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    }, 75);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [path, cloth, chunk]);

  useEffect(() => {
    if (!canvas.current || !current) return;
    const id = requestAnimationFrame(() => {
      if (canvas.current) draw(canvas.current, current, index, angle.yaw, angle.pitch);
    });
    return () => cancelAnimationFrame(id);
  }, [current, index, angle]);

  if (error) return <p role="alert" className="text-rose-400">无法读取布面。{error} 请收起后重试。</p>;
  if (!episode) return <p>正在读取布面索引…</p>;
  if (!cloth?.chunks.length) return <p>该轨迹没有可用的布面网格。</p>;
  const contact = episode.lineage.parents?.contact;
  const provenance = [contact?.origin, episode.lineage.origin, cloth.metadata.origin];
  const source = provenance.includes('reused') ? '复用上游布面' :
    episode.source === 'simulation' && !provenance.includes('imported') &&
      (contact?.origin ?? episode.lineage.origin) === 'computed' ? '本轮仿真求解' : '历史归档布面';
  const unit = cloth.metadata.unit || '单位未知';
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2 justify-between text-slate-400">
      <span>{episode.metadata.synthetic ? '合成样例 · ' : ''}{source} · {cloth.metadata.component && cloth.metadata.component + ' · '}{cloth.metadata.frame ?? '坐标系未知'} · {cloth.vertex_count} 个顶点</span>
      <span>拖动网格旋转视角 · 蓝色至青色表示窗口内 Z 值由低到高</span>
    </div>
    <div className="rounded-xl overflow-hidden relative bg-[#111827]">
      {current ? <>
        <canvas ref={canvas} width={1200} height={540} aria-label="布面三维网格"
          className="w-full max-w-[860px] mx-auto touch-none cursor-grab active:cursor-grabbing"
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            setAngle(previous => ({ yaw: previous.yaw + e.movementX / 100,
              pitch: Math.max(0.04, Math.min(Math.PI / 2, previous.pitch - e.movementY / 100)) }));
          }} />
        <span className="absolute bottom-2 left-3 font-mono text-[11px] text-slate-300 pointer-events-none">
          Z {current.low[2].toFixed(5)} – {current.high[2].toFixed(5)} {unit}
        </span>
      </> : <p className="p-6 text-slate-300">正在读取网格窗口…</p>}
    </div>
    <div className="flex flex-wrap gap-3 items-center">
      <button type="button" className="text-sky-400 disabled:opacity-40" disabled={frame === 0}
        onClick={() => setFrame(frame - 1)}>上一帧</button>
      <input type="range" aria-label="布面帧" min="0" max={cloth.count - 1} value={frame} className="flex-1 min-w-32"
        onChange={e => setFrame(Number(e.target.value))}/>
      <button type="button" className="text-sky-400 disabled:opacity-40" disabled={frame === cloth.count - 1}
        onClick={() => setFrame(frame + 1)}>下一帧</button>
      <span className="font-mono">{frame + 1} / {cloth.count} · {current ? String(current.times[index]) + ' ns' : '载入中'}</span>
      <button type="button" className="text-sky-400" onClick={() => setAngle({yaw: -0.35, pitch: 0.58})}>重置视角</button>
    </div>
  </div>;
}

export function ClothPreview({episodeId}: {episodeId: string}) {
  const [opened, setOpened] = useState(false);
  return <section className="glass-panel rounded-2xl p-5 space-y-4 text-xs">
    <button type="button" aria-expanded={opened} onClick={() => setOpened(value => !value)}
      className="flex w-full items-center justify-between gap-3 text-sm font-medium">
      <span>布面网格预览</span><span className="text-sky-400 text-xs">{opened ? '收起' : '展开'}</span>
    </button>
    {opened && <ClothViewer key={episodeId} episodeId={episodeId}/>}
  </section>;
}
