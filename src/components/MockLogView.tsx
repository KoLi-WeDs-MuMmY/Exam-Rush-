import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  ClipboardCheck,
  FileQuestion,
  SlidersHorizontal,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStudyStore } from '../store/useStudyStore';
import { MockSubView } from '../types/study';
import { soundEngine } from '../utils/soundEngine';
import { loadSavedTestReviews } from '../utils/testReviewStorage';
import { CustomTestRunner } from './CustomTestRunner';
import { ReadyPracticeView } from './ReadyPracticeView';
import { RecentTestsView } from './RecentTestsView';

interface MockLogViewProps {
  onOpenChapterGuide: (chapterId: string) => void;
}

export const MockLogView: React.FC<MockLogViewProps> = ({
  onOpenChapterGuide,
}) => {
  const { state, metrics } = useStudyStore();
  const [subView, setSubView] = useState<MockSubView>('hub');
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);

  const savedReviewsCount = useMemo(
    () => loadSavedTestReviews().length,
    [subView, state.mockTests.length]
  );

  const avgMockPct = useMemo(() => {
    if (state.mockTests.length === 0) return 0;
    const sum = state.mockTests.reduce(
      (acc, m) => acc + (m.score / m.maxMarks) * 100,
      0
    );
    return Math.round(sum / state.mockTests.length);
  }, [state.mockTests]);

  const openMockScreen = (next: MockSubView, reviewId?: string) => {
    soundEngine.play('tap');
    setSelectedReviewId(reviewId ?? null);
    setSubView(next);
  };

  if (subView !== 'hub') {
    const title =
      subView === 'mcq'
        ? 'MCQ Practice'
        : subView === 'pyq'
        ? 'PYQ Practice'
        : subView === 'recent'
        ? 'Recent Tests'
        : 'Custom Test';

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => openMockScreen('hub')}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Tests</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              {title}
            </h1>
            <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {Math.max(state.mockTests.length, savedReviewsCount)} logged · Avg{' '}
              {avgMockPct}%
            </p>
          </div>
        </div>

        {subView === 'mcq' && (
          <div className="mx-auto max-w-3xl">
            <ReadyPracticeView
              mode="mcq"
              onOpenRecentTests={(revId) => openMockScreen('recent', revId)}
            />
          </div>
        )}

        {subView === 'pyq' && (
          <div className="mx-auto max-w-3xl">
            <ReadyPracticeView
              mode="pyq"
              onOpenRecentTests={(revId) => openMockScreen('recent', revId)}
            />
          </div>
        )}

        {subView === 'recent' && (
          <div className="mx-auto max-w-3xl">
            <RecentTestsView
              initialReviewId={selectedReviewId}
              onClearInitialReview={() => setSelectedReviewId(null)}
              onOpenChapterGuide={onOpenChapterGuide}
              onJumpToCustomTest={() => openMockScreen('custom')}
            />
          </div>
        )}

        {subView === 'custom' && (
          <div className="mx-auto max-w-3xl">
            <CustomTestRunner
              onOpenReview={(revId) => openMockScreen('recent', revId)}
            />
          </div>
        )}
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (avgMockPct / 100) * circumference;
  const totalLogged = Math.max(state.mockTests.length, savedReviewsCount);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3.5 sm:gap-4">
      <div className="px-1">
        <h1 className="font-display text-lg font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] sm:text-xl">
          05. Tests &amp; Practice
        </h1>
        <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
          Pick a mode, choose a chapter, and launch in full-screen exam view
        </p>
      </div>

      {/* Compact Performance Ring */}
      <section className="surface-3d-elevated flex flex-col items-center gap-3 p-4 sm:flex-row sm:justify-between sm:px-6 sm:py-5">
        <div className="relative flex h-[132px] w-[132px] shrink-0 items-center justify-center">
          <svg
            className="h-full w-full -rotate-90"
            viewBox="0 0 138 138"
            aria-hidden="true"
          >
            <circle
              cx="69"
              cy="69"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              className="text-[#1E1C19]/10 dark:text-[#DCD3C4]/12"
            />
            <motion.circle
              cx="69"
              cy="69"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="text-[#181715] dark:text-[#DCD3C4]"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-2xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
              {avgMockPct}%
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              Average
            </span>
          </div>
        </div>

        <div className="grid w-full grid-cols-3 gap-2 text-center sm:max-w-xs">
          <div className="glass-surface-subtle px-2.5 py-2.5">
            <p className="font-mono text-sm font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
              {metrics.latestMockPct !== null ? `${metrics.latestMockPct}%` : '—'}
            </p>
            <p className="text-[10px] text-[#6B6254] dark:text-[#9D9384]">
              Latest
            </p>
          </div>
          <div className="glass-surface-subtle px-2.5 py-2.5">
            <p className="font-mono text-sm font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
              {totalLogged}
            </p>
            <p className="text-[10px] text-[#6B6254] dark:text-[#9D9384]">
              Tests
            </p>
          </div>
          <div className="glass-surface-subtle px-2.5 py-2.5">
            <p className="font-mono text-sm font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
              {metrics.weakChapters.length}
            </p>
            <p className="text-[10px] text-[#6B6254] dark:text-[#9D9384]">
              Weak Ch.
            </p>
          </div>
        </div>
      </section>

      {/* Clean 2x2 Test Modes */}
      <nav aria-label="Test subsections" className="grid grid-cols-2 gap-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openMockScreen('mcq')}
          className="glass-surface luminous-card subject-aura-maths flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-indigo-700 text-white shadow-sm">
              <CheckSquare className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              1,450+ Maths
            </span>
          </div>
          <div className="mt-2">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              MCQ Practice
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Board &amp; HOTS sets
            </p>
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openMockScreen('pyq')}
          className="glass-surface luminous-card subject-aura-science flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm">
              <FileQuestion className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              720+ Maths
            </span>
          </div>
          <div className="mt-2">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              PYQ Practice
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Written papers &amp; photo check
            </p>
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openMockScreen('recent')}
          className="glass-surface luminous-card subject-aura-sst flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-600 to-orange-700 text-white shadow-sm">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-mono text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
              {totalLogged} Saved
            </span>
          </div>
          <div className="mt-2">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              Recent Tests
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Scores &amp; explanations
            </p>
          </div>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openMockScreen('custom')}
          className="glass-surface luminous-card subject-aura-english flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-sm">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              Adaptive
            </span>
          </div>
          <div className="mt-2">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              Custom Test
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Tuned to weak areas
            </p>
          </div>
        </motion.button>
      </nav>
    </div>
  );
};
