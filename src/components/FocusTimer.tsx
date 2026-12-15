import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Timer,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudyStore } from '../store/useStudyStore';
import { soundEngine } from '../utils/soundEngine';

function formatClockDigits(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(
      2,
      '0'
    )}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const FocusTimer: React.FC = () => {
  const {
    state,
    timer,
    selectTimerClockType,
    updatePomodoroSettings,
    switchPomodoroPhase,
    linkTaskToTimer,
    toggleTimerRun,
    resetTimerSession,
    completeTimerSession,
    isAttemptingTest,
    setTimerCardInView,
  } = useStudyStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  // Track whether the timer card is currently visible in the viewport for Dynamic Island trigger
  useEffect(() => {
    if (isAttemptingTest) {
      setTimerCardInView(false);
      return;
    }
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setTimerCardInView(true);
      return () => setTimerCardInView(false);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setTimerCardInView(entry.isIntersecting);
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      setTimerCardInView(false);
    };
  }, [isAttemptingTest, setTimerCardInView]);

  // Vanish original timer UI while student is attempting a test (continues running in background)
  if (isAttemptingTest) {
    return null;
  }

  const linkedTask = timer.linkedTaskId
    ? state.schedule.find((b) => b.id === timer.linkedTaskId) ?? null
    : null;

  const isStopwatch = timer.clockType === 'stopwatch';
  const displayedSeconds = isStopwatch ? timer.elapsedSeconds : timer.secondsLeft;
  const formattedTime = formatClockDigits(displayedSeconds);

  const dialSize = 212;
  const strokeWidth = 10;
  const radius = (dialSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const progressRatio = isStopwatch
    ? (timer.elapsedSeconds % 60) / 60
    : timer.totalSeconds > 0
    ? Math.min(
        1,
        Math.max(0, (timer.totalSeconds - timer.secondsLeft) / timer.totalSeconds)
      )
    : 0;
  const dashOffset = circumference - progressRatio * circumference;

  const todayMinutes = state.focusMinutesByDate[state.activeDate] ?? 0;

  return (
    <motion.section
      id="focus-timer-card"
      ref={cardRef}
      aria-label="Pomodoro and Stopwatch Timer"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="surface-3d-elevated p-5 space-y-4"
    >
      {/* Top Bar: Title + Today Minutes + Settings Gear */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
            {isStopwatch
              ? 'Stopwatch'
              : timer.pomodoroPhase === 'break'
              ? 'Pomodoro · Break'
              : 'Pomodoro · Focus'}
          </h2>
          {timer.sessionActive && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>{timer.isRunning ? 'Active' : 'Paused'}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
            Today: {todayMinutes}m
          </span>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSettingsOpen((v) => !v);
            }}
            aria-label="Clock settings"
            aria-expanded={settingsOpen}
            className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              settingsOpen
                ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                : 'border-[#1E1C19]/12 bg-[#FAF8F4]/60 text-[#181715] hover:bg-[#EDE8DF] dark:border-[#DCD3C4]/15 dark:bg-[#1A1816]/65 dark:text-[#EDE8DF]'
            }`}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 2-Type Clock Switcher (Pomodoro vs Stopwatch — Strictly Locked Once Started) */}
      <div
        aria-label="Clock type selector"
        className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#09090A]/80"
      >
        <button
          type="button"
          disabled={timer.sessionActive && timer.clockType !== 'pomodoro'}
          onClick={() => selectTimerClockType('pomodoro')}
          title={
            timer.sessionActive
              ? 'Clock type is locked once started'
              : 'Pomodoro Timer'
          }
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
            timer.clockType === 'pomodoro'
              ? 'bg-[#181715] text-[#F6F3EC] shadow-sm dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
              : timer.sessionActive
              ? 'cursor-not-allowed text-[#8C8273]/45 dark:text-[#7A7164]/45'
              : 'cursor-pointer text-[#5C5447] hover:text-[#181715] dark:text-[#A89E8E] dark:hover:text-[#F3EFE7]'
          }`}
        >
          {timer.sessionActive && timer.clockType !== 'pomodoro' ? (
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Pomodoro</span>
        </button>

        <button
          type="button"
          disabled={timer.sessionActive && timer.clockType !== 'stopwatch'}
          onClick={() => selectTimerClockType('stopwatch')}
          title={
            timer.sessionActive
              ? 'Clock type is locked once started'
              : 'Stopwatch'
          }
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
            timer.clockType === 'stopwatch'
              ? 'bg-[#181715] text-[#F6F3EC] shadow-sm dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
              : timer.sessionActive
              ? 'cursor-not-allowed text-[#8C8273]/45 dark:text-[#7A7164]/45'
              : 'cursor-pointer text-[#5C5447] hover:text-[#181715] dark:text-[#A89E8E] dark:hover:text-[#F3EFE7]'
          }`}
        >
          {timer.sessionActive && timer.clockType !== 'stopwatch' ? (
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Stopwatch</span>
        </button>
      </div>

      {/* Inline Clock Settings Panel (Pomodoro Custom Sliders + Presets) */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="glass-surface-subtle space-y-3 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                  Clock Settings
                </span>
                {timer.sessionActive && (
                  <span className="text-[11px] text-[#6B6254] dark:text-[#BFB4A0]">
                    Reset or complete timer to edit
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                    <label htmlFor="pomo-focus-slider">Focus Duration</label>
                    <span className="font-mono font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                      {timer.pomodoroSettings.focusMinutes} min
                    </span>
                  </div>
                  <input
                    id="pomo-focus-slider"
                    type="range"
                    min={10}
                    max={90}
                    step={5}
                    disabled={timer.sessionActive}
                    value={timer.pomodoroSettings.focusMinutes}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        ...timer.pomodoroSettings,
                        focusMinutes: Number(e.target.value),
                      })
                    }
                    className="mt-1.5 h-2 w-full accent-[#181715] dark:accent-[#DCD3C4] cursor-pointer disabled:opacity-45"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                    <label htmlFor="pomo-break-slider">Break Duration</label>
                    <span className="font-mono font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                      {timer.pomodoroSettings.breakMinutes} min
                    </span>
                  </div>
                  <input
                    id="pomo-break-slider"
                    type="range"
                    min={3}
                    max={30}
                    step={1}
                    disabled={timer.sessionActive}
                    value={timer.pomodoroSettings.breakMinutes}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        ...timer.pomodoroSettings,
                        breakMinutes: Number(e.target.value),
                      })
                    }
                    className="mt-1.5 h-2 w-full accent-[#181715] dark:accent-[#DCD3C4] cursor-pointer disabled:opacity-45"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {[
                    { label: '25 / 5', focusMinutes: 25, breakMinutes: 5 },
                    { label: '45 / 10', focusMinutes: 45, breakMinutes: 10 },
                    { label: '50 / 10', focusMinutes: 50, breakMinutes: 10 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={timer.sessionActive}
                      onClick={() => {
                        soundEngine.play('tap');
                        updatePomodoroSettings({
                          focusMinutes: preset.focusMinutes,
                          breakMinutes: preset.breakMinutes,
                        });
                      }}
                      className={`min-h-[34px] rounded-lg px-2.5 font-mono text-[11px] font-medium cursor-pointer disabled:opacity-45 ${
                        timer.pomodoroSettings.focusMinutes === preset.focusMinutes &&
                        timer.pomodoroSettings.breakMinutes === preset.breakMinutes
                          ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                          : 'border border-[#1E1C19]/15 text-[#5C5447] dark:border-[#DCD3C4]/18 dark:text-[#BFB4A0]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pomodoro Phase Switch (Focus vs Break) */}
      {!isStopwatch && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={timer.sessionActive}
            onClick={() => switchPomodoroPhase('focus')}
            className={`min-h-[34px] rounded-xl px-3 text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
              timer.pomodoroPhase === 'focus'
                ? 'bg-[#181715]/12 text-[#181715] dark:bg-[#DCD3C4]/18 dark:text-[#F5F1EA]'
                : 'text-[#7B7265] hover:text-[#181715] dark:text-[#9D9384]'
            }`}
          >
            Focus · {timer.pomodoroSettings.focusMinutes}m
          </button>
          <span aria-hidden="true" className="text-[#8C8273]">
            ·
          </span>
          <button
            type="button"
            disabled={timer.sessionActive}
            onClick={() => switchPomodoroPhase('break')}
            className={`min-h-[34px] rounded-xl px-3 text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
              timer.pomodoroPhase === 'break'
                ? 'bg-[#181715]/12 text-[#181715] dark:bg-[#DCD3C4]/18 dark:text-[#F5F1EA]'
                : 'text-[#7B7265] hover:text-[#181715] dark:text-[#9D9384]'
            }`}
          >
            Break · {timer.pomodoroSettings.breakMinutes}m
          </button>
        </div>
      )}

      {/* Animated Circular Dial Readout */}
      <div className="flex flex-col items-center justify-center py-2">
        <div className="relative flex items-center justify-center">
          <svg
            width={dialSize}
            height={dialSize}
            viewBox={`0 0 ${dialSize} ${dialSize}`}
            className="-rotate-90 drop-shadow-[0_12px_28px_rgba(0,0,0,0.2)]"
            aria-hidden="true"
          >
            <circle
              cx={dialSize / 2}
              cy={dialSize / 2}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-[#1E1C19]/10 dark:text-[#DCD3C4]/12"
            />
            <motion.circle
              cx={dialSize / 2}
              cy={dialSize / 2}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="text-[#181715] dark:text-[#DCD3C4]"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              {isStopwatch
                ? 'Elapsed Study Time'
                : timer.pomodoroPhase === 'break'
                ? 'Recovery Break'
                : 'Deep Focus'}
            </span>
            <motion.span
              key={timer.clockType}
              initial={{ opacity: 0.6, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2 }}
              className="font-mono mt-1 text-4xl font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] tabular-nums sm:text-5xl"
            >
              {formattedTime}
            </motion.span>
            {timer.sessionActive && (
              <span className="mt-1.5 text-[10px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                {timer.isRunning ? 'Clock toggle locked' : 'Paused · Locked'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Linked Study Goal Strip */}
      <div className="border-t border-[#1E1C19]/10 pt-3 dark:border-[#DCD3C4]/12">
        {linkedTask ? (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                Linked Goal · {linkedTask.stageLabel}
              </p>
              <p className="mt-0.5 truncate text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
                {linkedTask.chapterName}
              </p>
            </div>
            {!timer.sessionActive && (
              <button
                type="button"
                onClick={() => linkTaskToTimer(null)}
                className="min-h-[34px] px-2 text-xs text-[#6B6254] hover:text-[#181715] dark:text-[#9D9384] dark:hover:text-[#F3EFE7] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Unlink
              </button>
            )}
          </div>
        ) : (
          <p className="text-center text-xs text-[#6B6254] dark:text-[#9D9384]">
            Scroll away anytime — Dynamic Island keeps your clock visible.
          </p>
        )}
      </div>

      {/* Primary Action Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTimerRun}
          className="stone-btn-primary min-h-[46px] flex-1 text-sm cursor-pointer"
        >
          {timer.isRunning ? (
            <>
              <Pause className="h-4 w-4" aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>
                {timer.sessionActive
                  ? 'Resume'
                  : isStopwatch
                  ? 'Start Stopwatch'
                  : 'Start Pomodoro'}
              </span>
            </>
          )}
        </button>

        {timer.sessionActive && (
          <button
            type="button"
            onClick={resetTimerSession}
            aria-label="Reset timer"
            title="Reset timer and unlock clock type"
            className="stone-btn-ghost min-h-[46px] px-3.5 text-xs cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={completeTimerSession}
          disabled={!timer.sessionActive && !linkedTask}
          title="Save session minutes and unlock clock toggle"
          className="stone-btn-ghost min-h-[46px] px-4 text-xs font-semibold cursor-pointer"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Complete</span>
        </button>
      </div>

      {timer.notice && (
        <p className="text-center text-xs font-medium text-[#4B453B] dark:text-[#DCD3C4]">
          {timer.notice}
        </p>
      )}
    </motion.section>
  );
};
