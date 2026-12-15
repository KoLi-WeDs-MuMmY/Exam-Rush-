import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileQuestion,
  MessageSquare,
  Play,
  Sunrise,
  Target,
  Wrench,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { SUBJECT_MAP } from '../data/curriculum';
import { sampleBankMcqs, sampleBankPyqs } from '../utils/questionBankLoader';
import { useStudyStore } from '../store/useStudyStore';
import { ExamSessionQuestion, HomeSubView } from '../types/study';
import {
  formatReadableDate,
  getDaysRemaining,
  getPhaseForDate,
  isSundayDate,
} from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import { AiHelperView } from './AiHelperView';
import { CircularProgressDisc } from './CircularProgressDisc';
import { FocusTimer } from './FocusTimer';
import { QuestionPracticeView } from './QuestionPracticeView';
import { TodayGoalScreen } from './TodayGoalScreen';
import { WeakTopicDrillPanel } from './WeakTopicDrillPanel';

interface TodayMissionViewProps {
  subView: HomeSubView;
  onChangeSubView: (next: HomeSubView) => void;
  onOpenChapterGuide: (chapterId: string) => void;
  onOpenEnglishLab: () => void;
  initialPracticeChapterId?: string | null;
  initialAiChapterId?: string | null;
  onOpenAiChapter?: (chapterId: string) => void;
  onReplayMorningFlashcards?: () => void;
}

export const TodayMissionView: React.FC<TodayMissionViewProps> = ({
  subView,
  onChangeSubView,
  onOpenChapterGuide,
  onOpenEnglishLab,
  initialPracticeChapterId,
  initialAiChapterId,
  onOpenAiChapter,
  onReplayMorningFlashcards,
}) => {
  const {
    state,
    timer,
    rebalancePlan,
    metrics,
    isAttemptingTest,
    smartRepairQueue,
    wrongQuestions,
    dismissSmartRepair,
    startExamSession,
    isDateSyncedToToday,
    syncDateToToday,
  } = useStudyStore();

  const activeDate = state.activeDate;
  const phase = getPhaseForDate(activeDate);
  const sunday = isSundayDate(activeDate);
  const daysLeft = getDaysRemaining(activeDate);

  const todaysBlocks = state.schedule.filter((b) => b.date === activeDate);
  const completedCount = todaysBlocks.filter((b) => b.completed).length;
  const todayMinutes = state.focusMinutesByDate[activeDate] ?? 0;

  const nextGoal =
    todaysBlocks.find((b) => !b.completed) ?? todaysBlocks[0] ?? null;

  const linkedTask = timer.linkedTaskId
    ? state.schedule.find((b) => b.id === timer.linkedTaskId) ?? null
    : null;

  const overdueUnfinishedCount = state.schedule.filter(
    (b) =>
      b.date < activeDate &&
      !b.completed &&
      b.kind !== 'englishMicro' &&
      b.kind !== 'sundayEnglish'
  ).length;

  const phaseShortLabel =
    phase === 'phase1'
      ? 'Phase 1 · 4.5–5h Evenings'
      : 'Phase 2 · Home 8–9h/day (Jan 31)';

  const displaySecs =
    timer.clockType === 'stopwatch' ? timer.elapsedSeconds : timer.secondsLeft;
  const hrs = Math.floor(displaySecs / 3600);
  const mins = Math.floor((displaySecs % 3600) / 60);
  const secs = displaySecs % 60;
  const clockPreview =
    hrs > 0
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const clockSubtitle = timer.isRunning
    ? timer.clockType === 'stopwatch'
      ? 'Stopwatch · Running'
      : timer.pomodoroPhase === 'break'
      ? 'Break · Running'
      : 'Pomodoro · Running'
    : timer.sessionActive
    ? `${timer.clockType === 'stopwatch' ? 'Stopwatch' : 'Pomodoro'} · Paused`
    : `Pomodoro ${timer.pomodoroSettings.focusMinutes}/${timer.pomodoroSettings.breakMinutes} · Stopwatch`;

  const openScreen = (target: HomeSubView) => {
    soundEngine.play(target === 'goals' || target === 'drill' ? 'cardDeal' : 'tap');
    onChangeSubView(target);
  };

  // Sub-screen navigation bar when not on Home Hub
  if (subView !== 'hub') {
    const screenTitle =
      subView === 'timer'
        ? 'Focus Timer'
        : subView === 'goals'
        ? "Today's Goal"
        : subView === 'practice'
        ? 'Question Practice'
        : subView === 'drill'
        ? 'Weak-Topic Daily Drill'
        : 'AI Helper';

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => openScreen('hub')}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Home</span>
          </button>

          <div className="min-w-0 flex-1 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              {screenTitle}
            </h1>
            <p className="truncate font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {formatReadableDate(activeDate)} · {phaseShortLabel}
            </p>
          </div>
        </div>

        {subView === 'timer' && (
          <div className="mx-auto max-w-xl space-y-3.5">
            {isAttemptingTest && (
              <div className="glass-surface-subtle p-4 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                An active test session is using the in-test clock. Your main timer continues in the background and returns once the test finishes.
              </div>
            )}
            <FocusTimer />

            {linkedTask && (
              <div className="glass-surface-subtle flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    Linked Goal · {SUBJECT_MAP[linkedTask.subjectId].name}
                  </p>
                  <p className="truncate text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]">
                    {linkedTask.chapterName}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openScreen('goals')}
                    className="stone-btn-ghost min-h-[42px] px-3 text-xs cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Goal & Video</span>
                  </button>
                  {linkedTask.chapterId && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onOpenChapterGuide(linkedTask.chapterId!);
                      }}
                      className="stone-btn-ghost min-h-[42px] px-3 text-xs cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Guide</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {subView === 'goals' && (
          <div className="mx-auto max-w-2xl">
            <TodayGoalScreen
              onOpenChapterGuide={onOpenChapterGuide}
              onOpenEnglishLab={onOpenEnglishLab}
              onOpenTimerScreen={() => openScreen('timer')}
              onOpenAiChapter={onOpenAiChapter}
            />
          </div>
        )}

        {subView === 'practice' && (
          <div className="mx-auto max-w-3xl">
            <QuestionPracticeView initialChapterId={initialPracticeChapterId} />
          </div>
        )}

        {subView === 'ai-helper' && (
          <div className="mx-auto max-w-3xl">
            <AiHelperView initialChapterId={initialAiChapterId} />
          </div>
        )}

        {subView === 'drill' && (
          <div className="mx-auto max-w-3xl">
            <WeakTopicDrillPanel />
          </div>
        )}
      </div>
    );
  }

  // HOME HUB (Zero-scroll mobile-app layout: Circular Disc + 4 Options)
  return (
    <div className="mx-auto flex max-w-2xl flex-col justify-center gap-3.5 sm:gap-4">
      {/* Top 1-Line Date & Phase Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div>
          <h1 className="font-display text-lg font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] sm:text-xl">
            {formatReadableDate(activeDate)}
          </h1>
          <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
            {phaseShortLabel}
            {sunday ? ' · Sunday +1h English' : ''}
            {!isDateSyncedToToday ? ' · Previewing custom date' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDateSyncedToToday && (
            <button
              type="button"
              onClick={syncDateToToday}
              className="stone-btn-primary min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Sync to Today</span>
            </button>
          )}
          {overdueUnfinishedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                soundEngine.play('progress');
                rebalancePlan(activeDate);
              }}
              className="stone-btn-ghost min-h-[40px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rebalance ({overdueUnfinishedCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. Today's Progress in Circular Disc Form */}
      <CircularProgressDisc
        completedCount={completedCount}
        totalCount={todaysBlocks.length}
        focusMinutesToday={todayMinutes}
        readinessPct={metrics.readinessPct}
        streakDays={metrics.streakDays}
        daysLeft={daysLeft}
      />

      {/* 2. Four Primary App Options (Each Opens a Separate Screen) */}
      <nav aria-label="Home study options" className="grid grid-cols-2 gap-3">
        {/* Option 1: Timer */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openScreen('timer')}
          className="glass-surface luminous-card subject-aura-maths flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-[0_8px_20px_-6px_rgba(37,99,235,0.65)]">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-mono text-xs font-semibold text-[#181715] dark:text-[#E2E8F0] tabular-nums">
              {clockPreview}
            </span>
          </div>
          <div className="mt-2.5">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              Timer
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#CBD5E1]/80">
              {clockSubtitle}
            </p>
          </div>
        </motion.button>

        {/* Option 2: Today's Goal */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openScreen('goals')}
          className="glass-surface luminous-card subject-aura-science flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-[0_8px_20px_-6px_rgba(13,148,136,0.65)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-mono text-xs font-semibold text-[#181715] dark:text-[#CCFBF1] tabular-nums">
              {completedCount}/{todaysBlocks.length}
            </span>
          </div>
          <div className="mt-2.5">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              Today's Goal
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#CBD5E1]/80">
              {nextGoal ? nextGoal.chapterName : 'All goals finished'}
            </p>
          </div>
        </motion.button>

        {/* Option 3: Question Practice */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openScreen('practice')}
          className="glass-surface luminous-card subject-aura-sst flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-[0_8px_20px_-6px_rgba(217,119,6,0.65)]">
              <FileQuestion className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#FDE68A]">
              CBSE PYQs
            </span>
          </div>
          <div className="mt-2.5">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              Question Practice
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#CBD5E1]/80">
              AI PYQs · Instant check
            </p>
          </div>
        </motion.button>

        {/* Option 4: AI Helper */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => openScreen('ai-helper')}
          className="glass-surface luminous-card subject-aura-english flex min-h-[108px] flex-col justify-between p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-[0_8px_20px_-6px_rgba(124,58,237,0.65)]">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#6B6254] dark:text-[#E9D5FF]">
              Gemini AI
            </span>
          </div>
          <div className="mt-2.5">
            <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
              AI Helper
            </p>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#CBD5E1]/80">
              Tutor · Workaround · English
            </p>
          </div>
        </motion.button>
      </nav>

      {/* Compact Weak-Topic Daily Drill + Morning Flashcards Row */}
      <div className={`grid grid-cols-1 gap-3 ${onReplayMorningFlashcards ? 'sm:grid-cols-2' : ''}`}>
        <motion.button
          type="button"
          whileTap={{ scale: 0.99 }}
          onClick={() => openScreen('drill')}
          className="glass-surface luminous-card flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-[0_8px_20px_-6px_rgba(225,29,72,0.55)]">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Weak-Topic Drill
              </p>
              <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                5-Q micro-drill · Vault
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-[#181715] dark:text-[#DCD3C4] tabular-nums shrink-0">
            {wrongQuestions.filter((w) => !w.mastered).length + metrics.weakChapters.length} active
          </span>
        </motion.button>

        {onReplayMorningFlashcards && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.99 }}
            onClick={() => {
              soundEngine.play('flip');
              onReplayMorningFlashcards();
            }}
            className="glass-surface luminous-card subject-aura-sst flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-[0_8px_20px_-6px_rgba(245,158,11,0.65)]">
                <Sunrise className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                  Morning 3D Flashcards
                </p>
                <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  Replay prior-day SRS recall
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#181715] dark:text-[#FDE68A] shrink-0">
              Replay
            </span>
          </motion.button>
        )}
      </div>

      {/* 3. Closed-Loop Smart Repair Queue from Recent Weak Chapters */}
      {smartRepairQueue.length > 0 && (
        <section className="glass-surface p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench
                className="h-3.5 w-3.5 text-[#181715] dark:text-[#DCD3C4]"
                aria-hidden="true"
              />
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[#181715] dark:text-[#F5F1EA]">
                Smart Repair Queue
              </h2>
            </div>
            <span className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Weak spots from recent papers
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {smartRepairQueue.slice(0, 2).map((item) => {
              const handleRepairNow = async () => {
                soundEngine.play('tap');
                const [mcqs, pyqs] = await Promise.all([
                  sampleBankMcqs({
                    subjectId: item.subjectId,
                    chapterId: item.chapterId,
                    count: 5,
                    difficulty: 'hots',
                  }),
                  sampleBankPyqs({
                    subjectId: item.subjectId,
                    chapterId: item.chapterId,
                    count: 3,
                  }),
                ]);
                const sessionItems: ExamSessionQuestion[] = [
                  ...mcqs.map((m) => ({
                    id: m.id,
                    type: 'mcq' as const,
                    marks: 1,
                    subjectId: m.subjectId,
                    chapterId: m.chapterId,
                    chapterName: item.chapterName,
                    yearTag: m.yearTag,
                    difficultyRank: m.difficultyRank,
                    sourceRef: m.sourceRef,
                    questionText: m.questionText,
                    options: m.options,
                    correctIndex: m.correctIndex,
                    modelAnswer: `${['A', 'B', 'C', 'D'][m.correctIndex]}. ${
                      m.options[m.correctIndex]
                    }`,
                    explanation: m.explanation,
                    diagram: m.diagram,
                  })),
                  ...pyqs.map((p) => ({
                    id: p.id,
                    type: 'written' as const,
                    marks: p.marks,
                    subjectId: p.subjectId,
                    chapterId: p.chapterId,
                    chapterName: item.chapterName,
                    yearTag: p.yearTag,
                    difficultyRank: p.difficultyRank,
                    sourceRef: p.sourceRef,
                    questionText: p.questionText,
                    hint: p.hint,
                    keyPoints: p.keyPoints,
                    modelAnswer: p.modelAnswer,
                    explanation: p.keyPoints.join(' · '),
                    diagram: p.diagram,
                  })),
                ];

                if (sessionItems.length === 0) {
                  onOpenChapterGuide(item.chapterId);
                  return;
                }

                startExamSession({
                  id: `repair-${item.chapterId}-${Date.now()}`,
                  title: `Smart Repair · ${item.chapterName}`,
                  subtitle: `${item.reason} (-${item.marksLost}m lost)`,
                  source: 'pyq',
                  subjectId: item.subjectId,
                  difficultyTier: 'Targeted Chapter Repair',
                  items: sessionItems,
                });
              };

              return (
                <div
                  key={item.chapterId}
                  className="glass-surface-subtle flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug text-[#181715] dark:text-[#F5F1EA]">
                      {item.chapterName}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6B6254] dark:text-[#9D9384]">
                      {item.reason} (-{item.marksLost}m) · {item.recommendedAction}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleRepairNow}
                      className="stone-btn-primary min-h-[34px] px-2.5 text-[11px] cursor-pointer"
                    >
                      Repair
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissSmartRepair(item.chapterId)}
                      aria-label={`Dismiss ${item.chapterName}`}
                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F5F1EA] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
