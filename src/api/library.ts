import { useCallback, useRef, useState } from 'react';
import { get, job, patch, post, type Notice } from './client';
import {
  channelMapping, fromEpisode, fromInspection, fromRevision, fromSkill, timestamp,
  type EpisodeView, type Inspection, type RevisionView, type SkillView,
} from './libraryAdapters';
import type { MappingTemplate, SkillRevision, SourceFieldInfo } from '../types/domain';

async function list<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const query = path.includes('?') ? '&' : '?';
    const page: {items: T[]; next_offset: number | null} = await get(path + query + 'limit=100&offset=' + offset);
    items.push(...page.items);
    offset = page.next_offset;
  }
  return items;
}

// Summaries omit tracks, inspection results and unpublished revisions. Bound concurrent detail reads.
async function details<T>(path: string, ids: string[]): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 6) {
    rows.push(...await Promise.all(ids.slice(i, i + 6).map(id => get<T>(path + '/' + id))));
  }
  return rows;
}

async function loadSkills(archived: boolean) {
  const rows = await list<{skill_id: string}>('/skills?archived=' + archived);
  return details<SkillView>('/skills', rows.map(r => r.skill_id));
}

interface MappingView {
  mapping_id: string;
  name: string;
  created_ns: string;
  mapping: Record<string, unknown>;
}

function fromMapping(row: MappingView): MappingTemplate {
  // The server applies the immutable mapping by ID, preserving offsets, signs and resampling.
  return { id: row.mapping_id, name: row.name, createdAt: timestamp(row.created_ns),
    format: '', description: JSON.stringify(row.mapping, null, 2), rules: [] };
}

async function loadLibrary() {
  const [active, archived, inspections, records, mappings] = await Promise.all([
    loadSkills(false), loadSkills(true),
    list<{import_id: string}>('/imports').then(rows => details<Inspection>('/imports', rows.map(r => r.import_id))),
    list<{episode_id: string}>('/episodes').then(rows => details<EpisodeView>('/episodes', rows.map(r => r.episode_id))),
    list<MappingView>('/mappings'),
  ]);
  const episodes = records.map(fromEpisode);
  const originals = new Map(inspections.map(i => [i.asset_id, i.import_id]));
  return {
    episodes, inspections,
    skills: [...active, ...archived].map(s => fromSkill(s, episodes)),
    imports: inspections.map(row => {
      const original = originals.get(row.asset_id);
      return fromInspection(row, records, original === row.import_id ? undefined : original);
    }),
    mappings: mappings.map(fromMapping),
  };
}

async function upload(file: File) {
  const body = new FormData();
  body.append('file', file);
  return post<{asset_id: string; duplicate: boolean}>('/assets', body);
}

function revisionPatch(change: Partial<SkillRevision>) {
  const ns = (s: number) => String(Math.round(s * 1e9));
  return {
    variant: change.variant, notes: change.notes, episode_id: change.episodeId,
    // Never reuse track IDs after switching the episode.
    track_ids: change.episodeId === undefined ? undefined : [],
    environment_revision_id: change.environmentRevisionId === '' ? null : change.environmentRevisionId,
    phases: change.phases?.map(({original, name, note, startSec, endSec}) => ({
      ...original, name, note,
      start_ns: original && Number(original.start_ns) / 1e9 === startSec ? original.start_ns : ns(startSec),
      end_ns: original && Number(original.end_ns ?? original.start_ns) / 1e9 === endSec
        ? original.end_ns : ns(endSec),
    })),
    parameters: change.parameters && Object.fromEntries(change.parameters.map(p => [p.key, p.defaultValue])),
    semantics: change.semantics,
  };
}

type Library = Awaited<ReturnType<typeof loadLibrary>>;
type NormalizeOptions = { importer_id?: string; options?: Record<string,unknown>; mapping_id?: string };

export function useLibrary(notify: Notice, enabled: boolean) {
  const [library, setLibrary] = useState<Library>({ skills: [], imports: [], episodes: [], mappings: [], inspections: [] });
  const [edits, setEdits] = useState<Record<string, SourceFieldInfo[]>>({});
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    const data = await loadLibrary();
    if (id === generation.current) setLibrary(data);
    return data;
  }, []);
  const refreshLibrary = useCallback(async () => {
    if (enabled) await refresh();
  }, [enabled, refresh]);

  const inFlight = useRef(new Set<string>());
  async function perform<T>(key: string, action: () => Promise<T>): Promise<T | null> {
    if (!enabled || inFlight.current.has(key)) return null;
    inFlight.current.add(key);
    try {
      return await action();
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
      return null;
    } finally {
      inFlight.current.delete(key);
    }
  }

  function createSkill(input: { name: string; description: string; tags: string[]; episodeId?: string | null }, parent?: string) {
    return perform('new-skill', async () => {
      const {name, description, tags} = input;
      const row = await post<SkillView>('/skills', { name, description, tags });
      try {
        const revision = await post<RevisionView>(`/skills/${row.skill_id}/revisions`, {
          episode_id: input.episodeId, parent_revision_id: parent,
        });
        row.revisions = [revision];
      } finally {
        // Skill creation and initial draft are distinct transactions.
        await refresh();
      }
      notify('已创建技能和草稿', 'success');
      return fromSkill(row, library.episodes);
    });
  }

  async function inspect(asset_id: string, sidecar_ids: string[], importer_id?: string) {
    let result: { import_id: string };
    try {
      result = await job('/imports', {asset_id, sidecar_ids, importer_id});
    } catch (error) {
      await refresh();
      throw error;
    }
    const data = await refresh();
    const row = data.imports.find(i => i.id === result.import_id);
    notify(row?.status === 'needs_disambiguation' ? '请在检查页确认来源和字段' : '文件解析完成', 'success');
    return row ?? null;
  }

  const {skills, episodes, imports, mappings, inspections} = library;
  return {
    skills, episodes, mappings, refreshLibrary,
    imports: imports.map(row => edits[row.id] ? {...row, fields: edits[row.id]} : row),
    createSkill,
    cloneSkillFromRevision: (id: string, revision: string) => {
      const skill = skills.find(s => s.id === id)!;
      return createSkill({...skill, name: skill.name + ' 副本'}, revision);
    },
    toggleArchiveSkill: (id: string) => perform(id, async () => {
      const archived = !skills.find(s => s.id === id)?.archived;
      await patch('/skills/' + id, { archived });
      await refresh();
      notify(archived ? '技能已归档' : '技能已恢复', 'success');
    }),
    deriveRevision: (id: string, parent: string, variant?: string, notes?: string) => perform(id, async () => {
      const row = await post<RevisionView>(`/skills/${id}/revisions`, { parent_revision_id: parent || undefined, variant, notes });
      await refresh();
      notify('已创建新修订草稿', 'success');
      return fromRevision(row, episodes);
    }),
    updateDraftRevision: async (_: string, id: string, change: Partial<SkillRevision>) =>
      Boolean(await perform(id, async () => {
        await patch('/revisions/' + id, revisionPatch(change));
        await refresh();
        notify('草稿已保存', 'success');
        return true;
      })),
    publishRevision: (_: string, id: string) => perform(id, async () => {
      await post(`/revisions/${id}/publish`);
      await refresh();
      notify('修订已发布并锁定', 'success');
    }),
    createImport: (input: {file?: File; sidecar?: File; importerId?: string}) => perform('upload', async () => {
      if (!input.file) throw new Error('请选择要上传的文件');
      const asset = await upload(input.file);
      const sidecars = input.sidecar ? [(await upload(input.sidecar)).asset_id] : [];
      return inspect(asset.asset_id, sidecars, input.importerId);
    }),
    retryFailedImport: (id: string) => perform(id, async () => {
      const original = inspections.find(i => i.import_id === id)!;
      await inspect(original.asset_id, original.sidecar_ids, original.importer_id ?? undefined);
    }),
    resolveImportInterpretation: () => notify('请在检查页指定导入器与字段选项'),
    updateImportFields: (id: string, fields: SourceFieldInfo[]) => setEdits(prev => ({...prev, [id]: fields})),
    normalizeImport: (id: string, options: NormalizeOptions = {}) => perform(id, async () => {
      const result = await job<{episode_id: string}>(`/imports/${id}/normalize`, {
        ...options, mapping: !options.mapping_id && edits[id] ? channelMapping(edits[id]) : undefined,
      });
      const data = await refresh();
      notify('标准轨迹已入库', 'success');
      return data.episodes.find(e => e.id === result.episode_id) ?? null;
    }),
    saveMappingTemplate: (input: {name: string; fields: SourceFieldInfo[]}) => perform('mapping', async () => {
      const row = await post<MappingView>('/mappings', { name: input.name, mapping: channelMapping(input.fields) });
      await refresh();
      notify('映射模板已保存', 'success');
      return fromMapping(row);
    }),
    linkEpisodeToSkill: (episodeId: string, skillId: string) => perform(skillId, async () => {
      const draft = skills.find(s => s.id === skillId)?.revisions.find(r => r.status === 'draft' && !r.episodeId);
      if (draft) await patch('/revisions/' + draft.id, { episode_id: episodeId });
      else await post(`/skills/${skillId}/revisions`, { episode_id: episodeId });
      await refresh();
      notify(draft ? '已将轨迹关联至空白草稿' : '已新建关联此轨迹的草稿', 'success');
    }),
  };
}
