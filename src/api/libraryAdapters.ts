import type {
  Episode, ImportRecord, Skill, SkillRevision, SourceDomain, SourceFieldInfo,
  TaskEffect, TaskSemantics, TrackRole,
} from '../types/domain';

// /api/v1 0.4.0. Metadata is open-ended, unlike the resource identifiers and clocks.
interface Metadata {
  source_domain?: string;
  synthetic?: boolean;
  purpose?: string;
  importer_version?: string;
  robot?: { model?: string };
  robot_profile?: unknown;
  tool_profile?: unknown;
  semantics?: unknown;
  skill_revision?: { semantics?: unknown; tool_profile?: unknown; robot_profile?: unknown };
  warnings?: unknown[];
  preview_only?: boolean;
  mesh_index?: { cloth?: unknown };
  frame?: string;
  control_mode?: string;
  parts?: string[];
  origin?: 'computed' | 'reused' | 'imported';
}
interface Track {
  track_id: string;
  role: TrackRole;
  names: string[];
  units: string[];
  count: number;
  start_ns: string;
  end_ns: string;
  metadata: Metadata;
  preview?: { values: (number | null)[] }[];
}
export interface EpisodeView {
  episode_id: string;
  name: string;
  created_ns: string;
  source: string;
  import_id: string | null;
  duration_ns: string;
  metadata: Metadata;
  tracks: Track[];
  lineage: { run_id?: string; origin?: string; parents?: { contact?: { origin?: string } }; importer_version?: string; report?: Record<string, unknown> };
  references: { skill_id: string }[];
}
export interface SampleTrack {
  track_id: string;
  total_count: number;
  names: string[];
  units: string[];
  t_ns: string[];
  values: (number | boolean | null)[][];
  valid: boolean[][];
}
export interface Inspection {
  import_id: string;
  filename: string;
  asset_id: string;
  sidecar_ids: string[];
  importer_id: string | null;
  created_ns: string;
  candidates: string[];
  status: string;
  error: { message?: string } | null;
  inspection: {
    metadata?: Metadata;
    duration_ns?: string;
    selection_required: boolean;
    tracks?: Track[];
    fields?: unknown[];
  } | null;
}
export interface RevisionView {
  revision_id: string;
  skill_id: string;
  episode_id: string | null;
  track_ids: string[];
  environment_revision_id: string | null;
  variant: string;
  number: number;
  parent_revision_id: string | null;
  status: 'published' | 'draft';
  notes: string;
  created_ns: string;
  published_ns: string | null;
  robot_profile: { model?: string };
  tool_profile: Record<string, unknown>;
  required_parts: string[];
  required_capabilities: string[];
  phases: { name: string; note?: string; start_ns: string; end_ns?: string | null }[];
  parameters: Record<string, unknown>;
  semantics: Partial<TaskSemantics>;
}
export interface SkillView {
  skill_id: string;
  name: string;
  tags: string[];
  description: string;
  archived: boolean;
  updated_ns: string;
  latest_run: { run_id: string; created_ns: string; task_result: TaskEffect } | null;
  revisions: RevisionView[];
}
export interface LibraryImport extends ImportRecord {
  candidates: string[];
  rawFields?: unknown[];
}
export interface LibraryEpisode extends Episode {
  report?: Record<string, unknown>;
}

const seconds = (ns: string) => Number(ns) / 1e9;
export const timestamp = (ns: string) => new Date(Number(BigInt(ns) / 1000000n)).toISOString();

function source(meta?: Metadata): SourceDomain {
  if (meta?.synthetic || meta?.source_domain === 'synthetic') return 'synthetic';
  if (meta?.source_domain === 'hardware') return 'real';
  if (meta?.source_domain === 'simulation') return 'sim';
  return 'unknown';
}

function semantics(s: Partial<TaskSemantics> = {}): TaskSemantics {
  return {
    intent: s.intent ?? null, targetObject: s.targetObject ?? null, referenceFrame: s.referenceFrame ?? null,
    leftTcp: s.leftTcp ?? null, rightTcp: s.rightTcp ?? null, graspAnchor: s.graspAnchor ?? null,
    releaseAnchor: s.releaseAnchor ?? null, dataSource: s.dataSource ?? null, confidence: s.confidence ?? 'unknown',
  };
}

export function fromEpisode(e: EpisodeView): LibraryEpisode {
  const meta = e.metadata;
  return {
    id: e.episode_id, title: e.name, domain: source(meta), parser: e.source,
    parserVersion: e.lineage.importer_version ?? meta.importer_version ?? '',
    robotCandidate: meta.robot?.model ?? '', durationSec: seconds(e.duration_ns),
    isSnippet: Boolean(meta.preview_only), createdAt: timestamp(e.created_ns),
    sourceImportId: e.import_id, parentRunId: e.lineage.run_id ?? null, hasModelAsset: false,
    clothDataMode: !meta.mesh_index?.cloth ? 'none' : e.source === 'simulation' &&
      (e.lineage.parents?.contact?.origin ?? e.lineage.origin) === 'computed' ? 'computed_this_run' : 'cached_history',
    tracks: e.tracks.map(t => ({
      id: t.track_id, name: t.track_id, role: t.role,
      domain: source(t.metadata.source_domain ? t.metadata : meta),
      part: t.metadata.parts?.join(' / ') ?? '', unit: [...new Set(t.units)].join(' / '),
      frame: t.metadata.frame ?? '', controlMode: t.metadata.control_mode ?? '',
      sampleRateHz: t.count > 1 && t.end_ns !== t.start_ns
        ? (t.count - 1) / (seconds(t.end_ns) - seconds(t.start_ns)) : 0,
      validRangeSec: [seconds(t.start_ns), seconds(t.end_ns)], channels: t.names, origin: t.metadata.origin,
    })),
    phases: [], semantics: semantics(), samples: [], events: [], notes: meta.purpose ?? '',
    report: e.lineage.report,
    sourceDetails: {
      robot_profile: meta.robot_profile ?? meta.skill_revision?.robot_profile ?? meta.robot,
      tool_profile: meta.tool_profile ?? meta.skill_revision?.tool_profile,
      semantics: meta.semantics ?? meta.skill_revision?.semantics,
    },
  };
}

export function fromRevision(r: RevisionView, episodes: Episode[]): SkillRevision {
  const ep = episodes.find(item => item.id === r.episode_id);
  return {
    id: r.revision_id, skillId: r.skill_id, version: 'v' + r.number, variant: r.variant,
    parentRevisionId: r.parent_revision_id, status: r.status, notes: r.notes,
    createdAt: timestamp(r.created_ns), updatedAt: timestamp(r.published_ns ?? r.created_ns),
    trackIds: r.track_ids, isPreviewSnippet: ep?.isSnippet, episodeId: r.episode_id, environmentRevisionId: r.environment_revision_id ?? '',
    requiredComponents: [], requiredCapabilities: r.required_capabilities, optionalCapabilities: [],
    modelProfile: r.robot_profile.model ?? ep?.robotCandidate ?? '', toolRequirements: [],
    durationSec: ep?.durationSec ?? 0, source: ep?.domain ?? 'unknown',
    phases: r.phases.map((phase, i) => ({
      original: phase, id: String(i), name: phase.name, note: phase.note, startSec: seconds(phase.start_ns), endSec: seconds(phase.end_ns ?? phase.start_ns),
    })),
    parameters: Object.entries(r.parameters).flatMap(([key, value]) =>
      typeof value === 'number' || typeof value === 'string' || value === null
        ? [{ key, label: key, description: '', group: 'plan' as const, unit: '', defaultValue: value }]
        : []),
    semantics: semantics(r.semantics),
    sourceDetails: {
      robot_profile: r.robot_profile, tool_profile: r.tool_profile, semantics: r.semantics,
    },
  };
}

export function fromSkill(s: SkillView, episodes: Episode[]): Skill {
  const revisions = s.revisions.map(row => fromRevision(row, episodes));
  return {
    id: s.skill_id, slug: s.skill_id, name: s.name, description: s.description, tags: s.tags, archived: s.archived,
    compatibleModels: [...new Set(revisions.map(r => r.modelProfile).filter(Boolean))],
    requiredParts: s.revisions[0]?.required_parts ?? [], source: revisions[0]?.source ?? 'unknown',
    activeRevisionId: revisions[0]?.id ?? '', revisions, lastUsedAt: timestamp(s.latest_run?.created_ns ?? s.updated_ns),
    updatedAt: timestamp(s.updated_ns), lastRunId: s.latest_run?.run_id, lastTaskEffect: s.latest_run?.task_result ?? 'unknown',
  };
}

// Keep track and channel identity separate. Different tracks can have identical joint names.
interface ChannelField extends SourceFieldInfo {
  trackId: string;
}
export function channelMapping(fields: SourceFieldInfo[]) {
  const tracks: Record<string, { channels: { source: string; target: string; unit: string }[] }> = Object.create(null);
  for (const field of fields) {
    const trackId = field.trackId;
    if (!trackId) throw new Error('字段缺少来源轨道');
    (tracks[trackId] ??= { channels: [] }).channels.push({
      source: field.sourceName, target: field.targetJoint, unit: field.unit,
    });
  }
  return { tracks };
}

export function fromInspection(row: Inspection, episodes: EpisodeView[], duplicate?: string): LibraryImport {
  const inspection = row.inspection;
  const meta = inspection?.metadata;
  const linked = episodes.filter(ep => ep.import_id === row.import_id);
  const fields: ChannelField[] = (inspection?.tracks ?? []).flatMap(t => t.names.map((name, i) => {
    const samplePreview = (t.preview ?? []).flatMap(p => i < p.values.length ? [p.values[i]] : []);
    return {
      index: i, trackId: t.track_id, sourceName: name, targetJoint: name, role: t.role, unit: t.units[i],
      sourceUnit: t.units[i], conversion: 'exact' as const, samplePreview,
      missingCount: samplePreview.filter(value => value === null).length,
    };
  }));
  return {
    id: row.import_id, fileName: row.filename, fileIdentity: row.asset_id.replace(/^asset_/, ''),
    format: row.importer_id ?? '', parser: row.importer_id ?? '待确认',
    parserVersion: meta?.importer_version ?? '', createdAt: timestamp(row.created_ns),
    status: row.status === 'failed' ? 'failed' : row.status !== 'completed' ? 'parsing'
      : linked.length ? 'normalized' : inspection?.selection_required ? 'needs_disambiguation' : 'ready_to_map',
    progress: row.status === 'completed' ? 100 : 0, candidates: row.candidates, rawFields: inspection?.fields,
    candidateInterpretations: [], candidateRobots: meta?.robot?.model ? [meta.robot.model] : [],
    durationSec: seconds(inspection?.duration_ns ?? linked[0]?.duration_ns ?? '0'),
    missingItems: (meta?.warnings ?? []).map(x => typeof x === 'string' ? x : JSON.stringify(x)),
    duplicateItems: duplicate ? ['相同文件'] : [], duplicateOfImportId: duplicate,
    errorReason: row.error?.message, fields, rawColumnCount: fields.length,
    normalizedEpisodeId: linked[0]?.episode_id, source: source(meta ?? linked[0]?.metadata),
    purpose: meta?.purpose ?? '', linkedSkillIds: [...new Set(linked.flatMap(e => e.references.map(r => r.skill_id)))],
    hasTimestampJitter: false, hasRepeatedTimestamps: false,
  };
}
