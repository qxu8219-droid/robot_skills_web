import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Thermometer,
  Zap,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Episode, RunRecord } from '../types/domain';
import {
  exportMonitorReportCsv,
  exportMonitorReportHtml,
  exportMonitorReportJson,
} from '../utils/exportMonitorReport';
import { SpotlightFrame } from './CreativeWidgets';

type JointKey = 'shoulder' | 'elbow' | 'wrist' | 'gripper';

interface JointLatencyItem {
  id: string;
  label: string;
  latencyMs: number;
  jitterMs: number;
  limitMs: number;
}

interface HardwareSample {
  t: number; // seconds relative to window start
  label: string;
  cpu: number; // 0..100 %
  gpu: number; // 0..100 %
  ramGb: number;
  vramGb: number;
  tempC: number;
  torques: Record<JointKey, number>;
  latencyP50: number; // ms
  latencyP95: number; // ms
  latencyMax: number; // ms
  jointLatencies: JointLatencyItem[];
}

interface HardwareProfile {
  specLabel: string;
  cpuBase: number;
  cpuAmp: number;
  gpuBase: number;
  gpuAmp: number;
  ramTotalGb: number;
  vramTotalGb: number;
  tempBase: number;
  torqueScale: number;
  latencyBaseMs: number;
  latencyJitterMs: number;
  slaMs: number;
  spikeProb: number;
}

const JOINT_META: Record<
  JointKey,
  { label: string; short: string; ratedNm: number; colorLight: string; colorDark: string }
> = {
  shoulder: {
    label: '右肩横滚',
    short: '肩横滚',
    ratedNm: 28,
    colorLight: '#0071E3',
    colorDark: '#0A84FF',
  },
  elbow: {
    label: '右肘俯仰',
    short: '肘俯仰',
    ratedNm: 22,
    colorLight: '#5E5CE6',
    colorDark: '#BF5AF2',
  },
  wrist: {
    label: '右腕俯仰',
    short: '腕俯仰',
    ratedNm: 10,
    colorLight: '#248A3D',
    colorDark: '#30D158',
  },
  gripper: {
    label: '右爪夹持',
    short: '右夹爪',
    ratedNm: 8,
    colorLight: '#C96400',
    colorDark: '#FF9F0A',
  },
};

const JOINT_ORDER: JointKey[] = ['shoulder', 'elbow', 'wrist', 'gripper'];

const JOINT_LATENCY_SPECS = [
  { id: 'r_shoulder_yaw', label: '右肩偏航', factor: 1.02 },
  { id: 'r_shoulder_roll', label: '右肩横滚', factor: 1.16 },
  { id: 'r_elbow_pitch', label: '右肘俯仰', factor: 0.94 },
  { id: 'r_wrist_pitch', label: '右腕俯仰', factor: 0.86 },
  { id: 'r_gripper', label: '右夹爪', factor: 1.24 },
  { id: 'torso_base', label: '腰部底座', factor: 0.78 },
];

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function buildProfile(run: RunRecord): HardwareProfile {
  const isPhysics = run.mode === 'physics_replay';
  const isPose = run.mode === 'pose_replay';
  const isFailed = run.status === 'failed';
  const contactBoost = run.simMetrics ? clamp(run.simMetrics.peakContactForceN / 22, 0.75, 1.45) : 1;

  if (isPhysics) {
    return {
      specLabel: 'Isaac Sim · RTX GPU + libuipc 物理求解',
      cpuBase: isFailed ? 64 : 52,
      cpuAmp: 15,
      gpuBase: isFailed ? 86 : 74,
      gpuAmp: 14,
      ramTotalGb: 64,
      vramTotalGb: 24,
      tempBase: isFailed ? 74 : 66,
      torqueScale: 1.05 * contactBoost,
      latencyBaseMs: isFailed ? 5.8 : 4.2,
      latencyJitterMs: isFailed ? 2.4 : 1.3,
      slaMs: 8.0,
      spikeProb: isFailed ? 0.28 : 0.1,
    };
  }
  if (isPose) {
    return {
      specLabel: 'Isaac Sim · 运动学姿态复盘管线',
      cpuBase: 36,
      cpuAmp: 11,
      gpuBase: 42,
      gpuAmp: 12,
      ramTotalGb: 64,
      vramTotalGb: 24,
      tempBase: 53,
      torqueScale: 0.72 * contactBoost,
      latencyBaseMs: 3.1,
      latencyJitterMs: 0.9,
      slaMs: 8.0,
      spikeProb: 0.05,
    };
  }
  // Real robot hardware replay / capture
  return {
    specLabel: `${run.targetAlias} · 实时 CAN-FD 控制节点`,
    cpuBase: isFailed ? 61 : 46,
    cpuAmp: 13,
    gpuBase: isFailed ? 54 : 38,
    gpuAmp: 14,
    ramTotalGb: 32,
    vramTotalGb: 16,
    tempBase: isFailed ? 64 : 51,
    torqueScale: (run.kind === 'capture' ? 0.68 : 0.96) * contactBoost,
    latencyBaseMs: isFailed ? 4.4 : 2.6,
    latencyJitterMs: isFailed ? 1.9 : 0.75,
    slaMs: 5.0,
    spikeProb: isFailed ? 0.26 : 0.08,
  };
}

function generateSampleAt(
  t: number,
  profile: HardwareProfile,
  rng: () => number,
  episode: Episode | undefined,
  prev?: HardwareSample
): HardwareSample {
  // Couple subtle real motion energy from episode samples if available
  let epEnergy = 0;
  if (episode && episode.samples.length > 0) {
    const idx = Math.floor((t * 3) % episode.samples.length);
    const s = episode.samples[idx];
    const sh = Math.abs(s.values['right_shoulder_roll'] ?? 0);
    const cf = Math.abs(s.values['contact_force_n'] ?? 0);
    epEnergy = clamp(sh * 0.45 + cf * 0.045, 0, 1.2);
  }

  const waveSlow = Math.sin(t * 0.21) * 0.6 + Math.cos(t * 0.13) * 0.4;
  const waveFast = Math.sin(t * 0.85) * 0.55 + Math.cos(t * 1.4) * 0.45;
  const spikeHit = rng() < profile.spikeProb;

  const targetCpu = clamp(
    profile.cpuBase + waveSlow * profile.cpuAmp + epEnergy * 10 + (rng() - 0.45) * 9 + (spikeHit ? 11 : 0),
    8,
    98
  );
  const targetGpu = clamp(
    profile.gpuBase + Math.sin(t * 0.17 + 1.1) * profile.gpuAmp + epEnergy * 8 + (rng() - 0.45) * 8 + (spikeHit ? 9 : 0),
    6,
    99
  );

  const cpu = prev ? Number((prev.cpu * 0.35 + targetCpu * 0.65).toFixed(1)) : Number(targetCpu.toFixed(1));
  const gpu = prev ? Number((prev.gpu * 0.35 + targetGpu * 0.65).toFixed(1)) : Number(targetGpu.toFixed(1));

  const ramRatio = clamp(0.32 + (cpu / 100) * 0.38 + (rng() - 0.5) * 0.03, 0.2, 0.92);
  const vramRatio = clamp(0.24 + (gpu / 100) * 0.56 + (rng() - 0.5) * 0.02, 0.15, 0.94);
  const tempC = Number(
    clamp(profile.tempBase + (gpu - 50) * 0.22 + (cpu - 45) * 0.12 + (rng() - 0.5) * 1.6, 36, 92).toFixed(1)
  );

  const torques: Record<JointKey, number> = {
    shoulder: Number(
      clamp(
        (11.5 * Math.sin(t * 0.52) + 6.2 * waveFast + epEnergy * 7.5 + (rng() - 0.5) * 2.2) * profile.torqueScale,
        -27.2,
        27.2
      ).toFixed(2)
    ),
    elbow: Number(
      clamp(
        (9.2 * Math.cos(t * 0.63 + 0.6) + 4.4 * Math.sin(t * 1.1) - epEnergy * 4.8 + (rng() - 0.5) * 1.9) *
          profile.torqueScale,
        -21.4,
        21.4
      ).toFixed(2)
    ),
    wrist: Number(
      clamp(
        (3.8 * Math.sin(t * 0.95 + 1.4) + 1.8 * Math.cos(t * 1.9) + (rng() - 0.5) * 0.9) * profile.torqueScale,
        -9.6,
        9.6
      ).toFixed(2)
    ),
    gripper: Number(
      clamp(
        (2.4 + 2.6 * Math.abs(Math.sin(t * 0.34)) + epEnergy * 2.1 + (rng() - 0.5) * 0.65) * profile.torqueScale,
        0.1,
        7.8
      ).toFixed(2)
    ),
  };

  const latencyP50 = Number(
    clamp(profile.latencyBaseMs + Math.sin(t * 0.4) * 0.45 + (rng() - 0.45) * profile.latencyJitterMs * 0.7, 0.8, 12).toFixed(2)
  );
  const latencyP95 = Number(
    clamp(latencyP50 + profile.latencyJitterMs * (0.9 + rng() * 0.75) + (spikeHit ? 1.8 : 0), latencyP50 + 0.3, 18).toFixed(2)
  );
  const latencyMax = Number(
    clamp(latencyP95 + 0.45 + rng() * (spikeHit ? 3.2 : 1.1), latencyP95 + 0.1, 24).toFixed(2)
  );

  const jointLatencies: JointLatencyItem[] = JOINT_LATENCY_SPECS.map((spec, idx) => {
    const isHotJoint = spikeHit && idx === Math.floor((t + idx) % JOINT_LATENCY_SPECS.length);
    const val = Number(
      clamp(
        latencyP50 * spec.factor + (rng() - 0.35) * profile.latencyJitterMs * 0.8 + (isHotJoint ? 2.4 : 0),
        0.7,
        profile.slaMs * 1.65
      ).toFixed(2)
    );
    const jit = Number(clamp(0.2 + rng() * (isHotJoint ? 1.3 : 0.65), 0.1, 2.5).toFixed(2));
    return {
      id: spec.id,
      label: spec.label,
      latencyMs: val,
      jitterMs: jit,
      limitMs: profile.slaMs,
    };
  });

  return {
    t,
    label: formatClock(t),
    cpu,
    gpu,
    ramGb: Number((profile.ramTotalGb * ramRatio).toFixed(1)),
    vramGb: Number((profile.vramTotalGb * vramRatio).toFixed(1)),
    tempC,
    torques,
    latencyP50,
    latencyP95,
    latencyMax,
    jointLatencies,
  };
}

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>, fallback = 520): number {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 60) setWidth(Math.floor(w));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/* 1. D3 CPU / GPU Utilization Area + Line Chart */
const CpuGpuD3Chart: React.FC<{
  data: HardwareSample[];
  isLight: boolean;
}> = ({ data, isLight }) => {
  const gradUid = useId().replace(/:/g, '');
  const cpuGradId = `d3-cpu-grad-${gradUid}`;
  const gpuGradId = `d3-gpu-grad-${gradUid}`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const width = useContainerWidth(wrapRef, 500);
  const height = 212;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const cpuColor = isLight ? '#0071E3' : '#0A84FF';
  const gpuColor = isLight ? '#5E5CE6' : '#BF5AF2';
  const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
  const tickColor = isLight ? '#86868B' : '#8E8E93';
  const crossColor = isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.22)';

  const margin = useMemo(() => ({ top: 14, right: 14, bottom: 26, left: 36 }), []);
  const innerW = Math.max(80, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const addAreaGrad = (id: string, color: string, topOp: number) => {
      const grad = defs
        .append('linearGradient')
        .attr('id', id)
        .attr('x1', '0%')
        .attr('y1', '0%')
        .attr('x2', '0%')
        .attr('y2', '100%');
      grad.append('stop').attr('offset', '0%').attr('stop-color', color).attr('stop-opacity', topOp);
      grad.append('stop').attr('offset', '100%').attr('stop-color', color).attr('stop-opacity', 0.01);
    };
    addAreaGrad(cpuGradId, cpuColor, isLight ? 0.2 : 0.28);
    addAreaGrad(gpuGradId, gpuColor, isLight ? 0.16 : 0.24);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xExtent = d3.extent(data, (d) => d.t) as [number, number];
    const xScale = d3.scaleLinear().domain([xExtent[0], Math.max(xExtent[0] + 1, xExtent[1])]).range([0, innerW]);
    const yScale = d3.scaleLinear().domain([0, 100]).range([innerH, 0]);

    // Horizontal grid lines & Y ticks
    [0, 25, 50, 75, 100].forEach((tick) => {
      const y = yScale(tick);
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y)
        .attr('y2', y)
        .attr('stroke', gridColor)
        .attr('stroke-dasharray', tick === 0 ? 'none' : '3,3');
      g.append('text')
        .attr('x', -8)
        .attr('y', y + 3.5)
        .attr('text-anchor', 'end')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(`${tick}%`);
    });

    // X ticks
    const tickCount = Math.min(6, Math.max(3, Math.floor(innerW / 86)));
    xScale.ticks(tickCount).forEach((tx) => {
      g.append('text')
        .attr('x', xScale(tx))
        .attr('y', innerH + 18)
        .attr('text-anchor', 'middle')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(formatClock(tx));
    });

    const gpuArea = d3
      .area<HardwareSample>()
      .x((d) => xScale(d.t))
      .y0(innerH)
      .y1((d) => yScale(d.gpu))
      .curve(d3.curveMonotoneX);
    const cpuArea = d3
      .area<HardwareSample>()
      .x((d) => xScale(d.t))
      .y0(innerH)
      .y1((d) => yScale(d.cpu))
      .curve(d3.curveMonotoneX);

    const gpuLine = d3
      .line<HardwareSample>()
      .x((d) => xScale(d.t))
      .y((d) => yScale(d.gpu))
      .curve(d3.curveMonotoneX);
    const cpuLine = d3
      .line<HardwareSample>()
      .x((d) => xScale(d.t))
      .y((d) => yScale(d.cpu))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', `url(#${gpuGradId})`).attr('d', gpuArea);
    g.append('path').datum(data).attr('fill', `url(#${cpuGradId})`).attr('d', cpuArea);

    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', gpuColor)
      .attr('stroke-width', 2)
      .attr('d', gpuLine);
    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', cpuColor)
      .attr('stroke-width', 2.2)
      .attr('d', cpuLine);

    // Latest live markers
    const last = data[data.length - 1];
    [
      { y: yScale(last.gpu), c: gpuColor },
      { y: yScale(last.cpu), c: cpuColor },
    ].forEach((pt) => {
      g.append('circle')
        .attr('cx', xScale(last.t))
        .attr('cy', pt.y)
        .attr('r', 6)
        .attr('fill', pt.c)
        .attr('fill-opacity', 0.22);
      g.append('circle')
        .attr('cx', xScale(last.t))
        .attr('cy', pt.y)
        .attr('r', 3)
        .attr('fill', pt.c)
        .attr('stroke', isLight ? '#FFFFFF' : '#1C1C1E')
        .attr('stroke-width', 1.5);
    });

    // Crosshair on hover
    if (hoverIdx !== null && data[hoverIdx]) {
      const d = data[hoverIdx];
      const cx = xScale(d.t);
      g.append('line')
        .attr('x1', cx)
        .attr('x2', cx)
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', crossColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3,2');
      [
        { y: yScale(d.gpu), c: gpuColor },
        { y: yScale(d.cpu), c: cpuColor },
      ].forEach((pt) => {
        g.append('circle')
          .attr('cx', cx)
          .attr('cy', pt.y)
          .attr('r', 4)
          .attr('fill', pt.c)
          .attr('stroke', isLight ? '#FFFFFF' : '#1C1C1E')
          .attr('stroke-width', 1.5);
      });
    }

    // Invisible interaction rect
    const bisect = d3.bisector<HardwareSample, number>((d) => d.t).left;
    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const tVal = xScale.invert(mx);
        const i = bisect(data, tVal, 1);
        const d0 = data[i - 1];
        const d1 = data[i];
        if (!d0) return;
        const chosen = d1 && tVal - d0.t > d1.t - tVal ? i : i - 1;
        setHoverIdx(clamp(chosen, 0, data.length - 1));
      })
      .on('mouseleave', () => setHoverIdx(null));
  }, [data, innerW, innerH, isLight, hoverIdx, cpuColor, gpuColor, gridColor, tickColor, crossColor, margin]);

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;
  const hoverPct =
    hovered && data.length > 1 ? ((hovered.t - data[0].t) / Math.max(1, data[data.length - 1].t - data[0].t)) * 100 : 50;

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg ref={svgRef} width={width} height={height} className="block overflow-visible" />
      {hovered && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-xl px-3 py-2 text-[11px] shadow-lg backdrop-blur-xl border"
          style={{
            left: hoverPct > 65 ? undefined : `calc(${Math.max(6, hoverPct)}% + 18px)`,
            right: hoverPct > 65 ? `calc(${Math.max(4, 100 - hoverPct)}% + 12px)` : undefined,
            backgroundColor: isLight ? 'rgba(255,255,255,0.94)' : 'rgba(28,28,30,0.94)',
            borderColor: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <div className="font-mono-num text-[10px] text-[#86868B] mb-1">t = {hovered.label}</div>
          <div className="space-y-0.5 font-mono-num">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cpuColor }} />
                CPU
              </span>
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{hovered.cpu}%</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: gpuColor }} />
                GPU
              </span>
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{hovered.gpu}%</span>
            </div>
            <div className="pt-1 mt-1 border-t border-black/5 dark:border-white/10 text-[10px] text-[#86868B]">
              内存 {hovered.ramGb}GB · 显存 {hovered.vramGb}GB · {hovered.tempC}°C
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 2. D3 Multi-Joint Torque Curve Chart */
const TorqueD3Chart: React.FC<{
  data: HardwareSample[];
  activeJoints: Record<JointKey, boolean>;
  isLight: boolean;
}> = ({ data, activeJoints, isLight }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const width = useContainerWidth(wrapRef, 500);
  const height = 212;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
  const zeroColor = isLight ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.2)';
  const tickColor = isLight ? '#86868B' : '#8E8E93';
  const crossColor = isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.22)';
  const limitColor = isLight ? 'rgba(255,59,48,0.45)' : 'rgba(255,69,58,0.5)';

  const margin = useMemo(() => ({ top: 14, right: 14, bottom: 26, left: 42 }), []);
  const innerW = Math.max(80, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;

  const enabledKeys = useMemo(() => JOINT_ORDER.filter((k) => activeJoints[k]), [activeJoints]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0 || enabledKeys.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xExtent = d3.extent(data, (d) => d.t) as [number, number];
    const xScale = d3.scaleLinear().domain([xExtent[0], Math.max(xExtent[0] + 1, xExtent[1])]).range([0, innerW]);

    const maxAbs = d3.max(data, (d) => Math.max(...enabledKeys.map((k) => Math.abs(d.torques[k])))) ?? 10;
    const ratedMax = Math.max(...enabledKeys.map((k) => JOINT_META[k].ratedNm));
    const yBound = Math.max(Math.ceil((maxAbs * 1.18) / 2) * 2, Math.min(ratedMax * 1.05, Math.ceil(ratedMax * 0.9)));
    const yMin = enabledKeys.length === 1 && enabledKeys[0] === 'gripper' ? 0 : -yBound;
    const yScale = d3.scaleLinear().domain([yMin, yBound]).range([innerH, 0]);

    // Grid & ticks
    yScale.ticks(5).forEach((tv) => {
      const y = yScale(tv);
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y)
        .attr('y2', y)
        .attr('stroke', tv === 0 ? zeroColor : gridColor)
        .attr('stroke-width', tv === 0 ? 1.1 : 1)
        .attr('stroke-dasharray', tv === 0 ? 'none' : '3,3');
      g.append('text')
        .attr('x', -8)
        .attr('y', y + 3.5)
        .attr('text-anchor', 'end')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(`${tv}`);
    });

    // Optional rated limit dashed line if visible within domain
    const primaryRated = Math.min(...enabledKeys.map((k) => JOINT_META[k].ratedNm));
    if (primaryRated <= yBound && enabledKeys.length === 1) {
      [primaryRated, -primaryRated].forEach((lv) => {
        if (lv < yMin || lv > yBound) return;
        g.append('line')
          .attr('x1', 0)
          .attr('x2', innerW)
          .attr('y1', yScale(lv))
          .attr('y2', yScale(lv))
          .attr('stroke', limitColor)
          .attr('stroke-dasharray', '4,4')
          .attr('stroke-width', 1.1);
        g.append('text')
          .attr('x', innerW - 4)
          .attr('y', yScale(lv) + (lv > 0 ? 11 : -4))
          .attr('text-anchor', 'end')
          .attr('fill', limitColor)
          .attr('font-size', '9.5px')
          .attr('font-family', 'var(--font-mono)')
          .text(`额定 ±${primaryRated} Nm`);
      });
    }

    // X ticks
    const tickCount = Math.min(6, Math.max(3, Math.floor(innerW / 86)));
    xScale.ticks(tickCount).forEach((tx) => {
      g.append('text')
        .attr('x', xScale(tx))
        .attr('y', innerH + 18)
        .attr('text-anchor', 'middle')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(formatClock(tx));
    });

    // Draw each active joint torque curve
    enabledKeys.forEach((key) => {
      const color = isLight ? JOINT_META[key].colorLight : JOINT_META[key].colorDark;
      const lineGen = d3
        .line<HardwareSample>()
        .x((d) => xScale(d.t))
        .y((d) => yScale(d.torques[key]))
        .curve(d3.curveMonotoneX);

      g.append('path')
        .datum(data)
        .attr('fill', 'none')
        .attr('stroke', color)
        .attr('stroke-width', 2)
        .attr('stroke-opacity', 0.92)
        .attr('d', lineGen);

      const last = data[data.length - 1];
      g.append('circle')
        .attr('cx', xScale(last.t))
        .attr('cy', yScale(last.torques[key]))
        .attr('r', 2.8)
        .attr('fill', color)
        .attr('stroke', isLight ? '#FFFFFF' : '#1C1C1E')
        .attr('stroke-width', 1.2);
    });

    // Hover crosshair
    if (hoverIdx !== null && data[hoverIdx]) {
      const d = data[hoverIdx];
      const cx = xScale(d.t);
      g.append('line')
        .attr('x1', cx)
        .attr('x2', cx)
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', crossColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3,2');
      enabledKeys.forEach((key) => {
        const color = isLight ? JOINT_META[key].colorLight : JOINT_META[key].colorDark;
        g.append('circle')
          .attr('cx', cx)
          .attr('cy', yScale(d.torques[key]))
          .attr('r', 4)
          .attr('fill', color)
          .attr('stroke', isLight ? '#FFFFFF' : '#1C1C1E')
          .attr('stroke-width', 1.5);
      });
    }

    const bisect = d3.bisector<HardwareSample, number>((d) => d.t).left;
    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const tVal = xScale.invert(mx);
        const i = bisect(data, tVal, 1);
        const d0 = data[i - 1];
        const d1 = data[i];
        if (!d0) return;
        const chosen = d1 && tVal - d0.t > d1.t - tVal ? i : i - 1;
        setHoverIdx(clamp(chosen, 0, data.length - 1));
      })
      .on('mouseleave', () => setHoverIdx(null));
  }, [data, enabledKeys, innerW, innerH, isLight, hoverIdx, gridColor, zeroColor, tickColor, crossColor, limitColor, margin]);

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;
  const hoverPct =
    hovered && data.length > 1 ? ((hovered.t - data[0].t) / Math.max(1, data[data.length - 1].t - data[0].t)) * 100 : 50;

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg ref={svgRef} width={width} height={height} className="block overflow-visible" />
      {hovered && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-xl px-3 py-2 text-[11px] shadow-lg backdrop-blur-xl border"
          style={{
            left: hoverPct > 62 ? undefined : `calc(${Math.max(6, hoverPct)}% + 18px)`,
            right: hoverPct > 62 ? `calc(${Math.max(4, 100 - hoverPct)}% + 12px)` : undefined,
            backgroundColor: isLight ? 'rgba(255,255,255,0.94)' : 'rgba(28,28,30,0.94)',
            borderColor: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <div className="font-mono-num text-[10px] text-[#86868B] mb-1">t = {hovered.label} · 单位 Nm</div>
          <div className="space-y-0.5 font-mono-num">
            {enabledKeys.map((k) => {
              const meta = JOINT_META[k];
              const v = hovered.torques[k];
              const loadPct = Math.round((Math.abs(v) / meta.ratedNm) * 100);
              return (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: isLight ? meta.colorLight : meta.colorDark }}
                    />
                    {meta.short}
                  </span>
                  <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)}{' '}
                    <span className={`text-[10px] font-normal ${loadPct >= 80 ? 'text-[#FF3B30]' : 'text-[#86868B]'}`}>
                      ({loadPct}%)
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/* 3A. D3 Joint Response Latency Time-Series (P50 / P95 Band + Max Spikes + SLA Threshold) */
const LatencyTrendD3Chart: React.FC<{
  data: HardwareSample[];
  slaMs: number;
  isLight: boolean;
}> = ({ data, slaMs, isLight }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const width = useContainerWidth(wrapRef, 560);
  const height = 216;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const p50Color = isLight ? '#248A3D' : '#30D158';
  const p95Color = isLight ? '#0071E3' : '#0A84FF';
  const amberColor = isLight ? '#C96400' : '#FF9F0A';
  const redColor = isLight ? '#D70015' : '#FF453A';
  const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
  const tickColor = isLight ? '#86868B' : '#8E8E93';
  const crossColor = isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.22)';

  const margin = useMemo(() => ({ top: 14, right: 16, bottom: 26, left: 42 }), []);
  const innerW = Math.max(80, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || data.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xExtent = d3.extent(data, (d) => d.t) as [number, number];
    const xScale = d3.scaleLinear().domain([xExtent[0], Math.max(xExtent[0] + 1, xExtent[1])]).range([0, innerW]);

    const yMaxData = d3.max(data, (d) => d.latencyMax) ?? slaMs;
    const yMax = Math.max(slaMs * 1.35, Math.ceil((yMaxData * 1.15) / 2) * 2);
    const yScale = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]);

    // Grid & Y ticks
    yScale.ticks(5).forEach((tv) => {
      const y = yScale(tv);
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', y)
        .attr('y2', y)
        .attr('stroke', gridColor)
        .attr('stroke-dasharray', tv === 0 ? 'none' : '3,3');
      g.append('text')
        .attr('x', -8)
        .attr('y', y + 3.5)
        .attr('text-anchor', 'end')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(`${tv}ms`);
    });

    // SLA threshold dashed line
    if (slaMs <= yMax) {
      const sy = yScale(slaMs);
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', sy)
        .attr('y2', sy)
        .attr('stroke', redColor)
        .attr('stroke-opacity', 0.58)
        .attr('stroke-dasharray', '5,4')
        .attr('stroke-width', 1.25);
      g.append('text')
        .attr('x', innerW - 2)
        .attr('y', sy - 5)
        .attr('text-anchor', 'end')
        .attr('fill', redColor)
        .attr('font-size', '9.5px')
        .attr('font-family', 'var(--font-mono)')
        .text(`SLA ${slaMs.toFixed(1)} ms`);
    }

    // X ticks
    const tickCount = Math.min(6, Math.max(3, Math.floor(innerW / 92)));
    xScale.ticks(tickCount).forEach((tx) => {
      g.append('text')
        .attr('x', xScale(tx))
        .attr('y', innerH + 18)
        .attr('text-anchor', 'middle')
        .attr('fill', tickColor)
        .attr('font-size', '10px')
        .attr('font-family', 'var(--font-mono)')
        .text(formatClock(tx));
    });

    // Band between P50 and P95
    const band = d3
      .area<HardwareSample>()
      .x((d) => xScale(d.t))
      .y0((d) => yScale(d.latencyP50))
      .y1((d) => yScale(d.latencyP95))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(data)
      .attr('fill', p95Color)
      .attr('fill-opacity', isLight ? 0.13 : 0.2)
      .attr('d', band);

    // Lines
    const p95Line = d3
      .line<HardwareSample>()
      .x((d) => xScale(d.t))
      .y((d) => yScale(d.latencyP95))
      .curve(d3.curveMonotoneX);
    const p50Line = d3
      .line<HardwareSample>()
      .x((d) => xScale(d.t))
      .y((d) => yScale(d.latencyP50))
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('fill', 'none').attr('stroke', p95Color).attr('stroke-width', 2).attr('d', p95Line);
    g.append('path').datum(data).attr('fill', 'none').attr('stroke', p50Color).attr('stroke-width', 2).attr('d', p50Line);

    // Whiskers & spike scatter dots for Max latency
    data.forEach((d, idx) => {
      const cx = xScale(d.t);
      const isOver = d.latencyMax > slaMs;
      const isWarn = d.latencyMax > slaMs * 0.8 && !isOver;
      const dotColor = isOver ? redColor : isWarn ? amberColor : p95Color;
      if (isOver || isWarn || idx % 3 === 0) {
        g.append('line')
          .attr('x1', cx)
          .attr('x2', cx)
          .attr('y1', yScale(d.latencyP95))
          .attr('y2', yScale(d.latencyMax))
          .attr('stroke', dotColor)
          .attr('stroke-opacity', 0.35)
          .attr('stroke-width', 1);
        g.append('circle')
          .attr('cx', cx)
          .attr('cy', yScale(d.latencyMax))
          .attr('r', isOver ? 3.2 : 2.1)
          .attr('fill', dotColor)
          .attr('fill-opacity', isOver ? 0.95 : 0.65);
      }
    });

    // Hover crosshair
    if (hoverIdx !== null && data[hoverIdx]) {
      const d = data[hoverIdx];
      const cx = xScale(d.t);
      g.append('line')
        .attr('x1', cx)
        .attr('x2', cx)
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', crossColor)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3,2');
      g.append('circle')
        .attr('cx', cx)
        .attr('cy', yScale(d.latencyP50))
        .attr('r', 3.8)
        .attr('fill', p50Color)
        .attr('stroke', isLight ? '#FFF' : '#1C1C1E')
        .attr('stroke-width', 1.4);
      g.append('circle')
        .attr('cx', cx)
        .attr('cy', yScale(d.latencyP95))
        .attr('r', 3.8)
        .attr('fill', p95Color)
        .attr('stroke', isLight ? '#FFF' : '#1C1C1E')
        .attr('stroke-width', 1.4);
    }

    const bisect = d3.bisector<HardwareSample, number>((d) => d.t).left;
    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const tVal = xScale.invert(mx);
        const i = bisect(data, tVal, 1);
        const d0 = data[i - 1];
        const d1 = data[i];
        if (!d0) return;
        const chosen = d1 && tVal - d0.t > d1.t - tVal ? i : i - 1;
        setHoverIdx(clamp(chosen, 0, data.length - 1));
      })
      .on('mouseleave', () => setHoverIdx(null));
  }, [data, slaMs, innerW, innerH, isLight, hoverIdx, p50Color, p95Color, amberColor, redColor, gridColor, tickColor, crossColor, margin]);

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;
  const hoverPct =
    hovered && data.length > 1 ? ((hovered.t - data[0].t) / Math.max(1, data[data.length - 1].t - data[0].t)) * 100 : 50;

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg ref={svgRef} width={width} height={height} className="block overflow-visible" />
      {hovered && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-xl px-3 py-2 text-[11px] shadow-lg backdrop-blur-xl border"
          style={{
            left: hoverPct > 65 ? undefined : `calc(${Math.max(6, hoverPct)}% + 18px)`,
            right: hoverPct > 65 ? `calc(${Math.max(4, 100 - hoverPct)}% + 12px)` : undefined,
            backgroundColor: isLight ? 'rgba(255,255,255,0.94)' : 'rgba(28,28,30,0.94)',
            borderColor: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <div className="font-mono-num text-[10px] text-[#86868B] mb-1">t = {hovered.label}</div>
          <div className="space-y-0.5 font-mono-num">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p50Color }} />
                P50 中位
              </span>
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{hovered.latencyP50.toFixed(2)} ms</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p95Color }} />
                P95 分位
              </span>
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{hovered.latencyP95.toFixed(2)} ms</span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 mt-1 border-t border-black/5 dark:border-white/10">
              <span className="text-[#86868B]">峰值尖峰</span>
              <span
                className="font-semibold"
                style={{
                  color: hovered.latencyMax > slaMs ? redColor : hovered.latencyMax > slaMs * 0.8 ? amberColor : p95Color,
                }}
              >
                {hovered.latencyMax.toFixed(2)} ms
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 3B. D3 Per-Joint Horizontal Latency Bar Chart */
const JointLatencyBarsD3: React.FC<{
  joints: JointLatencyItem[];
  slaMs: number;
  isLight: boolean;
}> = ({ joints, slaMs, isLight }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const width = useContainerWidth(wrapRef, 360);
  const height = 216;
  const [hovered, setHovered] = useState<{ item: JointLatencyItem; y: number } | null>(null);

  const trackColor = isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)';
  const labelColor = isLight ? '#3A3A3C' : '#E5E5EA';
  const valueColor = isLight ? '#6E6E73' : '#A1A1A6';
  const okColor = isLight ? '#248A3D' : '#30D158';
  const warnColor = isLight ? '#C96400' : '#FF9F0A';
  const overColor = isLight ? '#D70015' : '#FF453A';

  const margin = useMemo(() => ({ top: 14, right: 54, bottom: 22, left: 66 }), []);
  const innerW = Math.max(60, width - margin.left - margin.right);
  const innerH = height - margin.top - margin.bottom;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || joints.length === 0) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    const maxVal = Math.max(slaMs * 1.35, d3.max(joints, (d) => d.latencyMs) ?? slaMs);
    const xScale = d3.scaleLinear().domain([0, maxVal]).range([0, innerW]);
    const yScale = d3
      .scaleBand<string>()
      .domain(joints.map((j) => j.id))
      .range([0, innerH])
      .padding(0.36);

    // Subtle SLA vertical line
    const sx = xScale(slaMs);
    g.append('line')
      .attr('x1', sx)
      .attr('x2', sx)
      .attr('y1', -2)
      .attr('y2', innerH + 2)
      .attr('stroke', overColor)
      .attr('stroke-opacity', 0.5)
      .attr('stroke-dasharray', '3,3');

    g.append('text')
      .attr('x', sx)
      .attr('y', innerH + 15)
      .attr('text-anchor', 'middle')
      .attr('fill', overColor)
      .attr('font-size', '9.5px')
      .attr('font-family', 'var(--font-mono)')
      .text(`SLA ${slaMs.toFixed(1)}ms`);

    joints.forEach((j) => {
      const y = yScale(j.id) ?? 0;
      const barH = yScale.bandwidth();
      const fill = j.latencyMs > slaMs ? overColor : j.latencyMs > slaMs * 0.8 ? warnColor : okColor;

      // Label
      g.append('text')
        .attr('x', -10)
        .attr('y', y + barH / 2 + 3.5)
        .attr('text-anchor', 'end')
        .attr('fill', labelColor)
        .attr('font-size', '11px')
        .text(j.label);

      // Background capsule track
      g.append('rect')
        .attr('x', 0)
        .attr('y', y)
        .attr('width', innerW)
        .attr('height', barH)
        .attr('rx', barH / 2)
        .attr('fill', trackColor);

      // Active value capsule bar
      g.append('rect')
        .attr('x', 0)
        .attr('y', y)
        .attr('width', Math.max(4, xScale(j.latencyMs)))
        .attr('height', barH)
        .attr('rx', barH / 2)
        .attr('fill', fill)
        .attr('fill-opacity', hovered?.item.id === j.id ? 1 : 0.88);

      // Numeric readout
      g.append('text')
        .attr('x', innerW + 8)
        .attr('y', y + barH / 2 + 3.5)
        .attr('text-anchor', 'start')
        .attr('fill', j.latencyMs > slaMs ? overColor : valueColor)
        .attr('font-size', '10.5px')
        .attr('font-weight', j.latencyMs > slaMs ? '600' : '500')
        .attr('font-family', 'var(--font-mono)')
        .text(`${j.latencyMs.toFixed(1)}ms`);

      // Hover hit target
      g.append('rect')
        .attr('x', -margin.left)
        .attr('y', y - 4)
        .attr('width', width)
        .attr('height', barH + 8)
        .attr('fill', 'transparent')
        .style('cursor', 'pointer')
        .on('mouseenter', () => setHovered({ item: j, y: margin.top + y }))
        .on('mouseleave', () => setHovered(null));
    });
  }, [joints, slaMs, innerW, innerH, width, margin, isLight, hovered, trackColor, labelColor, valueColor, okColor, warnColor, overColor]);

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg ref={svgRef} width={width} height={height} className="block overflow-visible" />
      {hovered && (
        <div
          className="pointer-events-none absolute right-2 z-20 rounded-xl px-2.5 py-1.5 text-[10.5px] shadow-lg backdrop-blur-xl border font-mono-num"
          style={{
            top: Math.max(4, hovered.y - 38),
            backgroundColor: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(28,28,30,0.95)',
            borderColor: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <span className="font-sans font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mr-2">{hovered.item.label}</span>
          <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
            {hovered.item.latencyMs.toFixed(2)}ms · 抖动 ±{hovered.item.jitterMs.toFixed(2)}ms
          </span>
        </div>
      )}
    </div>
  );
};

export const HardwareMonitorPanel: React.FC<{
  run: RunRecord;
  episode?: Episode;
  isLight: boolean;
}> = ({ run, episode, isLight }) => {
  const { notify } = useApp();
  const peakContactForceN = run.simMetrics?.peakContactForceN;
  const profile = useMemo(
    () => buildProfile(run),
    // Depend only on stable primitive attributes so live parent updates don't reset telemetry
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run.id, run.mode, run.status, run.kind, run.targetAlias, peakContactForceN]
  );
  const [windowSec, setWindowSec] = useState<30 | 60>(30);
  const [isLive, setIsLive] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [resetTick, setResetTick] = useState(0);
  const [activeJoints, setActiveJoints] = useState<Record<JointKey, boolean>>({
    shoulder: true,
    elbow: true,
    wrist: true,
    gripper: true,
  });

  useEffect(() => {
    if (!exportOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(ev.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [exportOpen]);

  const episodeRef = useRef<Episode | undefined>(episode);
  episodeRef.current = episode;

  const seedBuffer = (seedKey: string, prof: HardwareProfile, ep?: Episode) => {
    const rng = mulberry32(hashSeed(seedKey));
    const initial: HardwareSample[] = [];
    for (let i = 0; i < 60; i++) {
      initial.push(generateSampleAt(i, prof, rng, ep, initial[i - 1]));
    }
    return { rng, initial };
  };

  const rngRef = useRef<() => number>(mulberry32(hashSeed(run.id)));

  // Synchronously seed initial rolling window so charts render immediately with zero blank frame
  const [samples, setSamples] = useState<HardwareSample[]>(() => {
    const seeded = seedBuffer(`${run.id}_0`, profile, episode);
    rngRef.current = seeded.rng;
    return seeded.initial;
  });

  const firstMountRef = useRef(true);
  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    const seeded = seedBuffer(`${run.id}_${resetTick}`, profile, episodeRef.current);
    rngRef.current = seeded.rng;
    setSamples(seeded.initial);
    setIsLive(true);
  }, [run.id, profile, resetTick]);

  // Real-time streaming tick (1Hz)
  useEffect(() => {
    if (!isLive) return;
    const timer = window.setInterval(() => {
      setSamples((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        const next = generateSampleAt(last.t + 1, profile, rngRef.current, episodeRef.current, last);
        return [...prev.slice(-89), next];
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLive, profile]);

  const visibleSamples = useMemo(() => samples.slice(-windowSec), [samples, windowSec]);
  const latest = visibleSamples[visibleSamples.length - 1];

  const stats = useMemo(() => {
    if (visibleSamples.length === 0) {
      return {
        avgCpu: 0,
        avgGpu: 0,
        peakTorque: 0,
        peakTorqueLabel: '—',
        slaBreaches: 0,
        avgP95: 0,
      };
    }
    const avgCpu = visibleSamples.reduce((s, d) => s + d.cpu, 0) / visibleSamples.length;
    const avgGpu = visibleSamples.reduce((s, d) => s + d.gpu, 0) / visibleSamples.length;
    let peakTorque = 0;
    let peakTorqueLabel = '—';
    visibleSamples.forEach((d) => {
      JOINT_ORDER.forEach((k) => {
        const mag = Math.abs(d.torques[k]);
        if (mag > peakTorque) {
          peakTorque = mag;
          peakTorqueLabel = JOINT_META[k].short;
        }
      });
    });
    const slaBreaches = visibleSamples.filter((d) => d.latencyMax > profile.slaMs).length;
    const avgP95 = visibleSamples.reduce((s, d) => s + d.latencyP95, 0) / visibleSamples.length;
    return {
      avgCpu: Number(avgCpu.toFixed(1)),
      avgGpu: Number(avgGpu.toFixed(1)),
      peakTorque: Number(peakTorque.toFixed(1)),
      peakTorqueLabel,
      slaBreaches,
      avgP95: Number(avgP95.toFixed(2)),
    };
  }, [visibleSamples, profile.slaMs]);

  const toggleJoint = (key: JointKey) => {
    setActiveJoints((prev) => {
      const enabledCount = JOINT_ORDER.filter((k) => prev[k]).length;
      if (prev[key] && enabledCount <= 1) return prev; // Keep at least 1 curve active
      return { ...prev, [key]: !prev[key] };
    });
  };

  const isActiveRun = run.status === 'running' || run.status === 'cancel_requested';

  return (
    <section className="space-y-4">
      {/* Section Header Toolbar (Apple Instruments style) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-[17px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              <Activity className="w-[18px] h-[18px] text-[#0071E3] dark:text-[#0A84FF]" />
              实时硬件性能监控
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                isLive
                  ? 'bg-[#34C759]/12 text-[#1A7F37] dark:text-[#30D158]'
                  : 'bg-[#FF9500]/12 text-[#B25000] dark:text-[#FF9F0A]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLive ? 'bg-[#34C759] dark:bg-[#30D158] animate-pulse' : 'bg-[#FF9500] dark:bg-[#FF9F0A]'
                }`}
              />
              {isLive ? (isActiveRun ? '实时采样 · 1Hz' : '实时回放模拟 · 1Hz') : '采样已暂停'}
            </span>
          </div>
          <p className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93]">{profile.specLabel}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="apple-segmented inline-flex items-center text-[11.5px] font-medium">
            {([30, 60] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowSec(w)}
                className={`px-3 py-1 rounded-[7px] transition-all font-mono-num ${
                  windowSec === w
                    ? 'apple-segmented-active'
                    : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                {w}s
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsLive((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.1] transition-colors"
          >
            {isLive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isLive ? '暂停' : '继续'}
          </button>

          <button
            type="button"
            onClick={() => setResetTick((t) => t + 1)}
            title="重置监控窗口"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Export Monitoring Report Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="btn-primary-glow inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              导出监控报告
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${exportOpen ? 'rotate-180' : ''}`} />
            </button>

            {exportOpen && (
              <div className="absolute right-0 mt-2 w-60 z-40 rounded-[16px] p-1.5 border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl shadow-[0_14px_38px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.75)]">
                <div className="px-3 py-1.5 text-[10.5px] font-medium text-[#86868B]">
                  导出当前 {windowSec}s 窗口（{visibleSamples.length} 帧）
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const name = exportMonitorReportHtml({
                      run,
                      profile,
                      stats,
                      samples: visibleSamples,
                      windowSec,
                      isLive,
                    });
                    setExportOpen(false);
                    notify(`已导出可视化报告 ${name}`, 'success');
                  }}
                  className="w-full flex items-start gap-2.5 px-3 py-2 rounded-[11px] text-left hover:bg-black/[0.045] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <FileText className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      可视化 HTML 报告
                    </div>
                    <div className="text-[10.5px] text-[#86868B]">含矢量图表与统计表，可打印 PDF</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = exportMonitorReportJson({
                      run,
                      profile,
                      stats,
                      samples: visibleSamples,
                      windowSec,
                      isLive,
                    });
                    setExportOpen(false);
                    notify(`已导出 JSON 报告 ${name}`, 'success');
                  }}
                  className="w-full flex items-start gap-2.5 px-3 py-2 rounded-[11px] text-left hover:bg-black/[0.045] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <FileCode2 className="w-4 h-4 text-[#5E5CE6] dark:text-[#BF5AF2] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      JSON 结构化报告
                    </div>
                    <div className="text-[10.5px] text-[#86868B]">完整指标摘要与原始采样序列</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = exportMonitorReportCsv({
                      run,
                      profile,
                      stats,
                      samples: visibleSamples,
                      windowSec,
                      isLive,
                    });
                    setExportOpen(false);
                    notify(`已导出 CSV 数据 ${name}`, 'success');
                  }}
                  className="w-full flex items-start gap-2.5 px-3 py-2 rounded-[11px] text-left hover:bg-black/[0.045] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#248A3D] dark:text-[#30D158] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      CSV 采样明细表
                    </div>
                    <div className="text-[10.5px] text-[#86868B]">UTF-8 编码，兼容 Excel / Numbers</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? '收起监控面板' : '展开监控面板'}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-medium border border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white transition-colors"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? '收起' : '展开'}
          </button>
        </div>
      </div>

      {/* Collapsed KPI Summary Strip */}
      {!expanded ? (
        <SpotlightFrame className="px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4 text-[12px] font-mono-num">
            <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
              CPU <strong className="text-[#1D1D1F] dark:text-[#F5F5F7] ml-1">{latest?.cpu.toFixed(1) ?? '--'}%</strong>
            </span>
            <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
              GPU <strong className="text-[#1D1D1F] dark:text-[#F5F5F7] ml-1">{latest?.gpu.toFixed(1) ?? '--'}%</strong>
            </span>
            <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
              峰值力矩 <strong className="text-[#1D1D1F] dark:text-[#F5F5F7] ml-1">{stats.peakTorque} Nm</strong>
            </span>
            <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
              P50 延迟 <strong className="text-[#1D1D1F] dark:text-[#F5F5F7] ml-1">{latest?.latencyP50.toFixed(2) ?? '--'} ms</strong>
            </span>
            <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
              超阈尖峰{' '}
              <strong
                className={`ml-1 ${
                  stats.slaBreaches > 0 ? 'text-[#D70015] dark:text-[#FF453A]' : 'text-[#248A3D] dark:text-[#30D158]'
                }`}
              >
                {stats.slaBreaches} 次
              </strong>
            </span>
          </div>
        </SpotlightFrame>
      ) : (
      <>
      {/* Top Row: D3 CPU/GPU + D3 Torque Curves */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Card 1: CPU / GPU Utilization */}
        <SpotlightFrame className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                <Cpu className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                CPU / GPU 使用率
              </div>
              <div className="text-[11px] text-[#86868B] mt-0.5">
                均值 CPU {stats.avgCpu}% · GPU {stats.avgGpu}%
              </div>
            </div>
            <div className="flex items-center gap-4 font-mono-num">
              <div className="text-right">
                <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93] flex items-center justify-end gap-1">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: isLight ? '#0071E3' : '#0A84FF' }}
                  />
                  CPU
                </div>
                <div className="text-[19px] font-semibold leading-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {latest ? latest.cpu.toFixed(1) : '--'}
                  <span className="text-[11px] font-normal text-[#86868B] ml-0.5">%</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93] flex items-center justify-end gap-1">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: isLight ? '#5E5CE6' : '#BF5AF2' }}
                  />
                  GPU
                </div>
                <div className="text-[19px] font-semibold leading-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {latest ? latest.gpu.toFixed(1) : '--'}
                  <span className="text-[11px] font-normal text-[#86868B] ml-0.5">%</span>
                </div>
              </div>
            </div>
          </div>

          <CpuGpuD3Chart data={visibleSamples} isLight={isLight} />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.07] text-[11px] text-[#6E6E73] dark:text-[#8E8E93] font-mono-num">
            <span>
              系统内存 {latest?.ramGb ?? '--'} / {profile.ramTotalGb} GB
            </span>
            <span>
              显存 {latest?.vramGb ?? '--'} / {profile.vramTotalGb} GB
            </span>
            <span className="inline-flex items-center gap-1">
              <Thermometer className="w-3.5 h-3.5" />
              {latest?.tempC ?? '--'} °C
            </span>
          </div>
        </SpotlightFrame>

        {/* Card 2: Joint Torque Curves */}
        <SpotlightFrame className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                <Zap className="w-4 h-4 text-[#5E5CE6] dark:text-[#BF5AF2]" />
                关节力矩曲线
              </div>
              <div className="text-[11px] text-[#86868B] mt-0.5">
                窗口峰值 {stats.peakTorque} Nm（{stats.peakTorqueLabel}）
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {JOINT_ORDER.map((key) => {
                const meta = JOINT_META[key];
                const active = activeJoints[key];
                const color = isLight ? meta.colorLight : meta.colorDark;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleJoint(key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all border ${
                      active
                        ? 'border-black/[0.1] dark:border-white/[0.16] bg-black/[0.04] dark:bg-white/[0.09] text-[#1D1D1F] dark:text-[#F5F5F7]'
                        : 'border-transparent bg-transparent text-[#86868B] opacity-55 hover:opacity-90'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                    {meta.short}
                  </button>
                );
              })}
            </div>
          </div>

          <TorqueD3Chart data={visibleSamples} activeJoints={activeJoints} isLight={isLight} />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.07] text-[11px] text-[#6E6E73] dark:text-[#8E8E93] font-mono-num">
            {JOINT_ORDER.map((key) => {
              const meta = JOINT_META[key];
              const v = latest?.torques[key] ?? 0;
              return (
                <span key={key} className={activeJoints[key] ? 'opacity-100' : 'opacity-40'}>
                  {meta.short} {v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)} Nm
                </span>
              );
            })}
          </div>
        </SpotlightFrame>
      </div>

      {/* Bottom Row: Full-Width D3 Joint Response Latency (Time-Series + Per-Joint Breakdown) */}
      <SpotlightFrame className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              <Gauge className="w-4 h-4 text-[#248A3D] dark:text-[#30D158]" />
              关节响应延迟与抖动分布
            </div>
            <div className="text-[11px] text-[#86868B] mt-0.5">
              P50 / P95 分位带与瞬时尖峰 · SLA 目标 {profile.slaMs.toFixed(1)} ms
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-mono-num">
            <div className="text-right">
              <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93]">当前 P50</div>
              <div className="text-[17px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {latest ? latest.latencyP50.toFixed(2) : '--'}
                <span className="text-[10.5px] font-normal text-[#86868B] ml-0.5">ms</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93]">窗口均值 P95</div>
              <div className="text-[17px] font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                {stats.avgP95.toFixed(2)}
                <span className="text-[10.5px] font-normal text-[#86868B] ml-0.5">ms</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-[#6E6E73] dark:text-[#8E8E93]">超阈尖峰</div>
              <div
                className={`text-[17px] font-semibold ${
                  stats.slaBreaches > 0 ? 'text-[#D70015] dark:text-[#FF453A]' : 'text-[#248A3D] dark:text-[#30D158]'
                }`}
              >
                {stats.slaBreaches}
                <span className="text-[10.5px] font-normal text-[#86868B] ml-0.5">次</span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7">
            <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#8E8E93] mb-1.5 flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-[2px] rounded-full"
                  style={{ backgroundColor: isLight ? '#248A3D' : '#30D158' }}
                />
                P50 中位延迟
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-[2px] rounded-full"
                  style={{ backgroundColor: isLight ? '#0071E3' : '#0A84FF' }}
                />
                P95 分位延迟
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: isLight ? '#D70015' : '#FF453A' }}
                />
                超阈峰值
              </span>
            </div>
            <LatencyTrendD3Chart data={visibleSamples} slaMs={profile.slaMs} isLight={isLight} />
          </div>

          <div className="lg:col-span-5 lg:border-l lg:pl-6 border-black/[0.06] dark:border-white/[0.07]">
            <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#8E8E93] mb-1.5 flex items-center justify-between">
              <span>各关节当前响应延迟</span>
              <span className="font-mono-num text-[10px]">悬停查看抖动</span>
            </div>
            <JointLatencyBarsD3
              joints={latest?.jointLatencies ?? []}
              slaMs={profile.slaMs}
              isLight={isLight}
            />
          </div>
        </div>
      </SpotlightFrame>
      </>
      )}
    </section>
  );
};
