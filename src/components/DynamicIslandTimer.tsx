import React from 'react';
import { Clock, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudyStore } from '../store/useStudyStore';
import { soundEngine } from '../utils/soundEngine';

interface DynamicIslandTimerProps {
  onReturnToTimer: () => void;
}

function formatClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DynamicIslandTimer: React.FC<DynamicIslandTimerProps> = ({
  onReturnToTimer,
}) => {
  const { timer, isAttemptingTest, isPlayingVideo, timerCardInView } =
    useStudyStore();

  // Dynamic Island appears only when session is active, scrolled past timer card, and neither attempting test nor playing video
  const shouldShow =
    (timer.sessionActive || timer.isRunning) &&
    !timerCardInView &&
    !isAttemptingTest &&
    !isPlayingVideo;

  const displaySecs =
    timer.clockType === 'stopwatch' ? timer.elapsedSeconds : timer.secondsLeft;

  const progressFraction =
    timer.clockType === 'stopwatch'
      ? (timer.elapsedSeconds % 60) / 60
      : timer.totalSeconds > 0
      ? Math.min(
          1,
          Math.max(0, (timer.totalSeconds - timer.secondsLeft) / timer.totalSeconds)
        )
      : 0;

  const ringRadius = 8;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - progressFraction * ringCirc;

  const label =
    timer.clockType === 'stopwatch'
      ? 'Stopwatch'
      : timer.pomodoroPhase === 'break'
      ? 'Break'
      : 'Pomodoro';

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.div
          initial={{ opacity: 0, y: -20, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.9 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none fixed inset-x-0 top-2 z-40 flex justify-center px-3"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              soundEngine.play('tap');
              onReturnToTimer();
            }}
            aria-label={`Return to ${label} timer (${formatClock(displaySecs)})`}
            className="pointer-events-auto flex min-h-[40px] items-center gap-2.5 rounded-full border border-[#DCD3C4]/25 bg-[#0E0D0C]/92 px-3.5 py-1.5 text-[#F5F1EA] shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85)] backdrop-blur-2xl transition-transform hover:scale-[1.02] cursor-pointer dark:border-[#DCD3C4]/28 dark:bg-[#121110]/94"
          >
            <span className="relative flex h-5 w-5 items-center justify-center shrink-0">
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                className="-rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="10"
                  cy="10"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="text-[#DCD3C4]/20"
                />
                <circle
                  cx="10"
                  cy="10"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="text-[#DCD3C4] transition-all duration-300"
                />
              </svg>
              {timer.clockType === 'stopwatch' ? (
                <Timer className="absolute h-2.5 w-2.5 text-[#DCD3C4]" aria-hidden="true" />
              ) : (
                <Clock className="absolute h-2.5 w-2.5 text-[#DCD3C4]" aria-hidden="true" />
              )}
            </span>

            <span className="text-[11px] font-medium text-[#BFB4A0] whitespace-nowrap">
              {label}
              {!timer.isRunning ? ' · Paused' : ''}
            </span>

            <span className="font-mono text-xs font-bold tracking-tight text-[#F6F3EC] tabular-nums whitespace-nowrap">
              {formatClock(displaySecs)}
            </span>
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
