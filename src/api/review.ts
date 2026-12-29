import type { ReplayMode, RouteState, RunRecord } from '../types/domain';
import { SIMULATION_TARGET, LOOPBACK_TARGET } from './plans';
import { download, job } from './client';

// A pose replay can consume synthetic feedback as well as recorded measurements.
export const API_MODE_LABELS: Record<ReplayMode, string> = {
  pose_replay: '姿态复现',
  physics_replay: '物理重算',
  hardware_replay: '设备回放',
};

export interface ReviewOptions {
  alignment: 'auto' | 'relative' | 'phase' | 'event';
  anchor?: string;
}

export interface Comparison {
  comparisons: {
    left_track: string;
    right_track: string;
    basis: string;
    estimated: boolean;
    channels: {
      name: string;
      unit: string;
      count: number;
      valid_count: number;
      coverage: number;
      rmse: number | null;
      max: number | null;
      start_ns: string | null;
      end_ns: string | null;
    }[];
  }[];
  unavailable: { reason: string; left_track?: string; right_track?: string }[];
  notes: string[];
  events: { name?: string; valid_count?: number; count?: number; first_delta_ns?: string | null }[];
}

export interface Lineage {
  nodes: { run_id: string; input_episode_id: string | null; revision_id: string | null }[];
  edges: { upstream: string; downstream: string; relationship: string; verified: boolean }[];
  children: string[];
  issues: { run_id: string; reason: string }[];
  truncated: boolean;
}

export const activeRun = (run: RunRecord) =>
  ['queued', 'running', 'finishing', 'cancel_requested'].includes(run.status);

export function reviewSource(
  run: RunRecord,
  role: 'observed' | 'command',
  selected?: RunRecord['outputs'][number]
): RouteState['workbenchSource'] {
  const first = selected ?? run.outputs.find(o => o.role === role && o.completeness === 'complete');
  if (!first || first.role !== role || first.completeness !== 'complete') return;
  // A parent run must reference its own output episode, never its original input.
  const tracks = selected ? [first] : run.outputs.filter(o =>
    o.episodeId === first.episodeId && o.role === role && o.completeness === 'complete'
  );
  // The XT compiler needs the submitted body targets AND the original gripper intent.
  if (!selected && run.targetId === SIMULATION_TARGET && role === 'command') {
    const ids = ['isaac.command.body', 'reference.gripper'];
    if (!ids.every(id => run.outputs.some(t => t.episodeId === first.episodeId &&
        t.trackId === id && t.completeness === 'complete'))) return;
    return {parentRunId: run.id, episodeId: first.episodeId, trackIds: ids,
      mode: 'hardware_replay', targetId: LOOPBACK_TARGET};
  }
  return {
    parentRunId: run.id,
    episodeId: first.episodeId,
    trackIds: tracks.map(t => t.trackId),
    mode: role === 'observed' ? 'pose_replay' : 'hardware_replay',
    targetId: run.targetId === LOOPBACK_TARGET && role === 'observed' ? SIMULATION_TARGET :
      run.targetId === 'mock_robot_b' ? 'mock_robot_b' : 'mock_robot_a',
  };
}

export async function exportRun(
  run: RunRecord,
  selection: 'complete' | 'report' | 'b11',
  otherRunId?: string,
  comparison?: ReviewOptions
) {
  const result = await job<{ asset_id: string }>('/exports', {
    // Mock runs have no device receipt. Export their archived episode directly.
    ...(selection === 'complete' && run.synthetic
      ? { episode_id: run.outputs[0]?.episodeId }
      : { run_id: run.id }),
    selection,
    ...(selection === 'report' && { report_format: 'zip', other_run_id: otherRunId, comparison }),
  });
  if (!result.asset_id) throw new Error('导出任务未返回文件 ID');
  await download('/assets/' + encodeURIComponent(result.asset_id) + '/content', run.id + '_' + selection + '.zip');
}
