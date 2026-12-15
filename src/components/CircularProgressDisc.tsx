import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

interface CircularProgressDiscProps {
  completedCount: number;
  totalCount: number;
  focusMinutesToday: number;
  readinessPct: number;
  streakDays: number;
  daysLeft: number;
}

export const CircularProgressDisc: React.FC<CircularProgressDiscProps> = ({
  completedCount,
  totalCount,
  focusMinutesToday,
  readinessPct,
  streakDays,
  daysLeft,
}) => {
  const targetPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const start = animatedPct;
    const end = targetPct;
    if (start === end) return;
    let rafId = 0;
    const duration = 520;
    const startedAt = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedPct(Math.round(start + (end - start) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetPct]);

  const size = 188;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (targetPct / 100) * circumference;

  const innerRadius = radius - 16;
  const innerCircumference = 2 * Math.PI * innerRadius;
  const innerDashOffset =
    innerCircumference - (readinessPct / 100) * innerCircumference;

  return (
    <motion.section
      aria-label="Today's progress circular disc"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="surface-3d-elevated flex flex-col items-center justify-center px-5 py-5 sm:py-6"
    >
      <div className="relative flex items-center justify-center">
        {/* Soft luminous ambient disc glow */}
        <div
          aria-hidden="true"
          className="ambient-orb-1 absolute inset-2 rounded-full opacity-55 blur-2xl"
        />

        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 drop-shadow-[0_12px_28px_rgba(0,0,0,0.22)]"
        >
          {/* Outer track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-[#1E1C19]/10 dark:text-[#DCD3C4]/12"
          />
          {/* Outer animated progress arc (Today's goals) */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="text-[#181715] dark:text-[#DCD3C4]"
          />

          {/* Inner subtle readiness track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={innerRadius}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            className="text-[#1E1C19]/8 dark:text-[#DCD3C4]/8"
          />
          {/* Inner animated readiness arc */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={innerRadius}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={innerCircumference}
            initial={{ strokeDashoffset: innerCircumference }}
            animate={{ strokeDashoffset: innerDashOffset }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            className="text-[#7B7265] dark:text-[#9D9384]"
          />
        </svg>

        {/* Center Disc Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5">
          <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
            Today's Progress
          </span>
          <span className="font-mono mt-0.5 text-4xl font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] tabular-nums">
            {animatedPct}%
          </span>
          <span className="font-mono mt-1 text-xs font-medium text-[#4B453B] dark:text-[#CEC5B6] tabular-nums">
            {completedCount}/{totalCount} goals · {focusMinutesToday}m
          </span>
        </div>
      </div>

      {/* Quiet unboxed summary below disc */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
        <span>
          90%+ Readiness:{' '}
          <strong className="font-mono font-semibold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
            {readinessPct}%
          </strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Streak:{' '}
          <strong className="font-mono font-semibold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
            {streakDays}d
          </strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Boards:{' '}
          <strong className="font-mono font-semibold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
            {daysLeft}d left
          </strong>
        </span>
      </div>
    </motion.section>
  );
};
