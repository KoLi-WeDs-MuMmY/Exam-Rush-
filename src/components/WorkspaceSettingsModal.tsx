import React, { useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  FileText,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Music,
  Palette,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useStudyStore } from '../store/useStudyStore';
import {
  PHASE1_END_DATE,
  PHASE2_START_DATE,
  ROADMAP_END_DATE,
  ROADMAP_START_DATE,
} from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import {
  AURA_PRESETS,
  CORE_THEMES,
  EFFECT_LEVELS,
  SOUND_PACKS,
} from '../utils/themePresets';

interface WorkspaceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenBackup: () => void;
}

export const WorkspaceSettingsModal: React.FC<WorkspaceSettingsModalProps> = ({
  isOpen,
  onClose,
  onOpenBackup,
}) => {
  const {
    state,
    authReady,
    user,
    syncStatus,
    syncError,
    lastSyncedTime,
    signInWithGoogle,
    signOutUser,
    syncNow,
    setActiveDate,
    isDateSyncedToToday,
    realTodayDate,
    syncDateToToday,
    setTheme,
    auraPreset,
    setAuraPreset,
    effectLevel,
    setEffectLevel,
    soundPack,
    setSoundPack,
    soundMuted,
    toggleSoundMute,
    browserAlertsEnabled,
    toggleBrowserAlerts,
  } = useStudyStore();

  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [authBusy, setAuthBusy] = useState(false);

  if (!isOpen) return null;

  const accountInitials = (
    user?.displayName ||
    user?.email ||
    'S'
  )
    .slice(0, 2)
    .toUpperCase();

  const handleAuthAction = async (kind: 'in' | 'out') => {
    if (authBusy) return;
    soundEngine.play('tap');
    setAuthBusy(true);
    try {
      if (kind === 'in') {
        await signInWithGoogle();
      } else {
        await signOutUser();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-settings-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-surface w-full max-w-lg rounded-b-none p-5 sm:rounded-2xl sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
          <div>
            <h2
              id="workspace-settings-title"
              className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]"
            >
              Workspace Controls &amp; Theme Studio
            </h2>
            <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
4 themes, flashcard auras, soundscapes &amp; sync
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace settings"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Workspace Theme Studio (4 Core Themes) */}
        <div className="space-y-2.5">
          <div className="flex items-end justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-main)]">
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Workspace Theme</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-dim)]">
                Sets the canvas, cards and ink colour.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[var(--border-rim)] px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--text-dim)]">
              {CORE_THEMES.find((t) => t.id === state.theme)?.name ?? 'Grok Bot'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {CORE_THEMES.map((t) => {
              const active = state.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(t.id)}
                  className={`group relative overflow-hidden rounded-2xl border text-left transition-all duration-200 cursor-pointer active:scale-[0.985] ${
                    active
                      ? 'border-[var(--border-rim-hover)] shadow-[0_0_0_2px_var(--accent-ring)]'
                      : 'border-[var(--border-rim)] hover:border-[var(--border-rim-hover)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="relative block h-[62px] w-full overflow-hidden border-b border-black/10"
                    style={{
                      background: `radial-gradient(120% 120% at 12% 0%, ${t.swatches.orb1}55 0%, transparent 58%), radial-gradient(110% 110% at 92% 100%, ${t.swatches.orb2}44 0%, transparent 60%), linear-gradient(150deg, ${t.swatches.canvas} 0%, ${t.swatches.card} 100%)`,
                    }}
                  >
                    <span
                      className="absolute inset-x-2.5 top-3 h-[26px] rounded-md border border-white/20"
                      style={{ backgroundColor: `${t.swatches.card}D9` }}
                    >
                      <span
                        className="absolute left-1.5 top-1.5 h-1.5 w-8 rounded-full"
                        style={{ backgroundColor: `${t.swatches.accent}CC` }}
                      />
                      <span
                        className="absolute left-1.5 top-[13px] h-1 w-12 rounded-full opacity-60"
                        style={{ backgroundColor: `${t.swatches.accent}99` }}
                      />
                    </span>
                    <span
                      className="absolute bottom-2.5 right-2.5 h-4 w-4 rounded-full border border-white/50 shadow-sm"
                      style={{ backgroundColor: t.swatches.orb1 }}
                    />
                    <span
                      className="absolute bottom-3.5 right-6 h-2.5 w-2.5 rounded-full border border-white/40"
                      style={{ backgroundColor: t.swatches.orb2 }}
                    />
                  </span>

                  <span className="flex items-start justify-between gap-1.5 px-2.5 py-2">
                    <span className="min-w-0">
                      <span
                        className="block truncate text-[11.5px] font-semibold text-[var(--text-main)]"
                      >
                        {t.name}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-[var(--text-dim)]">
                        {t.isLight ? 'Light' : 'Dark'} · {t.subtitle}
                      </span>
                    </span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid)] text-black"
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Flashcard Theme Presets (cards only) */}
        <div className="space-y-2.5">
          <div className="flex items-end justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-main)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Flashcard Theme</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-dim)]">
                Changes the flashcard colours only. The workspace window keeps its theme.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[var(--border-rim)] px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--text-dim)]">
              {AURA_PRESETS.find((a) => a.id === auraPreset)?.name ?? 'Card Clean'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AURA_PRESETS.map((preset) => {
              const active = auraPreset === preset.id;
              const isNone = preset.id === 'none';
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAuraPreset(preset.id)}
                  title={preset.subtitle}
                  className={`overflow-hidden rounded-2xl border text-left transition-all duration-200 cursor-pointer active:scale-[0.985] ${
                    active
                      ? 'border-[var(--border-rim-hover)] shadow-[0_0_0_2px_var(--accent-ring)]'
                      : 'border-[var(--border-rim)] hover:border-[var(--border-rim-hover)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="block h-8 w-full border-b border-black/10"
                    style={{
                      background: isNone
                        ? 'repeating-linear-gradient(135deg, rgba(148, 163, 184, 0.28) 0 5px, rgba(148, 163, 184, 0.08) 5px 12px)'
                        : `radial-gradient(90% 140% at 12% 0%, ${preset.swatches[0]}D9 0%, transparent 62%), radial-gradient(90% 140% at 90% 100%, ${preset.swatches[2]}CC 0%, transparent 64%), linear-gradient(95deg, ${preset.swatches[0]}, ${preset.swatches[1]}, ${preset.swatches[2]})`,
                    }}
                  />
                  <span className="flex items-start justify-between gap-1 px-2.5 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-[11.5px] font-semibold text-[var(--text-main)]">
                        {preset.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-[var(--text-dim)]">
                        {preset.subtitle}
                      </span>
                    </span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-solid)] text-black"
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3D Depth & Soundscape Presets */}
        <div className="glass-surface-subtle p-3.5 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>3D Tilt &amp; Glow Depth</span>
              </span>
              <span className="text-[10px] text-[#6B6254] dark:text-[#9D9384]">
                {EFFECT_LEVELS.find((e) => e.id === effectLevel)?.subtitle}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {EFFECT_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setEffectLevel(lvl.id)}
                  className={`min-h-[38px] rounded-xl px-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    effectLevel === lvl.id ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {lvl.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#1E1C19]/10 pt-2.5 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                <Music className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Soundscape Pack</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={soundMuted}
                  onClick={() => soundEngine.play('flip')}
                  className="stone-btn-ghost min-h-[30px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-45"
                >
                  Test Flip
                </button>
                <button
                  type="button"
                  disabled={soundMuted}
                  onClick={() => soundEngine.play('milestone')}
                  className="stone-btn-ghost min-h-[30px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-45"
                >
                  Test Chime
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {SOUND_PACKS.map((pk) => {
                const active = soundPack === pk.id;
                return (
                  <button
                    key={pk.id}
                    type="button"
                    onClick={() => setSoundPack(pk.id)}
                    title={pk.subtitle}
                    className={`min-h-[38px] rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold transition-all cursor-pointer ${
                      active ? 'stone-btn-primary' : 'stone-btn-ghost'
                    }`}
                  >
                    <span className="block truncate">{pk.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Phase & Date Selector */}
        <div className="glass-surface-subtle p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
              Study Phase &amp; Active Date
            </p>
            <button
              type="button"
              onClick={syncDateToToday}
              disabled={isDateSyncedToToday}
              className="stone-btn-ghost min-h-[30px] px-2.5 py-1 text-[11px] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>
                {isDateSyncedToToday
                  ? `Synced (${realTodayDate})`
                  : `Sync Today (${realTodayDate})`}
              </span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveDate(ROADMAP_START_DATE)}
              className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                state.activeDate <= PHASE1_END_DATE
                  ? 'stone-btn-primary'
                  : 'stone-btn-ghost'
              }`}
            >
              Phase 1 · Dec 14–25
            </button>
            <button
              type="button"
              onClick={() => setActiveDate(PHASE2_START_DATE)}
              className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                state.activeDate >= PHASE2_START_DATE
                  ? 'stone-btn-primary'
                  : 'stone-btn-ghost'
              }`}
            >
              Phase 2 · Dec 26–Jan 31
            </button>
          </div>
          <input
            type="date"
            aria-label="Active study date"
            min={ROADMAP_START_DATE}
            max={ROADMAP_END_DATE}
            value={state.activeDate}
            onChange={(e) => setActiveDate(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 font-mono text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#EDE8DF]"
          />
        </div>

        {/* Sound Mute & Browser Timer Notifications */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={toggleSoundMute}
            className="glass-surface-subtle flex min-h-[48px] w-full items-center justify-between px-4 text-xs font-medium text-[#181715] dark:text-[#F5F1EA] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {soundMuted ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>UI &amp; Timer Chime Sounds</span>
            </span>
            <span className="font-mono text-[11px] text-[#6B6254] dark:text-[#BFB4A0]">
              {soundMuted ? 'Muted' : 'Active'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleBrowserAlerts()}
            className="glass-surface-subtle flex min-h-[48px] w-full items-center justify-between px-4 text-xs font-medium text-[#181715] dark:text-[#F5F1EA] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {browserAlertsEnabled ? (
                <Bell className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Pomodoro Browser Notifications</span>
            </span>
            <span className="font-mono text-[11px] text-[#6B6254] dark:text-[#BFB4A0]">
              {browserAlertsEnabled ? 'Enabled' : 'Off'}
            </span>
          </button>
        </div>

        {/* Account Status, Cloud Sync & JSON Backup */}
        <div className="glass-surface-subtle p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {user ? (
                user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Google profile'}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 shrink-0 rounded-xl border border-[#1E1C19]/15 object-cover dark:border-[#DCD3C4]/20"
                  />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#181715] font-display text-xs font-bold text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
                    {accountInitials}
                  </span>
                )
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1E1C19]/15 bg-[#181715]/8 text-[#6B6254] dark:border-[#DCD3C4]/20 dark:bg-[#DCD3C4]/10 dark:text-[#BFB4A0]">
                  <CloudOff className="h-4 w-4" aria-hidden="true" />
                </span>
              )}

              <div className="min-w-0 flex-1">
                {!authReady ? (
                  <p className="text-xs font-medium text-[#6B6254] dark:text-[#9D9384]">
                    Checking account session...
                  </p>
                ) : user ? (
                  <>
                    <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                      {user.displayName || 'Signed In Student'}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                      {user.email || user.uid}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                      <Cloud className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {syncStatus === 'saving'
                          ? 'Saving to cloud...'
                          : syncStatus === 'error'
                          ? 'Cloud sync paused'
                          : lastSyncedTime
                          ? `Signed in · Synced ${lastSyncedTime}`
                          : 'Signed in · Cloud synced'}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                      Signed Out · Local Mode
                    </p>
                    <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                      Sign in with Google to sync across devices
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          {syncError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{syncError}</span>
            </div>
          )}

          {authReady && (
            <div className="flex flex-wrap items-center gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      void syncNow();
                    }}
                    className="stone-btn-ghost min-h-[40px] flex-1 px-3 text-xs whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sync Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleAuthAction('out')}
                    className="stone-btn-ghost min-h-[40px] flex-1 px-3 text-xs whitespace-nowrap text-rose-700 hover:border-rose-500/35 dark:text-rose-300 cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{authBusy ? 'Signing out...' : 'Log Out'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleAuthAction('in')}
                  className="stone-btn-primary min-h-[42px] w-full px-3 text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {authBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{authBusy ? 'Signing in...' : 'Sign In with Google'}</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              onClose();
              onOpenBackup();
            }}
            className="stone-btn-ghost min-h-[42px] w-full text-xs cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export / Import JSON Backup</span>
          </button>
        </div>

        {/* PWA Install Section */}
        <div className="glass-surface-subtle p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                Install Offline App
              </p>
              <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                {isInstalled
                  ? 'Installed as standalone workspace app'
                  : isIOS
                  ? 'On iOS Safari: tap Share, then "Add to Home Screen"'
                  : 'Fast offline launch on mobile & desktop'}
              </p>
            </div>
            {isInstalled ? (
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-[#181715] dark:text-[#DCD3C4]"
                aria-hidden="true"
              />
            ) : canInstall ? (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="stone-btn-primary min-h-[38px] px-3 text-xs shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Install</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
