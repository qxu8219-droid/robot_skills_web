export type ReplayMode = 'pose_replay' | 'physics_replay' | 'hardware_replay';
export type TrackRole = 'reference' | 'command' | 'observed' | 'event';
export type SourceDomain = 'real' | 'sim' | 'paper' | 'synthetic' | 'unknown';

export type RunStatus =
  | 'queued'
  | 'running'
  | 'finishing'
  | 'cancel_requested'
  | 'cancelled'
  | 'completed'
  | 'failed'
  | 'unknown';

export type DeviceResult =
  | 'not_applicable'
  | 'pending'
  | 'accepted'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'failed'
  | 'unknown';

export type TaskEffect = 'unknown' | 'success' | 'failure';
export type ArchiveCompleteness = 'pending' | 'complete' | 'partial' | 'missing';
export type StepOrigin = 'computed' | 'reused' | 'imported';
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
export type SessionRole = 'operator' | 'observer';

export interface PhaseMark {
  // Phase arrays are replaced in full on PATCH. Keep the original precision and extension fields.
  original?: { start_ns: string; end_ns?: string | null; [field: string]: unknown };
  id: string;
  name: string;
  startSec: number;
  endSec: number;
  note?: string;
}

export interface ParameterDef {
  key: string;
  label: string;
  unit: string;
  group: 'plan' | 'historical';
  defaultValue: number | string | null; // null means unset (never auto-zeroed)
  historicalValue?: number | string | null;
  min?: number;
  max?: number;
  step?: number;
  description: string;
}

export interface TaskSemantics {
  intent: string | null;
  targetObject: string | null;
  referenceFrame: string | null;
  leftTcp: string | null;
  rightTcp: string | null;
  graspAnchor: string | null;
  releaseAnchor: string | null;
  dataSource: string | null;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
}

export interface SkillRevision {
  sourceDetails?: Record<string, unknown>;
  id: string;
  skillId: string;
  version: string;
  variant: string;
  parentRevisionId: string | null;
  status: 'draft' | 'published';
  notes: string;
  createdAt: string;
  updatedAt: string;
  isPreviewSnippet?: boolean;
  trackIds?: string[];
  episodeId: string | null;
  environmentRevisionId: string;
  requiredComponents: string[];
  requiredCapabilities: string[];
  optionalCapabilities: string[];
  modelProfile: string;
  toolRequirements: string[];
  durationSec: number;
  phases: PhaseMark[];
  parameters: ParameterDef[];
  semantics: TaskSemantics;
  source: SourceDomain;
}

export interface Skill {
  id: string;
  name: string;
  slug: string;
  description: string;
  tags: string[];
  archived: boolean;
  compatibleModels: string[];
  requiredParts: string[];
  source: SourceDomain;
  activeRevisionId: string;
  revisions: SkillRevision[];
  lastUsedAt: string;
  updatedAt: string;
  lastRunId?: string | null;
  lastTaskEffect: TaskEffect;
}

export interface ComponentDef {
  id: string;
  name: string;
  implementation: string;
  version: string;
  requiredVersion: string;
  role: string;
  runnerId: string;
  location: string;
  available: boolean;
  optional?: boolean;
  capabilities: string[];
  inputs: string[];
  outputs: string[];
  parameters: Record<string, string | number | boolean>;
  missingAssets: string[];
  diagnostics: string;
  lastProbedAt: string;
}

export interface EnvironmentRevision {
  id: string;
  name: string;
  version: string;
  description: string;
  scene: string;
  runnerId: string;
  componentIds: string[];
  steps: {
    stepId: string;
    name: string;
    componentId: string;
    dependsOn: string[];
    required: boolean;
    bindings: string;
  }[];
  createdAt: string;
}

export interface SamplePoint {
  t: number; // relative seconds
  tNs: string; // decimal string nanoseconds
  values: Record<string, number | null>; // null explicitly preserves missing values
}

export interface EpisodeTrack {
  id: string;
  name: string;
  role: TrackRole;
  domain: SourceDomain;
  part: string; // e.g. 'right_arm', 'right_gripper', 'left_arm', 'cloth_mesh', 'contact'
  unit: string;
  frame: string;
  controlMode: string;
  sampleRateHz: number;
  validRangeSec: [number, number];
  channels: string[];
  origin?: StepOrigin;
  isCachedCloth?: boolean;
  isSnippet?: boolean;
  description?: string;
}

export interface Episode {
  sourceDetails?: Record<string, unknown>;
  id: string;
  title: string;
  domain: SourceDomain;
  parser: string;
  parserVersion: string;
  robotCandidate: string;
  durationSec: number;
  isSnippet: boolean;
  createdAt: string;
  sourceImportId: string | null;
  parentRunId: string | null;
  hasModelAsset: boolean;
  clothDataMode: 'none' | 'cached_history' | 'computed_this_run';
  tracks: EpisodeTrack[];
  phases: PhaseMark[];
  semantics: TaskSemantics;
  samples: SamplePoint[];
  events: { t: number; label: string; kind: 'phase' | 'contact' | 'gripper' | 'note' }[];
  notes: string;
}

export interface SourceFieldInfo {
  sourceName: string;
  trackId?: string;
  index: number;
  targetJoint: string;
  role: TrackRole;
  unit: string;
  sourceUnit: string;
  conversion: 'exact' | 'unit_scale' | 'approx' | 'unmatched' | 'duplicate' | 'missing';
  samplePreview: (number | null)[];
  missingCount: number;
}

export interface ImportRecord {
  id: string;
  fileName: string;
  manifestName?: string;
  fileIdentity: string; // hash
  format: string;
  parser: string;
  parserVersion: string;
  status: 'uploading' | 'parsing' | 'needs_disambiguation' | 'ready_to_map' | 'normalized' | 'failed';
  progress: number;
  candidateInterpretations: { role: TrackRole; domain: SourceDomain; label: string; detail: string }[];
  selectedInterpretation?: { role: TrackRole; domain: SourceDomain };
  candidateRobots: string[];
  durationSec: number;
  duplicateOfImportId?: string | null;
  missingItems: string[];
  duplicateItems: string[];
  errorReason?: string;
  fields: SourceFieldInfo[];
  rawColumnCount: number;
  normalizedEpisodeId?: string | null;
  createdAt: string;
  source: SourceDomain;
  purpose: string;
  linkedSkillIds: string[];
  hasTimestampJitter: boolean;
  hasRepeatedTimestamps: boolean;
  conversionReport?: {
    channelsBefore: number;
    channelsAfter: number;
    durationBeforeSec: number;
    durationAfterSec: number;
    timeCorrectionNote: string;
    gripperSemantic: string;
    convertedAt: string;
    approxCount: number;
    missingCount: number;
  };
}

export interface MappingTemplate {
  id: string;
  name: string;
  description: string;
  format: string;
  rules: { sourceName: string; targetJoint: string; role: TrackRole; unit: string }[];
  createdAt: string;
}

export interface TargetDevice {
  id: string;
  alias: string;
  type: 'r1_pro' | 'isaac_sim' | 'single_arm_test' | 'mock';
  captureChannels?: string[];
  endpoint: string;
  accessMethod: string;
  model: string;
  tools: string[];
  scene?: string;
  environmentRevisionId?: string;
  platformReachable: boolean;
  connected: boolean;
  readOnly: boolean;
  feedbackAvailable: boolean;
  controlOwner: string | null;
  activeRunId: string | null;
  rwParts: string[];
  readOnlyParts: string[];
  supportedModes: ReplayMode[];
  samplingHz: number;
  lastUpdatedAt: string;
  disabled: boolean;
  hostFingerprint?: string;
  expectedFingerprint?: string;
  fingerprintStatus?: 'verified' | 'mismatch' | 'unverified';
  missingPartsReason?: string;
}

export interface ExecutionPlan {
  id: string;
  createdAt: string;
  skillId?: string | null;
  revisionId?: string | null;
  episodeId: string;
  parentRunId?: string | null;
  trackIds: string[];
  targetId: string;
  mode: ReplayMode;
  environmentRevisionId?: string | null;
  mappingId?: string | null;
  clothInitialState?: string;
  params: Record<string, number | string | null>;
  ready: boolean;
  statusReason: string;
  missingDependencies: string[];
  writeParts: string[];
  channels: string[];
  controlMode: string;
  plannedDurationSec: number;
  frequencyHz: number;
  batchCount: number;
  approximations: string[];
  unsupportedItems: string[];
  diffSummary: { label: string; before: string; after: string }[];
  steps: {
    stepId: string;
    name: string;
    componentId: string;
    required: boolean;
    willCompute: boolean;
    originNote: string;
  }[];
}

export interface RunEvent {
  runId: string;
  seq: number;
  type: string;
  tNs: string;
  timestamp: string;
  payload: {
    message: string;
    stepId?: string;
    progress?: number;
    detail?: string;
    severity?: 'info' | 'warn' | 'error';
  };
}

export interface RunStep {
  stepId: string;
  name: string;
  componentId: string;
  solverVersion: string;
  status: StepStatus;
  origin: StepOrigin;
  progress: number;
  inputSummary: string;
  outputSummary: string;
  failureReason?: string;
  sourceRunId?: string;
  validRangeSec?: [number, number];
}

export interface RunAnnotation {
  phase?: string | null;
  id: string;
  lift: TaskEffect;
  hold: TaskEffect;
  release: TaskEffect;
  overall: TaskEffect;
  note: string;
  evidence: string;
  author: string;
  createdAt: string;
}

export interface RunRecord {
  synthetic?: boolean;
  allowedActions?: string[];
  id: string;
  kind: 'replay' | 'capture';
  mode?: ReplayMode;
  direction: 'real_to_sim' | 'sim_to_real' | 'sim_only' | 'real_capture' | 'real_replay';
  skillId: string | null;
  revisionId: string | null;
  revisionVersion?: string;
  planId: string | null;
  episodeId: string;
  parentRunId: string | null;
  upstreamGroupId: string; // groups runs from same source with different params
  targetId: string;
  targetAlias: string;
  environmentRevisionId?: string | null;
  idempotencyKey: string;
  status: RunStatus;
  deviceResult: DeviceResult;
  taskEffect: TaskEffect;
  archiveCompleteness: ArchiveCompleteness;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
  submittedCount: number;
  plannedCount: number;
  recordedSamples?: number;
  durationSec: number;
  anomalyCategory: 'none' | 'missing_dep' | 'contact_failed' | 'cancel_pending' | 'partial_archive' | 'disconnected' | 'jitter';
  paramsSnapshot: Record<string, number | string | null>;
  writeParts: string[];
  channels: string[];
  lastSeq: number;
  steps: RunStep[];
  outputs: {
    id: string;
    episodeId: string;
    trackId: string;
    name: string;
    role: TrackRole;
    domain: SourceDomain;
    origin: StepOrigin;
    completeness: ArchiveCompleteness;
    validRangeSec: [number, number];
    description: string;
  }[];
  events: RunEvent[];
  annotations: RunAnnotation[];
  captureNotes?: string;
  ownerSession: string;
  simMetrics?: {
    palmMinZ: number;
    clothMinZ: number;
    peakContactForceN: number;
    gripperCloseRatio: number;
    releaseClearanceCm: number;
  };
  streamConnected: boolean;
}

export type AppPage =
  | 'skills'
  | 'skill_detail'
  | 'data'
  | 'data_inspect'
  | 'targets'
  | 'workbench'
  | 'runs'
  | 'run_detail';

export interface RouteState {
  page: AppPage;
  skillId?: string;
  revisionId?: string;
  importId?: string;
  episodeId?: string;
  runId?: string;
  compareRunId?: string;
  workbenchSource?: {
    episodeId?: string;
    skillId?: string;
    revisionId?: string;
    parentRunId?: string;
    trackIds?: string[];
    targetId?: string;
    mode?: ReplayMode;
    params?: Record<string, number | string | null>;
  };
}
