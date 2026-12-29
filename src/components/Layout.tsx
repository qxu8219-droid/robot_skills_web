import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  Cpu,
  Database,
  Eye,
  Layers,
  Menu,
  Moon,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { AppPage } from '../types/domain';

interface NavItem {
  page: AppPage;
  label: string;
  match: AppPage[];
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { page: 'skills', label: '技能库', match: ['skills', 'skill_detail'], icon: Layers },
  { page: 'data', label: '轨迹数据', match: ['data', 'data_inspect'], icon: Database },
  { page: 'targets', label: '设备与环境', match: ['targets'], icon: Cpu },
  { page: 'workbench', label: '回放工作台', match: ['workbench'], icon: Play },
  { page: 'runs', label: '运行记录', match: ['runs', 'run_detail'], icon: Activity },
];

const PAGE_TITLES: Record<AppPage, { section: string; detail?: string }> = {
  skills: { section: '技能库' },
  skill_detail: { section: '技能库', detail: '修订详情' },
  data: { section: '轨迹数据' },
  data_inspect: { section: '轨迹数据', detail: '检查与预览' },
  targets: { section: '设备与环境' },
  workbench: { section: '回放工作台' },
  runs: { section: '运行记录' },
  run_detail: { section: '运行记录', detail: '运行详情' },
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    apiMode,
    route,
    navigate,
    skills,
    episodes,
    targets,
    runs,
    activeRun,
    sessionRole,
    setSessionRole,
    theme,
    setTheme,
    toggleTheme,
    backendReachable,
    setBackendReachable,
    resetDemoData,
    toast,
    clearToast,
  } = useApp();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const onlineTargets = targets.filter((t) => t.connected).length;
  const navCounts: Partial<Record<AppPage, number>> = {
    skills: skills.filter((s) => !s.archived).length,
    data: episodes.length,
    targets: onlineTargets,
    runs: runs.length,
  };

  const titleMeta = PAGE_TITLES[route.page];
  const featuredSkill = skills.find((s) => s.id === 'skill_pick_cloth') || skills[0];

  const handleNav = (page: AppPage) => {
    navigate({ page });
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full select-none">
      {/* Subtle macOS App Identity Lockup */}
      <div className="px-4 pt-5 pb-4 flex items-center gap-3">
        <button
          onClick={() => handleNav('skills')}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-[#0071E3] to-[#5856D6] flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="font-display text-[14px] font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] leading-tight">
              Robot Skills
            </div>
            <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] leading-tight mt-0.5">
              {apiMode ? '离线联调 · 真机关闭' : 'R1 Pro Studio'}
            </div>
          </div>
        </button>
      </div>

      {/* Grouped macOS Source List Navigation */}
      <div className="flex-1 overflow-y-auto px-3 space-y-6">
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-[#86868B] dark:text-[#6E6E73]">
            工作区
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.match.includes(route.page);
            const count = navCounts[item.page];
            return (
              <button
                key={item.page}
                onClick={() => handleNav(item.page)}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[10px] text-[13px] transition-colors ${
                  active
                    ? 'bg-[#0071E3]/[0.12] dark:bg-[#0A84FF]/[0.2] text-[#0071E3] dark:text-[#409CFF] font-semibold'
                    : 'text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#0071E3] dark:text-[#409CFF]' : 'text-[#86868B] dark:text-[#8E8E93]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.page === 'runs' && activeRun ? (
                  <span className="w-2 h-2 rounded-full bg-[#34C759] animate-pulse shrink-0" />
                ) : typeof count === 'number' ? (
                  <span
                    className={`text-[11px] font-mono-num shrink-0 ${
                      active ? 'text-[#0071E3] dark:text-[#409CFF]' : 'text-[#86868B] dark:text-[#6E6E73]'
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Quick Pinned Workspace Shortcuts */}
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-[#86868B] dark:text-[#6E6E73]">
            快捷入口
          </div>
          {featuredSkill && (
            <button
              onClick={() => {
                navigate({
                  page: 'skill_detail',
                  skillId: featuredSkill.id,
                  revisionId: featuredSkill.activeRevisionId,
                });
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition-colors"
            >
              <span className="truncate">{featuredSkill.name}</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#86868B] shrink-0" />
            </button>
          )}
          <button
            onClick={() => handleNav('targets')}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  onlineTargets > 0 ? 'bg-[#34C759]' : 'bg-[#8E8E93]'
                }`}
              />
              设备在线
            </span>
            <span className="text-[11px] font-mono-num text-[#86868B]">
              {onlineTargets}/{targets.length}
            </span>
          </button>
          <button
            onClick={() => {
              const targetRunId = activeRun?.id || runs[0]?.id;
              if (!targetRunId) return handleNav('runs');
              navigate({ page: 'run_detail', runId: targetRunId });
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0071E3] dark:bg-[#0A84FF] shrink-0" />
              {apiMode ? '最近运行' : '硬件性能监控'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#86868B] shrink-0" />
          </button>
          {activeRun && (
            <button
              onClick={() => {
                navigate({ page: 'run_detail', runId: activeRun.id });
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[12px] text-[#0071E3] dark:text-[#409CFF] bg-[#0071E3]/[0.08] dark:bg-[#0A84FF]/[0.14] transition-colors"
            >
              <span className="flex items-center gap-2 truncate font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34C759] animate-pulse shrink-0" />
                {activeRun.kind === 'capture' ? '录制中任务' : '运行中任务'}
              </span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Appearance & Role Dock */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5 relative">
        {/* Authentic macOS Segmented Light / Dark Switcher */}
        <div className="apple-segmented grid grid-cols-2 text-[12px] font-medium">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] transition-all ${
              theme === 'light'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            浅色
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-[7px] transition-all ${
              theme === 'dark'
                ? 'apple-segmented-active'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            深色
          </button>
        </div>

        {/* Role & Environment Controls */}
        <div className="flex items-center justify-between gap-1 px-1">
          <button
            onClick={() => setSessionRole(sessionRole === 'operator' ? 'observer' : 'operator')}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#3A3A3C] dark:text-[#D1D1D6] hover:text-[#0071E3] dark:hover:text-[#409CFF] transition-colors whitespace-nowrap"
          >
            {sessionRole === 'operator' ? (
              <Shield className="w-3.5 h-3.5 text-[#34C759]" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#FF9500]" />
            )}
            {sessionRole === 'operator' ? '操作员' : '只读'}
          </button>

          <button
            onClick={() => apiMode ? window.location.reload() : setPrefsOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {apiMode ? '刷新数据' : '控制'}
          </button>
        </div>

        {prefsOpen && (
          <div className="absolute bottom-full left-3 right-3 mb-2 glass-panel rounded-[16px] p-4 space-y-3 z-50 text-left">
            <div className="text-[12px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">演示环境控制</div>
            <label className="flex items-center justify-between text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6] cursor-pointer">
              <span>后端服务可达</span>
              <input
                type="checkbox"
                checked={backendReachable}
                onChange={(e) => setBackendReachable(e.target.checked)}
                className="accent-[#0071E3]"
              />
            </label>
            <p className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] leading-relaxed">
              全部状态与设备响应均在本地合成，不会连接真实硬件。
            </p>
            <button
              onClick={() => {
                resetDemoData();
                setPrefsOpen(false);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-[10px] border border-black/10 dark:border-white/12 text-[12px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重置演示数据
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex studio-canvas text-[#1D1D1F] dark:text-[#F5F5F7]">
      {/* Desktop macOS Frosted Source-List Sidebar */}
      <aside className="hidden lg:flex flex-col w-[244px] shrink-0 sticky top-0 h-screen apple-sidebar border-r z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[260px] h-full apple-sidebar border-r shadow-2xl z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Pane */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Unified Frosted macOS Titlebar / Toolbar */}
        <header className="sticky top-0 z-20 h-[56px] apple-toolbar border-b px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
              aria-label="打开导航"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Clean Apple Breadcrumb Title */}
            <div className="flex items-center gap-1.5 text-[14px] min-w-0 truncate">
              <button
                onClick={() => {
                  const target = NAV_ITEMS.find((n) => n.label === titleMeta.section);
                  if (target) handleNav(target.page);
                }}
                className={`font-semibold tracking-tight whitespace-nowrap ${
                  titleMeta.detail
                    ? 'text-[#6E6E73] dark:text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                    : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                }`}
              >
                {titleMeta.section}
              </button>
              {titleMeta.detail && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#86868B] shrink-0" />
                  <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {titleMeta.detail}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Compact appearance toggle on narrow viewports */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换浅色外观' : '切换深色外观'}
              className="lg:hidden p-2 rounded-full border border-black/10 dark:border-white/12 text-[#6E6E73] dark:text-[#D1D1D6]"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {activeRun ? (
              <button
                onClick={() => navigate({ page: 'run_detail', runId: activeRun.id })}
                className="btn-primary-glow inline-flex items-center gap-2 px-4 py-1.5 text-[12px] font-medium whitespace-nowrap"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {activeRun.kind === 'capture' ? '录制中' : '运行中'}
              </button>
            ) : (
              <button
                onClick={() => navigate({ page: 'workbench' })}
                className="btn-primary-glow inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" />
                新建回放
              </button>
            )}
          </div>
        </header>

        {/* Backend unreachable alert */}
        {!backendReachable && (
          <div className="bg-[#FF3B30]/10 border-b border-[#FF3B30]/25 px-5 sm:px-8 py-2.5">
            <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#C92A2A] dark:text-[#FF6961]">
              <span className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                {apiMode ? '无法确认离线后端状态。当前数据可能已过期，请先恢复连接。' : '后端服务当前不可达，浏览本地缓存仍可继续。'}
              </span>
              <button
                onClick={() => setBackendReachable(true)}
                className="px-3 py-1 rounded-full border border-[#FF3B30]/35 hover:bg-[#FF3B30]/15 font-medium whitespace-nowrap"
              >
                恢复连接
              </button>
            </div>
          </div>
        )}

        {/* Main Generous Desktop Stage */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-5 sm:px-8 py-7 lg:py-8">
          {children}
        </main>

        {/* Whisper-Quiet Footer */}
        <footer className="px-5 sm:px-8 py-5 text-[11px] text-[#86868B] dark:text-[#6E6E73]">
          <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] dark:border-white/[0.06] pt-4">
            <span>Robot Skills · R1 Pro 双向回放与仿真实验工作台</span>
            <span>{apiMode ? '后端 0.4.0 · 仅仿真与隔离回环' : '本地合成演示环境'}</span>
          </div>
        </footer>
      </div>

      {/* Apple Dynamic Island-style Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md glass-panel rounded-full px-5 py-2.5 flex items-center gap-2.5 text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-2xl">
          {toast.kind === 'warn' && <AlertTriangle className="w-4 h-4 text-[#FF9500] shrink-0" />}
          {toast.kind === 'error' && <AlertTriangle className="w-4 h-4 text-[#FF3B30] shrink-0" />}
          {toast.kind === 'success' && <span className="w-2 h-2 rounded-full bg-[#34C759] shrink-0" />}
          {toast.kind === 'info' && <span className="w-2 h-2 rounded-full bg-[#0071E3] dark:bg-[#0A84FF] shrink-0" />}
          <span className="text-[12px] font-medium whitespace-nowrap">{toast.message}</span>
          <button onClick={clearToast} className="text-[#86868B] hover:text-[#1D1D1F] dark:hover:text-white ml-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
