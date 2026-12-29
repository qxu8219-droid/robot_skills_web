import React, { useId } from 'react';
import { useApp } from '../store/AppContext';
import { RouteState, SamplePoint } from '../types/domain';

/* 1. Pure Apple Bento Elevated Surface (clean continuous corners, whisper hairline, zero gimmicks) */
export const SpotlightFrame: React.FC<{
  children: React.ReactNode;
  className?: string;
  chamfer?: boolean;
  accent?: 'cyan' | 'blue' | 'emerald' | 'amber' | 'rose';
}> = ({ children, className = '', chamfer = false }) => {
  return (
    <div
      className={`${
        chamfer ? 'rounded-[24px]' : 'rounded-[20px]'
      } glass-panel relative overflow-hidden transition-shadow duration-200 hover:shadow-[var(--apple-shadow-hover)] ${className}`}
    >
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};

/* 2. Apple Watch Activity-style Crisp Ring Metric */
export const MetricRing: React.FC<{
  label: string;
  value: string;
  unit?: string;
  percent: number; // 0-100
  color?: string;
  sublabel?: string;
}> = ({ label, value, unit, percent, color = '#0071E3', sublabel }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const r = 21;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circ - (clamped / 100) * circ;

  // Harmonize legacy cyan hexes into Apple palette
  const resolvedColor =
    color === '#22D3EE'
      ? isLight
        ? '#0071E3'
        : '#0A84FF'
      : color === '#60A5FA'
      ? isLight
        ? '#5E5CE6'
        : '#64D2FF'
      : color === '#A78BFA'
      ? isLight
        ? '#AF52DE'
        : '#BF5AF2'
      : color === '#34D399'
      ? isLight
        ? '#248A3D'
        : '#30D158'
      : color;

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-12 h-12 shrink-0">
        <svg viewBox="0 0 52 52" className="w-full h-full -rotate-90">
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke={resolvedColor}
            strokeOpacity={isLight ? 0.14 : 0.2}
            strokeWidth="4.5"
          />
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke={resolvedColor}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-all duration-700"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono-num text-[10px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
          {Math.round(clamped)}%
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#8E8E93]">{label}</div>
        <div className="font-mono-num leading-tight mt-0.5 flex items-baseline gap-1">
          <span className="text-[22px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">{value}</span>
          {unit && <span className="text-[11px] text-[#86868B]">{unit}</span>}
        </div>
        {sublabel && <div className="text-[10px] text-[#86868B] dark:text-[#6E6E73] mt-0.5 truncate">{sublabel}</div>}
      </div>
    </div>
  );
};

/* 3. Keynote-style Minimal Bidirectional Closed-Loop Diagram */
export const BidirectionalLoopMap: React.FC<{
  onNavigate: (next: RouteState) => void;
  libuipcOnline: boolean;
}> = ({ onNavigate, libuipcOnline }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const nodeBg = isLight ? '#F5F5F7' : '#2C2C2E';
  const nodeStroke = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)';
  const accent = isLight ? '#0071E3' : '#0A84FF';
  const titleFill = isLight ? '#1D1D1F' : '#F5F5F7';
  const subFill = isLight ? '#6E6E73' : '#A1A1A6';

  return (
    <div className="h-full flex flex-col justify-between p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            双向闭环工作流
          </h2>
          <p className="text-[12px] text-[#6E6E73] dark:text-[#8E8E93] mt-0.5">
            点击任意环节直达对应工作区
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full ${
            libuipcOnline
              ? 'bg-[#34C759]/12 text-[#1A7F37] dark:text-[#30D158]'
              : 'bg-[#FF3B30]/12 text-[#C92A2A] dark:text-[#FF6961]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${libuipcOnline ? 'bg-[#34C759]' : 'bg-[#FF3B30]'}`}
          />
          {libuipcOnline ? 'libuipc 就绪' : 'libuipc 缺失'}
        </span>
      </div>

      {/* Serene Minimal Loop Schematic */}
      <div className="relative my-5 flex-1 flex items-center justify-center min-h-[200px]">
        <svg viewBox="0 0 380 206" className="w-full h-full max-w-[400px]">
          <rect
            x="64"
            y="42"
            width="252"
            height="122"
            rx="30"
            fill="none"
            stroke={isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)'}
            strokeWidth="1.5"
          />
          <rect
            x="64"
            y="42"
            width="252"
            height="122"
            rx="30"
            fill="none"
            stroke={accent}
            strokeOpacity="0.65"
            strokeWidth="1.8"
            strokeDasharray="8 16"
            className="animate-flow-dash"
          />

          {/* Center hub */}
          <circle
            cx="190"
            cy="103"
            r="30"
            fill={isLight ? '#FFFFFF' : '#1C1C1E'}
            stroke={isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)'}
          />
          <text x="190" y="100" textAnchor="middle" fill={titleFill} fontSize="10" fontWeight="600">
            R1 Pro
          </text>
          <text
            x="190"
            y="114"
            textAnchor="middle"
            fill={accent}
            fontSize="8.5"
            fontFamily="SF Mono, JetBrains Mono, monospace"
          >
            Sim ↔ Real
          </text>

          {/* 4 clean rounded cards */}
          {[
            { x: 10, y: 16, title: '真机与只读采集', sub: 'R1 Pro · 传感器', page: 'targets' as const, warn: false },
            { x: 248, y: 16, title: '轨迹映射检查', sub: '归一化 · 消歧', page: 'data' as const, warn: false },
            { x: 248, y: 142, title: '仿真物理重算', sub: 'Isaac + libuipc', page: 'workbench' as const, warn: !libuipcOnline },
            { x: 10, y: 142, title: '实验复盘与对比', sub: '标注 · 反向回放', page: 'runs' as const, warn: false },
          ].map((item) => (
            <g
              key={item.page}
              onClick={() => onNavigate({ page: item.page })}
              className="cursor-pointer group"
            >
              <rect
                x={item.x}
                y={item.y}
                width="122"
                height="48"
                rx="14"
                fill={nodeBg}
                stroke={item.warn ? (isLight ? '#E03131' : '#FF453A') : nodeStroke}
                strokeWidth="1"
                className="transition-opacity group-hover:opacity-80"
              />
              <text
                x={item.x + 61}
                y={item.y + 21}
                textAnchor="middle"
                fill={titleFill}
                fontSize="11"
                fontWeight="600"
              >
                {item.title}
              </text>
              <text
                x={item.x + 61}
                y={item.y + 36}
                textAnchor="middle"
                fill={item.warn ? (isLight ? '#C92A2A' : '#FF6961') : subFill}
                fontSize="9.5"
              >
                {item.sub}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#6E6E73] dark:text-[#8E8E93] border-t border-black/[0.06] dark:border-white/[0.08] pt-3">
        <span>真机实测复现至仿真</span>
        <span className="text-[#0071E3] dark:text-[#0A84FF] font-mono">⇌</span>
        <span>仿真指令安全下发真机</span>
      </div>
    </div>
  );
};

/* 4. Apple Health-style Minimal Inline Sparkline */
export const MiniSparkline: React.FC<{
  samples: SamplePoint[];
  channel: string;
  color?: string;
  height?: number;
}> = ({ samples, channel, color = '#0071E3', height = 40 }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const reactId = useId();
  const vals = samples.map((s) => s.values[channel] ?? null);
  const valid = vals.filter((v): v is number => v !== null);
  if (valid.length < 2) return null;

  const strokeColor =
    color === '#22D3EE'
      ? isLight
        ? '#0071E3'
        : '#0A84FF'
      : color === '#34D399'
      ? isLight
        ? '#248A3D'
        : '#30D158'
      : color;

  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const span = Math.max(0.001, max - min);
  const w = 180;

  let path = '';
  let started = false;
  vals.forEach((v, i) => {
    if (v === null) {
      started = false;
      return;
    }
    const x = (i / Math.max(1, vals.length - 1)) * w;
    const y = height - 4 - ((v - min) / span) * (height - 8);
    path += `${started ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    started = true;
  });

  const gradId = `spark_${reactId.replace(/:/g, '')}_${channel}`;

  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full" style={{ height }}>
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path} L${w},${height} L0,${height} Z`} fill={`url(#${gradId})`} />
      <path d={path} fill="none" stroke={strokeColor} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/* 5. Clean Apple Instrument Joint Arc Dial */
export const JointAngleDial: React.FC<{
  label: string;
  value: number | null;
  min: number;
  max: number;
  unit: string;
  color?: string;
}> = ({ label, value, min, max, unit, color = '#0071E3' }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const r = 24;
  const halfCirc = Math.PI * r;
  const norm = value === null ? 0 : Math.max(0, Math.min(1, (value - min) / Math.max(0.001, max - min)));
  const offset = halfCirc - norm * halfCirc;

  const dialColor =
    color === '#22D3EE'
      ? isLight
        ? '#0071E3'
        : '#0A84FF'
      : color === '#60A5FA'
      ? '#5E5CE6'
      : color === '#34D399'
      ? isLight
        ? '#248A3D'
        : '#30D158'
      : color === '#FBBF24'
      ? '#FF9500'
      : color === '#FB7185'
      ? '#FF3B30'
      : color;

  return (
    <div className="flex flex-col items-center p-3 rounded-[14px] bg-[#F5F5F7] dark:bg-[#2C2C2E]/60 border border-black/[0.04] dark:border-white/[0.06]">
      <svg viewBox="0 0 64 38" className="w-16 h-9 overflow-visible">
        <path
          d="M 8 34 A 24 24 0 0 1 56 34"
          fill="none"
          stroke={isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)'}
          strokeWidth="5"
          strokeLinecap="round"
        />
        {value !== null && (
          <path
            d="M 8 34 A 24 24 0 0 1 56 34"
            fill="none"
            stroke={dialColor}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={halfCirc}
            strokeDashoffset={offset}
            className="transition-all duration-150"
          />
        )}
      </svg>
      <div className="font-mono-num text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] -mt-0.5">
        {value === null ? '—' : value.toFixed(3)}
        <span className="text-[10px] text-[#86868B] ml-0.5">{unit}</span>
      </div>
      <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] mt-0.5 truncate max-w-full">{label}</div>
    </div>
  );
};

/* 6. Monochromatic Apple Hardware Schematic: Chassis Isolation */
export const ChassisIsolationDiagram: React.FC<{ writeParts: string[] }> = ({ writeParts }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const hasRightArm = writeParts.includes('right_arm');
  const hasGripper = writeParts.includes('right_gripper');
  const hasCloth = writeParts.includes('cloth_mesh');
  const activeStroke = isLight ? '#0071E3' : '#0A84FF';
  const inactiveStroke = isLight ? '#C7C7CC' : '#48484A';

  return (
    <div className="rounded-[14px] bg-[#F5F5F7] dark:bg-[#2C2C2E]/60 border border-black/[0.05] dark:border-white/[0.07] p-3.5 flex items-center justify-between gap-4">
      <svg viewBox="0 0 150 96" className="w-36 h-22 shrink-0">
        <rect
          x="44"
          y="42"
          width="62"
          height="42"
          rx="11"
          fill={isLight ? '#E5E5EA' : '#3A3A3C'}
          stroke={isLight ? '#C7C7CC' : '#636366'}
          strokeDasharray="3 2"
        />
        <text
          x="75"
          y="67"
          textAnchor="middle"
          fill={isLight ? '#6E6E73' : '#A1A1A6'}
          fontSize="8.5"
          fontWeight="500"
        >
          底盘隔离
        </text>

        <path
          d="M 44 50 L 22 36 L 16 18"
          fill="none"
          stroke={inactiveStroke}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x="20" y="12" textAnchor="middle" fill={isLight ? '#6E6E73' : '#8E8E93'} fontSize="7.5">
          左臂只读
        </text>

        <path
          d="M 106 50 L 126 36 L 126 20"
          fill="none"
          stroke={hasRightArm ? activeStroke : inactiveStroke}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="106" cy="50" r="3.5" fill={hasRightArm ? activeStroke : '#8E8E93'} />

        <rect
          x="118"
          y="9"
          width="16"
          height="11"
          rx="3"
          fill={hasGripper ? activeStroke : 'transparent'}
          fillOpacity={hasGripper ? 0.2 : 1}
          stroke={hasGripper ? activeStroke : '#8E8E93'}
        />
        {hasCloth && (
          <circle cx="126" cy="5" r="4" fill="#5E5CE6" fillOpacity="0.35" stroke="#5E5CE6" />
        )}
      </svg>

      <div className="flex-1 space-y-1 text-[11px]">
        <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">写入隔离校验</div>
        <div className={hasRightArm ? 'text-[#0071E3] dark:text-[#409CFF]' : 'text-[#86868B]'}>
          {hasRightArm ? '● 右臂：允许写入' : '○ 右臂：未授权'}
        </div>
        <div className={hasGripper ? 'text-[#0071E3] dark:text-[#409CFF]' : 'text-[#86868B]'}>
          {hasGripper ? '● 右爪：允许写入' : '○ 右爪：未授权'}
        </div>
        <div className="text-[#1A7F37] dark:text-[#30D158]">✓ 底盘与左臂：已隔离</div>
      </div>
    </div>
  );
};

/* 7. Xcode / Shortcuts-style Clean Workflow Pipeline Nodes */
export const SimPipelineGraph: React.FC<{
  nodes: {
    id: string;
    label: string;
    sub: string;
    status: 'ok' | 'running' | 'failed' | 'reused' | 'skipped' | 'offline';
  }[];
}> = ({ nodes }) => {
  const { theme } = useApp();
  const isLight = theme === 'light';

  const statusStyles = {
    ok: {
      border: isLight ? 'rgba(52,199,89,0.4)' : 'rgba(48,209,88,0.45)',
      text: 'text-[#1A7F37] dark:text-[#30D158]',
      dot: 'bg-[#34C759]',
      label: '就绪 / 完成',
    },
    running: {
      border: isLight ? 'rgba(0,113,227,0.45)' : 'rgba(10,132,255,0.55)',
      text: 'text-[#0071E3] dark:text-[#409CFF]',
      dot: 'bg-[#0071E3] dark:bg-[#0A84FF] animate-pulse',
      label: '求解中',
    },
    reused: {
      border: isLight ? 'rgba(94,92,230,0.4)' : 'rgba(94,92,230,0.5)',
      text: 'text-[#5E5CE6] dark:text-[#7D7AFF]',
      dot: 'bg-[#5E5CE6]',
      label: '复用上游',
    },
    failed: {
      border: isLight ? 'rgba(255,59,48,0.45)' : 'rgba(255,69,58,0.55)',
      text: 'text-[#C92A2A] dark:text-[#FF6961]',
      dot: 'bg-[#FF3B30]',
      label: '失败',
    },
    offline: {
      border: isLight ? 'rgba(255,59,48,0.45)' : 'rgba(255,69,58,0.55)',
      text: 'text-[#C92A2A] dark:text-[#FF6961]',
      dot: 'bg-[#FF3B30]',
      label: '离线 / 缺失',
    },
    skipped: {
      border: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)',
      text: 'text-[#86868B]',
      dot: 'bg-[#8E8E93]',
      label: '跳过',
    },
  };

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 overflow-x-auto pb-1">
      {nodes.map((node, idx) => {
        const st = statusStyles[node.status];
        return (
          <React.Fragment key={node.id}>
            <div
              className="flex-1 min-w-[150px] rounded-[14px] p-3.5 bg-[#F5F5F7] dark:bg-[#2C2C2E]/70 border transition-colors"
              style={{ borderColor: st.border }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                  {node.label}
                </span>
                <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
              </div>
              <div className="text-[11px] font-mono text-[#6E6E73] dark:text-[#A1A1A6] mt-1 truncate">
                {node.sub}
              </div>
              <div className={`text-[10px] mt-1.5 font-medium ${st.text}`}>{st.label}</div>
            </div>
            {idx < nodes.length - 1 && (
              <div className="hidden sm:flex items-center justify-center shrink-0 w-6 text-[#8E8E93]">
                <svg viewBox="0 0 24 12" className="w-6 h-3">
                  <line
                    x1="0"
                    y1="6"
                    x2="19"
                    y2="6"
                    stroke={
                      node.status === 'failed' || node.status === 'offline'
                        ? '#FF3B30'
                        : isLight
                        ? '#0071E3'
                        : '#0A84FF'
                    }
                    strokeOpacity="0.6"
                    strokeWidth="1.8"
                    strokeDasharray="3 4"
                    className={node.status === 'failed' || node.status === 'offline' ? '' : 'animate-flow-dash'}
                  />
                  <polygon
                    points="18,2.5 24,6 18,9.5"
                    fill={
                      node.status === 'failed' || node.status === 'offline'
                        ? '#FF3B30'
                        : isLight
                        ? '#0071E3'
                        : '#0A84FF'
                    }
                  />
                </svg>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
