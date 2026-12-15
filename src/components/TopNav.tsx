import React from 'react';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  Flame,
  LogIn,
  LogOut,
  Search,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';
import { soundEngine } from '../utils/soundEngine';
import { LiveClockSync } from './LiveClockSync';

export type NavTab = 'today' | 'roadmap' | 'mastery' | 'english' | 'mocks';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'today', label: 'Today', mobileLabel: 'Today', icon: Flame },
  { id: 'roadmap', label: 'Roadmap', mobileLabel: 'Roadmap', icon: Calendar },
  { id: 'mastery', label: 'Mastery', mobileLabel: 'Mastery', icon: CheckSquare },
  { id: 'english', label: 'English Lab', mobileLabel: 'English', icon: BookOpen },
  { id: 'mocks', label: 'Mock Log', mobileLabel: 'Mocks', icon: Target },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
  onOpenSettings,
}) => {
  const { authReady, user, signInWithGoogle, signOutUser } = useStudyStore();

  const shortName =
    user?.displayName?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'Account';

  const handleNavClick = (tab: NavTab) => {
    soundEngine.play('tap');
    onSelectTab(tab);
  };

  return (
    <>
      <header className="glass-chrome sticky top-0 z-30 border-b">
        <div className="mx-auto flex h-[54px] max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Zone 1: Wordmark & Live Clock Sync */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('today')}
              className="font-display text-sm sm:text-base font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#DCD3C4]"
            >
              Class 10 Command
            </button>
            <LiveClockSync />
          </div>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative inline-flex items-center gap-1.5 py-1 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#DCD3C4] ${
                    isActive
                      ? 'text-[#181715] dark:text-[#F5F1EA]'
                      : 'text-[#6B6254] hover:text-[#181715] dark:text-[#9D9384] dark:hover:text-[#F5F1EA]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#181715] dark:bg-[#DCD3C4]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Search + Settings + Account */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                onOpenSearch();
              }}
              aria-label="Quick search (Ctrl+K)"
              title="Quick Search (Ctrl+K)"
              className="stone-btn-ghost min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                onOpenSettings();
              }}
              aria-label="Workspace settings"
              title="Workspace Controls & Preferences"
              className="stone-btn-ghost min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {!authReady ? (
              <span className="px-2 py-2 text-xs font-medium text-[#6B6254] dark:text-[#9D9384] whitespace-nowrap shrink-0">
                Sync...
              </span>
            ) : user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                title={`Signed in as ${user.email ?? user.uid}. Click to sign out.`}
                className="stone-btn-ghost min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="hidden sm:inline max-w-[84px] truncate">
                  {shortName}
                </span>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="stone-btn-primary min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 6.67" Phone Bottom Thumb Navigation (compact frosted glass <= 60px) */}
      <nav
        aria-label="Mobile navigation"
        className="glass-chrome fixed inset-x-0 bottom-0 z-30 flex h-[60px] items-stretch justify-around gap-0.5 border-t px-1.5 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleNavClick(item.id)}
              className={`relative flex min-h-[46px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[10px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.94] ${
                isActive
                  ? 'bg-[var(--text-main)]/10 text-[var(--text-main)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-[var(--text-dim)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 top-0 h-[2.5px] rounded-full bg-[var(--accent-solid)]"
                />
              )}
              <Icon
                className={`transition-transform duration-200 ${
                  isActive ? 'h-[18px] w-[18px] scale-105' : 'h-4 w-4'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
