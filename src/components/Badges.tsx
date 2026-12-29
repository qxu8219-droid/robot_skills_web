import React from 'react';
import { DEVICE_RESULT_LABELS, EFFECT_LABELS, ROLE_LABELS, STATUS_LABELS } from '../data/seed';
import { ArchiveCompleteness, DeviceResult, RunStatus, SourceDomain, TaskEffect, TrackRole } from '../types/domain';

/* Refined Apple HIG semantic status indicators */

export const StatusBadge: React.FC<{ status: RunStatus }> = ({ status }) => {
  const map: Record<RunStatus, { cls: string; glyph: string }> = {
    queued: { cls: 'text-[#6E6E73] dark:text-[#A1A1A6]', glyph: '○' },
    running: { cls: 'text-[#0071E3] dark:text-[#409CFF]', glyph: '●' },
    finishing: { cls: 'text-[#0071E3] dark:text-[#64D2FF]', glyph: '◑' },
    cancel_requested: { cls: 'text-[#B25000] dark:text-[#FF9F0A]', glyph: '▲' },
    cancelled: { cls: 'text-[#86868B]', glyph: '■' },
    completed: { cls: 'text-[#1A7F37] dark:text-[#30D158]', glyph: '●' },
    failed: { cls: 'text-[#C92A2A] dark:text-[#FF6961]', glyph: '✖' },
    unknown: { cls: 'text-[#B25000] dark:text-[#FF9F0A]', glyph: '?' },
  };
  const info = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${info.cls}`}>
      <span aria-hidden="true" className="text-[10px]">
        {info.glyph}
      </span>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
};

export const EffectBadge: React.FC<{ effect: TaskEffect }> = ({ effect }) => {
  const map: Record<TaskEffect, string> = {
    success: 'text-[#1A7F37] dark:text-[#30D158]',
    failure: 'text-[#C92A2A] dark:text-[#FF6961]',
    unknown: 'text-[#86868B]',
  };
  const glyph: Record<TaskEffect, string> = {
    success: '✓',
    failure: '✕',
    unknown: '—',
  };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${map[effect]}`}>
      <span aria-hidden="true">{glyph[effect]}</span>
      {EFFECT_LABELS[effect] ?? effect}
    </span>
  );
};

export const DeviceResultBadge: React.FC<{ result: DeviceResult }> = ({ result }) => {
  const map: Record<DeviceResult, string> = {
    not_applicable: 'text-[#86868B]',
    pending: 'text-[#6E6E73] dark:text-[#A1A1A6]',
    accepted: 'text-[#0071E3] dark:text-[#409CFF]',
    completed: 'text-[#1A7F37] dark:text-[#30D158]',
    rejected: 'text-[#C92A2A] dark:text-[#FF6961]',
    cancelled: 'text-[#86868B]',
    failed: 'text-[#C92A2A] dark:text-[#FF6961]',
    unknown: 'text-[#B25000] dark:text-[#FF9F0A]',
  };
  return (
    <span className={`inline-flex items-center text-xs whitespace-nowrap ${map[result]}`}>
      {DEVICE_RESULT_LABELS[result] ?? result}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: TrackRole }> = ({ role }) => {
  const map: Record<TrackRole, string> = {
    reference: 'text-[#5E5CE6] bg-[#5E5CE6]/10 dark:text-[#8E8CFF] dark:bg-[#5E5CE6]/20',
    command: 'text-[#0071E3] bg-[#0071E3]/10 dark:text-[#409CFF] dark:bg-[#0A84FF]/18',
    observed: 'text-[#1A7F37] bg-[#34C759]/12 dark:text-[#30D158] dark:bg-[#30D158]/16',
    event: 'text-[#B25000] bg-[#FF9500]/12 dark:text-[#FF9F0A] dark:bg-[#FF9F0A]/16',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full whitespace-nowrap ${map[role]}`}>
      {ROLE_LABELS[role] ?? role}
    </span>
  );
};

export const DomainBadge: React.FC<{ domain: SourceDomain }> = ({ domain }) => {
  const labels: Record<SourceDomain, string> = {
    real: '真机',
    sim: '仿真',
    paper: '论文',
    synthetic: '合成',
    unknown: '未知',
  };
  const map: Record<SourceDomain, string> = {
    real: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
    sim: 'text-[#0071E3] dark:text-[#409CFF]',
    paper: 'text-[#8944AB] dark:text-[#BF5AF2]',
    synthetic: 'text-[#86868B]',
    unknown: 'text-[#86868B]',
  };
  return (
    <span className={`inline-flex items-center text-xs font-medium whitespace-nowrap ${map[domain]}`}>
      {labels[domain]}
    </span>
  );
};

export const CompletenessBadge: React.FC<{ completeness: ArchiveCompleteness }> = ({ completeness }) => {
  const labels: Record<ArchiveCompleteness, string> = {
    pending: '归档中',
    complete: '完整',
    partial: '部分',
    missing: '缺失',
  };
  const map: Record<ArchiveCompleteness, string> = {
    pending: 'text-[#86868B]',
    complete: 'text-[#1A7F37] dark:text-[#30D158]',
    partial: 'text-[#B25000] dark:text-[#FF9F0A]',
    missing: 'text-[#C92A2A] dark:text-[#FF6961]',
  };
  return (
    <span className={`inline-flex items-center text-xs whitespace-nowrap ${map[completeness]}`}>
      {labels[completeness]}
    </span>
  );
};
