import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Copy,
  Database,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { DomainBadge, EffectBadge } from '../components/Badges';
import {
  BidirectionalLoopMap,
  MetricRing,
  MiniSparkline,
  SpotlightFrame,
} from '../components/CreativeWidgets';
import { useApp } from '../store/AppContext';
import { SourceDomain } from '../types/domain';

import HERO_IMAGE from '../assets/images/hero_r1pro_studio_1798516852913.jpg';
import SKILL_THUMB_CLOTH from '../assets/images/skill_pick_cloth_1798516853082.jpg';
import SKILL_THUMB_ARM from '../assets/images/skill_arm_calibration_1798516853688.jpg';
import SIM_THUMB_MESH from '../assets/images/sim_isaac_mesh_1798516854781.jpg';

function getSkillCover(slug: string, source: SourceDomain): string {
  if (slug.includes('pick_cloth') || slug.includes('cloth')) return SKILL_THUMB_CLOTH;
  if (slug.includes('arm') || slug.includes('lift')) return SKILL_THUMB_ARM;
  if (source === 'sim') return SIM_THUMB_MESH;
  return SKILL_THUMB_ARM;
}

export const SkillsPage: React.FC = () => {
  const {
    apiMode,
    skills,
    episodes,
    runs,
    targets,
    components,
    navigate,
    skillFilters,
    setSkillFilters,
    createSkill,
    deriveRevision,
    toggleArchiveSkill,
    cloneSkillFromRevision,
    sessionRole,
  } = useApp();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTags, setNewTags] = useState('柔性物体, 实验');
  const [newSource, setNewSource] = useState<SourceDomain>('real');
  const [newEpId, setNewEpId] = useState<string>('');
  const [selectedRevMap, setSelectedRevMap] = useState<Record<string, string>>({});

  const allTags = useMemo(() => {
    const set = new Set<string>();
    skills.forEach((s) => s.tags.forEach((t) => set.add(t)));
    return Array.from(set);
  }, [skills]);

  const filtered = useMemo(() => {
    return skills
      .filter((s) => {
        if (skillFilters.archived === 'active' && s.archived) return false;
        if (skillFilters.archived === 'archived' && !s.archived) return false;
        if (skillFilters.source !== 'all' && s.source !== skillFilters.source) return false;
        if (skillFilters.tag !== 'all' && !s.tags.includes(skillFilters.tag)) return false;
        if (
          skillFilters.device !== 'all' &&
          !s.compatibleModels.some((m) => m.includes(skillFilters.device))
        )
          return false;
        if (skillFilters.query.trim()) {
          const q = skillFilters.query.toLowerCase();
          return (
            s.name.toLowerCase().includes(q) ||
            s.description.toLowerCase().includes(q) ||
            s.slug.toLowerCase().includes(q) ||
            s.tags.some((t) => t.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) =>
        skillFilters.sort === 'recent'
          ? b.lastUsedAt.localeCompare(a.lastUsedAt)
          : b.updatedAt.localeCompare(a.updatedAt)
      );
  }, [skills, skillFilters]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await createSkill({
      name: newName,
      description: newDesc,
      tags: newTags
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean),
      source: newSource,
      episodeId: newEpId || null,
    });
    if (!created) return;
    setShowCreateModal(false);
    setNewName('');
    setNewDesc('');
    navigate({ page: 'skill_detail', skillId: created.id, revisionId: created.activeRevisionId });
  };

  const resetFilters = () =>
    setSkillFilters({ query: '', source: 'all', device: 'all', tag: 'all', archived: 'active', sort: 'recent' });

  // Live metrics computed strictly from real app state
  const activeSkillsCount = skills.filter((s) => !s.archived).length;
  const activeSkillsPct = skills.length ? (activeSkillsCount / skills.length) * 100 : 0;

  const totalRevisions = skills.reduce((sum, s) => sum + s.revisions.length, 0);
  const stableRevisions = skills.reduce(
    (sum, s) => sum + s.revisions.filter((r) => r.status === 'published').length,
    0
  );
  const stableRevPct = totalRevisions ? (stableRevisions / totalRevisions) * 100 : 0;

  const connectedCount = targets.filter((t) => t.connected).length;
  const connectedPct = targets.length ? (connectedCount / targets.length) * 100 : 0;

  const annotatedSuccessRuns = runs.filter((r) => r.taskEffect === 'success').length;
  const successPct = runs.length ? (annotatedSuccessRuns / runs.length) * 100 : 0;

  const libuipcOnline = Boolean(components.find((c) => c.id === (apiMode ? 'libuipc' : 'comp_libuipc'))?.available);

  // Split featured skill (first item or pick_cloth) for asymmetric Bento grid
  const featuredIdx = filtered.findIndex((s) => s.id === 'skill_pick_cloth');
  const orderedSkills =
    featuredIdx > 0
      ? [filtered[featuredIdx], ...filtered.filter((_, i) => i !== featuredIdx)]
      : filtered;

  return (
    <div className="space-y-8">
      {/* Refined Apple Desktop Bento Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Clean Product Showcase Card */}
        <SpotlightFrame chamfer className="lg:col-span-7 min-h-[360px]">
          <div className="preserve-dark relative h-full w-full flex flex-col justify-between p-8 sm:p-10 overflow-hidden bg-[#0E0E10]">
            <img
              src={HERO_IMAGE}
              alt="R1 Pro 双臂机器人抓取织物实验场景"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-right opacity-88"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0C]/92 via-[#0A0A0C]/68 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C]/70 via-transparent to-transparent" />

            {/* Subtle top eyebrow */}
            <div className="relative z-10 flex items-center justify-between gap-3">
              <span className="text-[12px] font-medium text-white/80 tracking-tight">
                R1 Pro · Isaac Sim · libuipc
              </span>
              <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full bg-white/12 backdrop-blur-md text-[11px] font-medium text-white/90">
                {apiMode ? '离线联调 · 未连接真机' : '10 Hz · 底盘已隔离'}
              </span>
            </div>

            {/* Editorial Headline & Calm CTAs */}
            <div className="relative z-10 max-w-lg space-y-4 my-auto py-5">
              <h1 className="font-display text-3xl sm:text-[38px] font-semibold tracking-[-0.03em] text-white leading-[1.12] [text-wrap:balance]">
                机器人技能库与双向回放工作台
              </h1>
              <p className="text-[14px] sm:text-[15px] text-white/80 leading-relaxed">
                在真机示教、论文参考与布料接触仿真之间建立可追溯的闭环。支持不可变修订派生、实测姿态复现与物理求解重算。
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => setShowCreateModal(true)}
                  disabled={sessionRole === 'observer'}
                  className="btn-primary-glow inline-flex items-center gap-1.5 px-5 py-2.5 text-[13px] font-medium disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  新建技能
                </button>
                <button
                  onClick={() => navigate({ page: 'workbench' })}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white/14 backdrop-blur-md border border-white/20 text-[13px] font-medium text-white hover:bg-white/22 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  回放工作台
                </button>
                <button
                  onClick={() => navigate({ page: 'data' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Database className="w-3.5 h-3.5" />
                  导入轨迹
                </button>
              </div>
            </div>

            {/* Subtle footer line */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/12 text-[11px] text-white/70">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-white/80" />
                <span>{apiMode ? '数据来源' : '默认基准'}</span>
                <span className="font-mono text-white/95">{apiMode ? '本地 API' : 'skill_pick_cloth · v2.1'}</span>
              </div>
              <span className="font-mono">{apiMode ? '现场验证待进行' : 'Sim ↔ Real 可控闭环'}</span>
            </div>
          </div>
        </SpotlightFrame>

        {/* Right: Minimal Bidirectional Workflow Card */}
        <SpotlightFrame className="lg:col-span-5">
          <BidirectionalLoopMap onNavigate={navigate} libuipcOnline={libuipcOnline} />
        </SpotlightFrame>
      </section>

      {/* Apple Activity-style Key Figures Strip */}
      <SpotlightFrame className="px-6 py-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          <MetricRing
            label="活跃技能占比"
            value={String(activeSkillsCount)}
            unit={`/ ${skills.length}`}
            percent={activeSkillsPct}
            color="#0071E3"
            sublabel="已沉淀未归档技能"
          />
          <MetricRing
            label="稳定 / 已发布修订"
            value={String(stableRevisions)}
            unit={`/ ${totalRevisions}`}
            percent={stableRevPct}
            color="#5E5CE6"
            sublabel="不可变版本快照"
          />
          <MetricRing
            label="在线目标设备"
            value={String(connectedCount)}
            unit={`/ ${targets.length}`}
            percent={connectedPct}
            color="#AF52DE"
            sublabel="含只读连接状态"
          />
          <MetricRing
            label="人工验证成功"
            value={String(annotatedSuccessRuns)}
            unit={`/ ${runs.length}`}
            percent={successPct}
            color="#34C759"
            sublabel="发送完成 ≠ 任务成功"
          />
        </div>
      </SpotlightFrame>

      {/* Clean macOS Filter Bar with Segmented Source Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="apple-segmented inline-flex items-center text-[12px] font-medium shrink-0">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'sim', label: '仿真' },
                { id: 'real', label: '真机' },
                { id: 'paper', label: '论文' },
                { id: 'synthetic', label: '合成' },
              ] as const
            ).map((seg) => (
              <button
                key={seg.id}
                type="button"
                onClick={() => setSkillFilters((f) => ({ ...f, source: seg.id }))}
                className={`px-3.5 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
                  skillFilters.source === seg.id
                    ? 'apple-segmented-active'
                    : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={skillFilters.query}
              onChange={(e) => setSkillFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="搜索技能名称或标签…"
              className="studio-input w-full pl-8 pr-3 py-1.5 text-[13px] rounded-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={skillFilters.device}
            onChange={(e) => setSkillFilters((f) => ({ ...f, device: e.target.value }))}
            className="studio-input px-3 py-1.5 text-xs rounded-full"
          >
            <option value="all">全部设备</option>
            {apiMode ? [...new Set(skills.flatMap(s => s.compatibleModels))].map(model => (
              <option key={model} value={model}>{model}</option>
            )) : <>
            <option value="R1 Pro">R1 Pro (双臂+右爪)</option>
            <option value="无夹爪">无夹爪单臂测试台</option>
            </>}
          </select>
          <select
            value={skillFilters.tag}
            onChange={(e) => setSkillFilters((f) => ({ ...f, tag: e.target.value }))}
            className="studio-input px-3 py-1.5 text-xs rounded-full"
          >
            <option value="all">全部标签</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={skillFilters.archived}
            onChange={(e) =>
              setSkillFilters((f) => ({ ...f, archived: e.target.value as 'active' | 'archived' | 'all' }))
            }
            className="studio-input px-3 py-1.5 text-xs rounded-full"
          >
            <option value="active">未归档</option>
            <option value="archived">已归档</option>
            <option value="all">全部状态</option>
          </select>
          <select
            value={skillFilters.sort}
            onChange={(e) => setSkillFilters((f) => ({ ...f, sort: e.target.value as 'recent' | 'updated' }))}
            className="studio-input px-3 py-1.5 text-xs rounded-full"
          >
            <option value="recent">最近使用</option>
            <option value="updated">最近更新</option>
          </select>
        </div>
      </div>

      {/* Asymmetric Skill Bento Showcase */}
      {orderedSkills.length === 0 ? (
        <SpotlightFrame className="py-16 text-center space-y-3">
          <div className="text-sm font-medium text-slate-200">没有匹配的技能</div>
          <p className="text-xs text-slate-400">可调整筛选条件、重置过滤，或前往轨迹数据导入新样本。</p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              onClick={resetFilters}
              className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
            >
              重置筛选
            </button>
            <button
              onClick={() => navigate({ page: 'data' })}
              className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-medium"
            >
              导入轨迹
            </button>
          </div>
        </SpotlightFrame>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {orderedSkills.map((skill, idx) => {
            const isFeatured = idx === 0 && orderedSkills.length > 1;
            const selectedRevId = selectedRevMap[skill.id] || skill.activeRevisionId;
            const currentRev = skill.revisions.find((r) => r.id === selectedRevId) || skill.revisions[0];
            if (!currentRev) return (
              <article key={skill.id} className="glass-panel rounded-2xl p-6 lg:col-span-6 space-y-2">
                <h2 className="text-white">{skill.name}</h2>
                <p className="text-sm text-slate-400">暂无修订</p>
                {!skill.archived && <button disabled={sessionRole === 'observer'} className="text-cyan-300"
                  onClick={async () => {
                    const draft = await deriveRevision(skill.id, '');
                    if (draft) navigate({ page: 'skill_detail', skillId: skill.id, revisionId: draft.id });
                  }}>创建草稿</button>}
                <button disabled={sessionRole === 'observer'} className="ml-3 text-cyan-300"
                  onClick={() => toggleArchiveSkill(skill.id)}>{skill.archived ? '恢复技能' : '归档技能'}</button>
              </article>
            );
            const cover = getSkillCover(skill.slug, skill.source);
            const linkedEpisode =
              episodes.find((ep) => ep.id === currentRev.episodeId) || (apiMode ? undefined : episodes[0]);

            if (isFeatured) {
              return (
                <SpotlightFrame
                  key={skill.id}
                  chamfer
                  accent="cyan"
                  className={`lg:col-span-7 ${skill.archived ? 'opacity-70' : ''}`}
                >
                  <article className="h-full grid grid-cols-1 md:grid-cols-12">
                    {/* Left Split Visual */}
                    <div className="preserve-dark md:col-span-5 relative min-h-[220px] overflow-hidden bg-slate-950">
                      <img
                        src={cover}
                        alt={skill.name}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r from-[#060b16] via-[#060b16]/30 to-transparent" />
                      <div className="absolute top-4 left-4 flex items-center gap-1.5 text-[11px] font-mono text-cyan-200 bg-black/55 backdrop-blur-md px-2.5 py-1 rounded-md border border-cyan-400/25">
                        <Layers className="w-3 h-3 text-cyan-300" />
                        {apiMode ? '技能修订' : '主推基准技能'}
                      </div>
                      <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 text-xs text-slate-200">
                        <DomainBadge domain={apiMode ? currentRev.source : skill.source} />
                        <span className="font-mono-num text-cyan-200">{apiMode ? currentRev.durationSec : currentRev.durationSec.toFixed(1)} s</span>
                      </div>
                    </div>

                    {/* Right Split Content + Live Sparklines */}
                    <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              onClick={() =>
                                navigate({ page: 'skill_detail', skillId: skill.id, revisionId: currentRev.id })
                              }
                              className="font-display text-2xl font-semibold text-white hover:text-cyan-300 transition-colors text-left inline-flex items-center gap-1.5"
                            >
                              {skill.name}
                              <ArrowUpRight className="w-5 h-5 opacity-70" />
                            </button>
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5">{skill.slug}</div>
                          </div>
                          <EffectBadge effect={skill.lastTaskEffect} />
                        </div>

                        <p className="text-sm text-slate-300/90 leading-relaxed line-clamp-2">
                          {skill.description}
                        </p>

                        {/* Dual Live Trajectory Sparklines */}
                        {linkedEpisode && linkedEpisode.samples.length > 2 && (
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <div className="rounded-xl bg-[#040914]/85 border border-white/[0.07] p-2.5">
                              <div className="flex items-center justify-between text-[10px] mb-1">
                                <span className="text-slate-400">肩关节侧摆</span>
                                <span className="font-mono text-cyan-300">rad</span>
                              </div>
                              <MiniSparkline
                                samples={linkedEpisode.samples}
                                channel="right_shoulder_roll"
                                color="#22D3EE"
                                height={38}
                              />
                            </div>
                            <div className="rounded-xl bg-[#040914]/85 border border-white/[0.07] p-2.5">
                              <div className="flex items-center justify-between text-[10px] mb-1">
                                <span className="text-slate-400">布料最低高度</span>
                                <span className="font-mono text-emerald-300">m</span>
                              </div>
                              <MiniSparkline
                                samples={linkedEpisode.samples}
                                channel="cloth_min_z"
                                color="#34D399"
                                height={38}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 pt-3 border-t border-white/[0.08]">
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="text-slate-500 mb-1">当前选用修订</div>
                            <select
                              aria-label={'选用修订 ' + skill.name}
                              value={currentRev.id}
                              onChange={(e) => setSelectedRevMap((m) => ({ ...m, [skill.id]: e.target.value }))}
                              className="studio-input w-full font-mono text-xs rounded-md px-2.5 py-1.5"
                            >
                              {skill.revisions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.version} · {r.variant}{apiMode && (r.status === 'draft' ? ' · 草稿' : ' · 已发布')}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <div className="text-slate-500 mb-1">写入部件</div>
                            <div className="py-1.5 font-mono text-cyan-200/90 truncate">
                              {skill.requiredParts.join(' / ')}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => cloneSkillFromRevision(skill.id, currentRev.id)}
                              disabled={sessionRole === 'observer' || (apiMode && currentRev.status !== 'published')}
                              title="从此修订生成副本"
                              className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => toggleArchiveSkill(skill.id)}
                              disabled={sessionRole === 'observer'}
                              title={skill.archived ? '恢复技能' : '归档技能'}
                              className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40"
                            >
                              {skill.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() =>
                                navigate({ page: 'skill_detail', skillId: skill.id, revisionId: currentRev.id })
                              }
                              className="px-3.5 py-2 rounded-lg border border-white/12 bg-white/[0.03] text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                            >
                              详情与版本
                            </button>
                            <button
                              disabled={apiMode && (currentRev.status !== 'published' || !currentRev.episodeId)}
                              title={apiMode && currentRev.status === 'draft' ? '请先发布修订' : undefined}
                              onClick={() =>
                                navigate({
                                  page: 'workbench',
                                  workbenchSource: {
                                    skillId: skill.id,
                                    revisionId: currentRev.id,
                                    trackIds: currentRev.trackIds,
                                    episodeId: currentRev.episodeId ?? (apiMode ? undefined : episodes[0]?.id),
                                  },
                                })
                              }
                              className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5" />
                              进入回放
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                </SpotlightFrame>
              );
            }

            // Secondary Bento Cards (col-span-5 for index 1 to complement row 1, col-span-6 for remaining)
            const spanClass =
              idx === 1 && orderedSkills.length > 1
                ? 'lg:col-span-5'
                : orderedSkills.length === 1
                ? 'lg:col-span-12'
                : 'lg:col-span-6';

            return (
              <SpotlightFrame
                key={skill.id}
                accent={skill.source === 'sim' ? 'blue' : skill.source === 'paper' ? 'amber' : 'emerald'}
                className={`${spanClass} ${skill.archived ? 'opacity-70' : ''}`}
              >
                <article className="h-full flex flex-col">
                  <div className="preserve-dark relative h-40 overflow-hidden bg-slate-950">
                    <img
                      src={cover}
                      alt={skill.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center transition-transform duration-500 hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#09101f] via-[#09101f]/35 to-transparent" />
                    <div className="absolute bottom-3.5 left-5 right-5 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-300 mb-1">
                          <DomainBadge domain={apiMode ? currentRev.source : skill.source} />
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{apiMode ? currentRev.durationSec : currentRev.durationSec.toFixed(1)} s</span>
                        </div>
                        <button
                          onClick={() =>
                            navigate({ page: 'skill_detail', skillId: skill.id, revisionId: currentRev.id })
                          }
                          className="font-display text-lg font-semibold text-white hover:text-cyan-300 transition-colors text-left flex items-center gap-1.5"
                        >
                          {skill.name}
                          <ArrowUpRight className="w-4 h-4 opacity-70" />
                        </button>
                      </div>
                      <EffectBadge effect={skill.lastTaskEffect} />
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <p className="text-sm text-slate-300/90 leading-relaxed line-clamp-2">
                      {skill.description}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/[0.07] text-xs">
                      <div>
                        <div className="text-slate-500 mb-1">当前选用修订</div>
                        <select
                          aria-label={'选用修订 ' + skill.name}
                          value={currentRev.id}
                          onChange={(e) => setSelectedRevMap((m) => ({ ...m, [skill.id]: e.target.value }))}
                          className="studio-input w-full font-mono text-xs rounded-md px-2.5 py-1.5"
                        >
                          {skill.revisions.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.version} · {r.variant}{apiMode && (r.status === 'draft' ? ' · 草稿' : ' · 已发布')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1">部件与标签</div>
                        <div className="py-1.5 text-slate-300 truncate">
                          <span className="font-mono text-cyan-200/90">{skill.requiredParts.join(' / ')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => cloneSkillFromRevision(skill.id, currentRev.id)}
                          disabled={sessionRole === 'observer' || (apiMode && currentRev.status !== 'published')}
                          title="从此修订生成副本"
                          className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => toggleArchiveSkill(skill.id)}
                          disabled={sessionRole === 'observer'}
                          title={skill.archived ? '恢复技能' : '归档技能'}
                          className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40"
                        >
                          {skill.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            navigate({ page: 'skill_detail', skillId: skill.id, revisionId: currentRev.id })
                          }
                          className="px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                        >
                          详情
                        </button>
                        <button
                          disabled={apiMode && (currentRev.status !== 'published' || !currentRev.episodeId)}
                          title={apiMode && currentRev.status === 'draft' ? '请先发布修订' : undefined}
                          onClick={() =>
                            navigate({
                              page: 'workbench',
                              workbenchSource: {
                                skillId: skill.id,
                                revisionId: currentRev.id,
                                trackIds: currentRev.trackIds,
                                episodeId: currentRev.episodeId ?? (apiMode ? undefined : episodes[0]?.id),
                              },
                            })
                          }
                          className="btn-primary-glow inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          回放
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              </SpotlightFrame>
            );
          })}
        </div>
      )}

      {/* Create Skill Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <SpotlightFrame chamfer className="w-full max-w-md">
            <div className="bg-[#090f1d]">
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">新建技能草稿</h2>
                <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreate} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">技能名称</label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="例如：折角包布二次抓取"
                    className="studio-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">任务简述</label>
                  <textarea
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    rows={2}
                    placeholder="描述任务目标、输入与预期行为"
                    className="studio-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {!apiMode && <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">来源域</label>
                    <select
                      value={newSource}
                      onChange={(e) => setNewSource(e.target.value as SourceDomain)}
                      className="studio-input w-full px-3 py-2 text-sm rounded-lg"
                    >
                      <option value="real">真机采集</option>
                      <option value="sim">仿真生成</option>
                      <option value="paper">论文参考</option>
                    </select>
                  </div>}
                  <div className={apiMode ? 'col-span-2' : ''}>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">关联轨迹（可选）</label>
                    <select
                      value={newEpId}
                      onChange={(e) => setNewEpId(e.target.value)}
                      className="studio-input w-full px-3 py-2 text-sm rounded-lg"
                    >
                      <option value="">空白草稿</option>
                      {episodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.title}{apiMode && ' · ' + ep.id.slice(0, 11)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">标签（逗号分隔）</label>
                  <input
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    className="studio-input w-full px-3 py-2 text-sm rounded-lg"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
                  >
                    取消
                  </button>
                  <button type="submit" className="btn-primary-glow px-4 py-2 rounded-lg text-xs font-medium">
                    创建草稿
                  </button>
                </div>
              </form>
            </div>
          </SpotlightFrame>
        </div>
      )}
    </div>
  );
};
