import { Code2, FolderKanban, SlidersHorizontal, Upload } from 'lucide-react';
import type { Translations } from '../lib/i18n';
import type { ActiveTab } from '../types';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onQuickUpload: () => void;
  t: Translations;
  dashboardCount: number;
}

const TAB_PATHS: Record<'upload' | 'dashboard' | 'optimizer' | 'api', string> = {
  upload: '/',
  dashboard: '/storage',
  optimizer: '/studio',
  api: '/api',
};

export function Navbar({
  activeTab,
  onTabChange,
  onQuickUpload,
  t,
  dashboardCount,
}: NavbarProps) {
  const navItems: { id: ActiveTab; href: string; label: string; icon: typeof Upload; count?: number }[] = [
    { id: 'upload', href: TAB_PATHS.upload, label: t.nav.upload, icon: Upload },
    { id: 'dashboard', href: TAB_PATHS.dashboard, label: t.nav.dashboard, icon: FolderKanban, count: dashboardCount },
    { id: 'optimizer', href: TAB_PATHS.optimizer, label: t.nav.optimizer, icon: SlidersHorizontal },
    { id: 'api', href: TAB_PATHS.api, label: t.nav.api, icon: Code2 },
  ];

  const handleLinkClick = (e: React.MouseEvent, id: ActiveTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onTabChange(id);
  };

  return (
    <>
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1522]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Custom PicURL Brand Logo + Wordmark */}
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, 'upload')}
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
          >
            <img
              src="/logo.png"
              alt="PicURL Logo"
              width={32}
              height={32}
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            <span>PicURL</span>
          </a>

          {/* Zone 2: Clean Multi-Page Navigation Links (/, /storage, /studio, /api) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-4 lg:gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="ml-1.5 text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      ({item.count})
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
                  )}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onQuickUpload}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600 dark:focus-visible:ring-offset-[#0F1522]"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>{t.nav.startUpload}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Thumb Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1522]/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-4 h-[58px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-[76px]">{item.label}</span>
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}
