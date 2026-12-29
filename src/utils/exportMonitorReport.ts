import { RunRecord } from '../types/domain';

export type ExportJointKey = 'shoulder' | 'elbow' | 'wrist' | 'gripper';

export interface ExportJointLatencyItem {
  id: string;
  label: string;
  latencyMs: number;
  jitterMs: number;
  limitMs: number;
}

export interface ExportHardwareSample {
  t: number;
  label: string;
  cpu: number;
  gpu: number;
  ramGb: number;
  vramGb: number;
  tempC: number;
  torques: Record<ExportJointKey, number>;
  latencyP50: number;
  latencyP95: number;
  latencyMax: number;
  jointLatencies: ExportJointLatencyItem[];
}

export interface ExportHardwareProfile {
  specLabel: string;
  ramTotalGb: number;
  vramTotalGb: number;
  slaMs: number;
}

export interface ExportHardwareStats {
  avgCpu: number;
  avgGpu: number;
  peakTorque: number;
  peakTorqueLabel: string;
  slaBreaches: number;
  avgP95: number;
}

interface ReportPayload {
  run: RunRecord;
  profile: ExportHardwareProfile;
  stats: ExportHardwareStats;
  samples: ExportHardwareSample[];
  windowSec: number;
  isLive: boolean;
}

const JOINT_REPORT_META: Record<ExportJointKey, { label: string; ratedNm: number; color: string }> = {
  shoulder: { label: '右肩横滚', ratedNm: 28, color: '#0071E3' },
  elbow: { label: '右肘俯仰', ratedNm: 22, color: '#5E5CE6' },
  wrist: { label: '右腕俯仰', ratedNm: 10, color: '#248A3D' },
  gripper: { label: '右爪夹持', ratedNm: 8, color: '#C96400' },
};

const JOINT_KEYS: ExportJointKey[] = ['shoulder', 'elbow', 'wrist', 'gripper'];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function timestampSlug(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function buildLinePath(
  samples: ExportHardwareSample[],
  getValue: (s: ExportHardwareSample) => number,
  yMin: number,
  yMax: number,
  w: number,
  h: number
): string {
  if (samples.length === 0) return '';
  const xDen = Math.max(1, samples.length - 1);
  const ySpan = Math.max(0.001, yMax - yMin);
  return samples
    .map((s, i) => {
      const x = (i / xDen) * w;
      const y = h - ((getValue(s) - yMin) / ySpan) * h;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(0, Math.min(h, y)).toFixed(1)}`;
    })
    .join(' ');
}

function buildCpuGpuSvg(samples: ExportHardwareSample[]): string {
  const w = 680;
  const h = 156;
  const cpuLine = buildLinePath(samples, (s) => s.cpu, 0, 100, w, h);
  const gpuLine = buildLinePath(samples, (s) => s.gpu, 0, 100, w, h);
  const cpuArea = `${cpuLine} L${w},${h} L0,${h} Z`;
  const gpuArea = `${gpuLine} L${w},${h} L0,${h} Z`;
  return `
  <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">
    <defs>
      <linearGradient id="cgCpu" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0071E3" stop-opacity="0.22"/><stop offset="100%" stop-color="#0071E3" stop-opacity="0.01"/></linearGradient>
      <linearGradient id="cgGpu" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#5E5CE6" stop-opacity="0.18"/><stop offset="100%" stop-color="#5E5CE6" stop-opacity="0.01"/></linearGradient>
    </defs>
    ${[0, 25, 50, 75, 100].map((v) => {
      const y = h - (v / 100) * h;
      return `<line x1="0" y1="${y.toFixed(1)}" x2="${w}" y2="${y.toFixed(1)}" stroke="#E5E5EA" stroke-dasharray="${v === 0 ? '' : '3,3'}"/>`;
    }).join('')}
    <path d="${gpuArea}" fill="url(#cgGpu)"/>
    <path d="${cpuArea}" fill="url(#cgCpu)"/>
    <path d="${gpuLine}" fill="none" stroke="#5E5CE6" stroke-width="2"/>
    <path d="${cpuLine}" fill="none" stroke="#0071E3" stroke-width="2.2"/>
  </svg>`;
}

function buildTorqueSvg(samples: ExportHardwareSample[]): string {
  const w = 680;
  const h = 156;
  const maxAbs = Math.max(
    12,
    Math.ceil(
      (Math.max(
        ...samples.flatMap((s) => JOINT_KEYS.map((k) => Math.abs(s.torques[k])))
      ) * 1.15) / 4
    ) * 4
  );
  const paths = JOINT_KEYS.map((k) => {
    const d = buildLinePath(samples, (s) => s.torques[k], -maxAbs, maxAbs, w, h);
    return `<path d="${d}" fill="none" stroke="${JOINT_REPORT_META[k].color}" stroke-width="2"/>`;
  }).join('');
  return `
  <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">
    <line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="#C7C7CC" stroke-width="1"/>
    <line x1="0" y1="0" x2="${w}" y2="0" stroke="#E5E5EA" stroke-dasharray="3,3"/>
    <line x1="0" y1="${h}" x2="${w}" y2="${h}" stroke="#E5E5EA" stroke-dasharray="3,3"/>
    ${paths}
  </svg>`;
}

function buildLatencySvg(samples: ExportHardwareSample[], slaMs: number): string {
  const w = 680;
  const h = 156;
  const maxVal = Math.max(
    slaMs * 1.35,
    Math.ceil((Math.max(...samples.map((s) => s.latencyMax)) * 1.15) / 2) * 2
  );
  const p50 = buildLinePath(samples, (s) => s.latencyP50, 0, maxVal, w, h);
  const p95 = buildLinePath(samples, (s) => s.latencyP95, 0, maxVal, w, h);
  const slaY = h - (slaMs / maxVal) * h;
  const spikes = samples
    .map((s, i) => {
      if (s.latencyMax <= slaMs) return '';
      const x = (i / Math.max(1, samples.length - 1)) * w;
      const y = h - (s.latencyMax / maxVal) * h;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="#D70015"/>`;
    })
    .join('');
  return `
  <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">
    <line x1="0" y1="${h}" x2="${w}" y2="${h}" stroke="#E5E5EA"/>
    <line x1="0" y1="${slaY.toFixed(1)}" x2="${w}" y2="${slaY.toFixed(1)}" stroke="#D70015" stroke-dasharray="5,4" stroke-opacity="0.7"/>
    <path d="${p95}" fill="none" stroke="#0071E3" stroke-width="2"/>
    <path d="${p50}" fill="none" stroke="#248A3D" stroke-width="2"/>
    ${spikes}
  </svg>`;
}

export function exportMonitorReportHtml(payload: ReportPayload): string {
  const { run, profile, stats, samples, windowSec, isLive } = payload;
  const exportedAt = new Date().toLocaleString('zh-CN', { hour12: false });
  const latest = samples[samples.length - 1];
  const fileName = `${run.id}_hardware_report_${timestampSlug()}.html`;

  const torqueRows = JOINT_KEYS.map((k) => {
    const meta = JOINT_REPORT_META[k];
    const values = samples.map((s) => s.torques[k]);
    const meanAbs = values.reduce((a, b) => a + Math.abs(b), 0) / Math.max(1, values.length);
    const peakAbs = Math.max(...values.map((v) => Math.abs(v)), 0);
    const loadPct = Math.round((peakAbs / meta.ratedNm) * 100);
    return `
      <tr>
        <td><span style="display:inline-block;width:8px;height:8px;border-radius:99px;background:${meta.color};margin-right:8px"></span>${meta.label}</td>
        <td class="num">${meanAbs.toFixed(2)} Nm</td>
        <td class="num">${peakAbs.toFixed(2)} Nm</td>
        <td class="num">±${meta.ratedNm} Nm</td>
        <td class="num" style="color:${loadPct >= 80 ? '#D70015' : '#1D1D1F'};font-weight:${loadPct >= 80 ? '600' : '500'}">${loadPct}%</td>
      </tr>`;
  }).join('');

  const latencyRows = (latest?.jointLatencies ?? [])
    .map((j) => {
      const statusText = j.latencyMs > profile.slaMs ? '超阈' : j.latencyMs > profile.slaMs * 0.8 ? '偏高' : '正常';
      const statusColor = j.latencyMs > profile.slaMs ? '#D70015' : j.latencyMs > profile.slaMs * 0.8 ? '#B25000' : '#1A7F37';
      return `
      <tr>
        <td>${escapeHtml(j.label)}</td>
        <td class="num">${j.latencyMs.toFixed(2)} ms</td>
        <td class="num">±${j.jitterMs.toFixed(2)} ms</td>
        <td class="num">${profile.slaMs.toFixed(1)} ms</td>
        <td style="color:${statusColor};font-weight:600">${statusText}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>硬件性能监控报告 · ${escapeHtml(run.id)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
      background: #F5F5F7;
      color: #1D1D1F;
      margin: 0;
      padding: 36px 24px;
      line-height: 1.5;
    }
    .page { max-width: 960px; margin: 0 auto; }
    .header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
      margin-bottom: 24px; flex-wrap: wrap;
    }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    .meta { color: #6E6E73; font-size: 13px; margin-top: 6px; }
    .print-btn {
      background: #0071E3; color: #fff; border: none; border-radius: 99px;
      padding: 9px 18px; font-size: 13px; font-weight: 500; cursor: pointer;
    }
    .kpis {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px;
      margin-bottom: 20px;
    }
    .card {
      background: #fff; border: 1px solid rgba(0,0,0,0.08); border-radius: 18px;
      padding: 18px 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.03);
      margin-bottom: 18px;
    }
    .kpi-label { font-size: 12px; color: #6E6E73; }
    .kpi-val { font-size: 24px; font-weight: 600; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 11px; color: #86868B; margin-top: 2px; }
    h2 { font-size: 15px; margin: 0 0 12px; display: flex; justify-content: space-between; align-items: center; }
    .legend { font-size: 11px; color: #6E6E73; font-weight: 400; display: flex; gap: 14px; flex-wrap: wrap; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 9px 10px; border-bottom: 1px solid rgba(0,0,0,0.06); text-align: left; }
    th { color: #6E6E73; font-weight: 500; font-size: 11.5px; }
    .num { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .footer { text-align: center; font-size: 11px; color: #86868B; margin-top: 24px; }
    @media print {
      body { background: #fff; padding: 0; }
      .print-btn { display: none; }
      .card { box-shadow: none; break-inside: avoid; }
    }
    @media (max-width: 720px) {
      .kpis { grid-template-columns: repeat(2, 1fr); }
      .grid2 { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div>
        <h1>硬件性能监控报告</h1>
        <div class="meta">
          运行编号：<strong>${escapeHtml(run.id)}</strong> · ${escapeHtml(profile.specLabel)} · 窗口 ${windowSec}s（${samples.length} 帧）<br/>
          导出时间：${escapeHtml(exportedAt)} · 采集状态：${isLive ? '实时采样中' : '已暂停快照'}
        </div>
      </div>
      <button class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button>
    </div>

    <div class="kpis">
      <div class="card" style="margin:0">
        <div class="kpi-label">平均 CPU / GPU</div>
        <div class="kpi-val">${stats.avgCpu}% <span style="font-size:15px;color:#86868B">/ ${stats.avgGpu}%</span></div>
        <div class="kpi-sub">温度 ${latest?.tempC ?? '--'} °C</div>
      </div>
      <div class="card" style="margin:0">
        <div class="kpi-label">峰值关节力矩</div>
        <div class="kpi-val">${stats.peakTorque} <span style="font-size:13px;color:#86868B">Nm</span></div>
        <div class="kpi-sub">峰值来源：${escapeHtml(stats.peakTorqueLabel)}</div>
      </div>
      <div class="card" style="margin:0">
        <div class="kpi-label">窗口平均 P95 延迟</div>
        <div class="kpi-val">${stats.avgP95.toFixed(2)} <span style="font-size:13px;color:#86868B">ms</span></div>
        <div class="kpi-sub">SLA 目标 ${profile.slaMs.toFixed(1)} ms</div>
      </div>
      <div class="card" style="margin:0">
        <div class="kpi-label">超阈尖峰次数</div>
        <div class="kpi-val" style="color:${stats.slaBreaches > 0 ? '#D70015' : '#1A7F37'}">${stats.slaBreaches} <span style="font-size:13px;color:#86868B">次</span></div>
        <div class="kpi-sub">显存 ${latest?.vramGb ?? '--'} / ${profile.vramTotalGb} GB</div>
      </div>
    </div>

    <div class="card">
      <h2>
        CPU / GPU 使用率时序（0% – 100%）
        <span class="legend">
          <span><b style="color:#0071E3">●</b> CPU</span>
          <span><b style="color:#5E5CE6">●</b> GPU</span>
        </span>
      </h2>
      ${buildCpuGpuSvg(samples)}
    </div>

    <div class="card">
      <h2>
        多关节力矩曲线（Nm）
        <span class="legend">
          ${JOINT_KEYS.map((k) => `<span><b style="color:${JOINT_REPORT_META[k].color}">●</b> ${JOINT_REPORT_META[k].label}</span>`).join('')}
        </span>
      </h2>
      ${buildTorqueSvg(samples)}
    </div>

    <div class="card">
      <h2>
        关节响应延迟趋势与超阈尖峰（SLA ${profile.slaMs.toFixed(1)} ms）
        <span class="legend">
          <span><b style="color:#248A3D">●</b> P50 中位</span>
          <span><b style="color:#0071E3">●</b> P95 分位</span>
          <span><b style="color:#D70015">●</b> 超阈峰值</span>
        </span>
      </h2>
      ${buildLatencySvg(samples, profile.slaMs)}
    </div>

    <div class="grid2">
      <div class="card">
        <h2>关节力矩汇总</h2>
        <table>
          <thead><tr><th>关节</th><th>平均幅值</th><th>窗口峰值</th><th>额定上限</th><th>峰值负载</th></tr></thead>
          <tbody>${torqueRows}</tbody>
        </table>
      </div>
      <div class="card">
        <h2>各关节响应延迟快照</h2>
        <table>
          <thead><tr><th>关节</th><th>当前延迟</th><th>抖动</th><th>SLA</th><th>状态</th></tr></thead>
          <tbody>${latencyRows}</tbody>
        </table>
      </div>
    </div>

    <div class="footer">Robot Skills · R1 Pro Studio 硬件性能监控报告（本地合成演示环境）</div>
  </div>
</body>
</html>`;

  triggerDownload(html, fileName, 'text/html;charset=utf-8');
  return fileName;
}

export function exportMonitorReportJson(payload: ReportPayload): string {
  const { run, profile, stats, samples, windowSec, isLive } = payload;
  const fileName = `${run.id}_hardware_report_${timestampSlug()}.json`;
  const data = {
    reportType: 'robot_hardware_performance_monitor',
    exportedAt: new Date().toISOString(),
    run: {
      id: run.id,
      status: run.status,
      mode: run.mode ?? null,
      targetAlias: run.targetAlias,
      durationSec: run.durationSec,
    },
    hardwareProfile: profile,
    windowSec,
    isLiveSnapshot: isLive,
    summary: stats,
    latestJointLatencies: samples[samples.length - 1]?.jointLatencies ?? [],
    samples,
  };
  triggerDownload(JSON.stringify(data, null, 2), fileName, 'application/json;charset=utf-8');
  return fileName;
}

export function exportMonitorReportCsv(payload: ReportPayload): string {
  const { run, samples } = payload;
  const fileName = `${run.id}_hardware_telemetry_${timestampSlug()}.csv`;
  const headers = [
    '时间',
    'CPU使用率(%)',
    'GPU使用率(%)',
    '系统内存(GB)',
    '显存(GB)',
    '温度(°C)',
    '右肩横滚力矩(Nm)',
    '右肘俯仰力矩(Nm)',
    '右腕俯仰力矩(Nm)',
    '右爪夹持力矩(Nm)',
    '延迟P50(ms)',
    '延迟P95(ms)',
    '延迟峰值(ms)',
  ];
  const rows = samples.map((s) =>
    [
      s.label,
      s.cpu,
      s.gpu,
      s.ramGb,
      s.vramGb,
      s.tempC,
      s.torques.shoulder,
      s.torques.elbow,
      s.torques.wrist,
      s.torques.gripper,
      s.latencyP50,
      s.latencyP95,
      s.latencyMax,
    ].join(',')
  );
  // Prepend UTF-8 BOM so Chinese headers open cleanly in Excel / Numbers
  const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
  triggerDownload(csv, fileName, 'text/csv;charset=utf-8');
  return fileName;
}
