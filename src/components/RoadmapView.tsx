import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileCheck2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CHAPTERS, CHAPTER_MAP, STAGE_ORDER, SUBJECTS, SUBJECT_MAP } from '../data/curriculum';
import { DIFFICULTY_LIMITS } from '../data/teacherVideos';
import { useStudyStore } from '../store/useStudyStore';
import {
  CustomExamEntry,
  ScheduleBlock,
  StudyPhase,
  SubjectId,
} from '../types/study';
import {
  getAllRoadmapDates,
  getDaysRemaining,
  getPhaseForDate,
  isSundayDate,
} from '../utils/scheduleGenerator';
import { buildWeeklyCbseExamSession } from '../utils/weeklyTestLauncher';
import { soundEngine } from '../utils/soundEngine';

const CUSTOM_EXAMS_STORAGE_KEY = 'cbse10_custom_exams_v1';

interface RoadmapViewProps {
  onJumpToDayInToday: (dateStr: string) => void;
  onOpenChapterGuide: (chapterId: string) => void;
  onPracticeChapter?: (chapterId: string) => void;
}

interface WeekChapterItem {
  chapterId?: string;
  name: string;
  subjectId: SubjectId;
  done: number;
  total: number;
}

interface WeekExamItem {
  id: string;
  blockId?: string;
  date: string;
  title: string;
  subjectId: SubjectId;
  kind: 'Compulsory' | 'Custom';
  maxMarks?: number;
  testScopeChapterIds?: string[];
  completed?: boolean;
}

interface WeekRevisionItem {
  date: string;
  label: string;
  focus: string;
}

interface RoadmapWeek {
  weekNumber: number;
  title: string;
  subtitle: string;
  phase: StudyPhase;
  dates: string[];
  doneCount: number;
  totalCount: number;
  pct: number;
  chapters: WeekChapterItem[];
  compulsoryExams: WeekExamItem[];
  revisions: WeekRevisionItem[];
}

function shortMonthDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function loadCustomExams(): CustomExamEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_EXAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const SNAKE_OFFSETS = [0, 56, 78, 36, -38, -78, -56, 0, 52, 0];
const ROW_STEP_Y = 112;
const SVG_WIDTH = 320;
const SVG_CENTER_X = SVG_WIDTH / 2;

export const RoadmapView: React.FC<RoadmapViewProps> = ({
  onJumpToDayInToday,
  onOpenChapterGuide,
  onPracticeChapter,
}) => {
  const { state, rebalancePlan, rebuildRoadmapSchedule, startExamSession } =
    useStudyStore();
  // null = show full Duolingo winding path; number = transitioned Week X screen
  const [selectedWeekNum, setSelectedWeekNum] = useState<number | null>(null);
  const [customExams, setCustomExams] = useState<CustomExamEntry[]>(() =>
    loadCustomExams()
  );
  const [examFormOpen, setExamFormOpen] = useState(false);
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState<SubjectId>('maths');
  const [examDate, setExamDate] = useState(state.activeDate);
  const [examMarks, setExamMarks] = useState('40');
  const [launchingExamId, setLaunchingExamId] = useState<string | null>(null);
  const [examLaunchError, setExamLaunchError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_EXAMS_STORAGE_KEY, JSON.stringify(customExams));
    } catch {
      // Ignore storage errors
    }
  }, [customExams]);

  const allDates = useMemo(() => getAllRoadmapDates(), []);

  // Build clean 10-Week summary (Tests, Revisions, Chapters, Progress)
  const weeks: RoadmapWeek[] = useMemo(() => {
    const blocksByDate = new Map<string, ScheduleBlock[]>();
    for (const blk of state.schedule) {
      const list = blocksByDate.get(blk.date) ?? [];
      list.push(blk);
      blocksByDate.set(blk.date, list);
    }

    const result: RoadmapWeek[] = [];
    for (let i = 0; i < allDates.length; i += 7) {
      const weekDates = allDates.slice(i, i + 7);
      const weekNumber = Math.floor(i / 7) + 1;
      const weekBlocks: ScheduleBlock[] = [];
      for (const d of weekDates) {
        weekBlocks.push(...(blocksByDate.get(d) ?? []));
      }

      const doneCount = weekBlocks.filter((b) => b.completed).length;
      const totalCount = weekBlocks.length;
      const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

      // 1. Unique Chapters Covered
      const chapMap = new Map<string, WeekChapterItem>();
      for (const b of weekBlocks) {
        if (b.kind === 'englishMicro' || b.kind === 'sundayEnglish' || b.kind === 'mock') {
          continue;
        }
        const key = b.chapterId ?? b.chapterName.replace(' (Recall Check)', '');
        const cur = chapMap.get(key) ?? {
          chapterId: b.chapterId,
          name: b.chapterName.replace(' (Recall Check)', ''),
          subjectId: b.subjectId,
          done: 0,
          total: 0,
        };
        cur.total += 1;
        if (b.completed) cur.done += 1;
        chapMap.set(key, cur);
      }

      // 2. Compulsory Weekly / Sprint Exams
      const compulsoryExams: WeekExamItem[] = [];
      for (const b of weekBlocks) {
        if (b.kind === 'mock') {
          compulsoryExams.push({
            id: b.id,
            blockId: b.id,
            date: b.date,
            title: b.chapterName,
            subjectId: b.subjectId,
            kind: 'Compulsory',
            maxMarks: b.stageLabel?.includes('40m')
              ? 40
              : SUBJECT_MAP[b.subjectId].theoryMarks,
            testScopeChapterIds: b.testScopeChapterIds,
            completed: b.completed,
          });
        } else if (b.kind === 'sundayEnglish') {
          compulsoryExams.push({
            id: b.id,
            date: b.date,
            title: 'Sunday English Checkpoint (+1h)',
            subjectId: 'english',
            kind: 'Compulsory',
            completed: b.completed,
          });
        }
      }
      if (compulsoryExams.length === 0) {
        const sundayInWeek =
          weekDates.find((d) => isSundayDate(d)) ?? weekDates[weekDates.length - 1];
        compulsoryExams.push({
          id: `comp-wk-${weekNumber}`,
          date: sundayInWeek,
          title: `Week ${weekNumber} Compulsory Assessment`,
          subjectId: 'maths',
          kind: 'Compulsory',
        });
      }

      // 3. Concise Revision Schedule
      const revByDate = new Map<string, WeekRevisionItem>();
      for (const b of weekBlocks) {
        if (b.kind === 'writtenRecall' || b.stageLabel === 'Rapid Revision') {
          if (!revByDate.has(b.date)) {
            revByDate.set(b.date, {
              date: b.date,
              label: isSundayDate(b.date) ? 'Weekly Revision' : b.stageLabel,
              focus: b.chapterName.replace(' (Recall Check)', ''),
            });
          }
        }
      }
      if (revByDate.size === 0 && weekDates.length > 0) {
        const revDate = weekDates[Math.max(0, weekDates.length - 2)];
        revByDate.set(revDate, {
          date: revDate,
          label: 'Weekly Recap',
          focus: 'Formulas & PYQ keywords review',
        });
      }

      const midDate = weekDates[Math.floor(weekDates.length / 2)] ?? weekDates[0];
      const phase = getPhaseForDate(midDate);
      const phaseSubtitle =
        phase === 'phase1'
          ? 'Phase 1 · Dec 14–25 (4.5–5h Eve)'
          : weekNumber === Math.ceil(allDates.length / 7)
          ? 'Final Week · Target Jan 31 Lock'
          : 'Phase 2 · Home 8–9h/day';

      result.push({
        weekNumber,
        title: `Week ${weekNumber}`,
        subtitle: phaseSubtitle,
        phase,
        dates: weekDates,
        doneCount,
        totalCount,
        pct,
        chapters: Array.from(chapMap.values()),
        compulsoryExams,
        revisions: Array.from(revByDate.values()).slice(0, 4),
      });
    }
    return result;
  }, [allDates, state.schedule]);

  const selectedWeek = useMemo(
    () =>
      selectedWeekNum !== null
        ? weeks.find((w) => w.weekNumber === selectedWeekNum) ?? null
        : null,
    [selectedWeekNum, weeks]
  );

  useEffect(() => {
    if (selectedWeek && !selectedWeek.dates.includes(examDate)) {
      setExamDate(selectedWeek.dates[selectedWeek.dates.length - 1] ?? state.activeDate);
    }
  }, [selectedWeek, examDate, state.activeDate]);

  const roadmapProgress = useMemo(() => {
    const totalBlocks = state.schedule.length;
    const completedBlocks = state.schedule.filter((b) => b.completed).length;
    const overallPct =
      totalBlocks > 0 ? Math.round((completedBlocks / totalBlocks) * 100) : 0;

    const byPhase = (phase: StudyPhase) => {
      const items = state.schedule.filter((b) => getPhaseForDate(b.date) === phase);
      const done = items.filter((b) => b.completed).length;
      return items.length > 0 ? Math.round((done / items.length) * 100) : 0;
    };

    return {
      totalBlocks,
      completedBlocks,
      overallPct,
      phase1: byPhase('phase1'),
      phase2: byPhase('phase2'),
    };
  }, [state.schedule]);

  const daysToJan31 = Math.max(1, getDaysRemaining(state.activeDate));
  const coreSubjectsCountdown = useMemo(() => {
    const coreIds: SubjectId[] = ['maths', 'science', 'sst', 'english', 'kannada'];
    return coreIds.map((sid) => {
      const chs = CHAPTERS.filter((c) => c.subjectId === sid);
      const totalChapters = chs.length;
      const chaptersDone = chs.filter((c) => {
        const prog = state.chapterProgress[c.id];
        return prog && STAGE_ORDER.every((st) => Boolean(prog.stages?.[st]));
      }).length;
      const totalStages = totalChapters * STAGE_ORDER.length;
      const doneStages = chs.reduce((acc, c) => {
        const prog = state.chapterProgress[c.id];
        return (
          acc +
          STAGE_ORDER.filter((st) => Boolean(prog?.stages?.[st])).length
        );
      }, 0);
      const stagesPct = totalStages > 0 ? Math.round((doneStages / totalStages) * 100) : 0;

      const remainingBlocks = state.schedule.filter(
        (b) =>
          b.subjectId === sid &&
          !b.completed &&
          b.kind !== 'englishMicro' &&
          b.date <= '2027-01-31'
      ).length;

      const pace = remainingBlocks / daysToJan31;
      const paceLabel = pace.toFixed(1);
      const status: { label: 'Ahead' | 'On Track' | 'Tight' | 'Behind'; tone: string } =
        remainingBlocks === 0 || pace <= 0.45
          ? { label: 'Ahead', tone: 'text-emerald-700 dark:text-emerald-300' }
          : pace <= 0.95
          ? { label: 'On Track', tone: 'text-[#181715] dark:text-[#DCD3C4]' }
          : pace <= 1.4
          ? { label: 'Tight', tone: 'text-amber-700 dark:text-amber-300' }
          : { label: 'Behind', tone: 'text-rose-700 dark:text-rose-300' };

      return {
        subject: SUBJECT_MAP[sid],
        chaptersDone,
        totalChapters,
        stagesPct,
        remainingBlocks,
        paceLabel,
        status,
      };
    });
  }, [state.chapterProgress, state.schedule, daysToJan31]);

  const unfinishedUpToActive = state.schedule.filter(
    (b) =>
      b.date <= state.activeDate &&
      !b.completed &&
      b.kind !== 'englishMicro' &&
      b.kind !== 'sundayEnglish'
  ).length;

  const weekCustomExams = useMemo(
    () =>
      selectedWeek
        ? customExams.filter((e) => e.weekNumber === selectedWeek.weekNumber)
        : [],
    [customExams, selectedWeek]
  );

  const handleAddCustomExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWeek) return;
    soundEngine.play('progress');
    const newExam: CustomExamEntry = {
      id: `ce-${Date.now()}`,
      weekNumber: selectedWeek.weekNumber,
      date: examDate,
      subjectId: examSubject,
      title:
        examTitle.trim() || `${SUBJECT_MAP[examSubject].name} Custom Practice Test`,
      maxMarks: Math.max(10, Math.min(80, Number(examMarks) || 40)),
    };
    setCustomExams((prev) => [...prev, newExam]);
    setExamTitle('');
    setExamFormOpen(false);
  };

  const handleDeleteCustomExam = (id: string) => {
    soundEngine.play('tap');
    setCustomExams((prev) => prev.filter((e) => e.id !== id));
  };

  const handleLaunchWeeklyAiTest = async (
    exam: WeekExamItem,
    weekNumber: number
  ) => {
    if (launchingExamId) return;
    soundEngine.play('tap');
    setLaunchingExamId(exam.id);
    setExamLaunchError(null);
    try {
      const session = await buildWeeklyCbseExamSession({
        blockId: exam.blockId,
        weekNumber,
        subjectId: exam.subjectId,
        title: exam.title,
        testScopeChapterIds: exam.testScopeChapterIds,
        modelChoice: 'lite',
      });
      startExamSession(session);
    } catch (err) {
      setExamLaunchError(
        err instanceof Error
          ? err.message
          : 'Could not generate weekly CBSE test.'
      );
    } finally {
      setLaunchingExamId(null);
    }
  };

  // Build winding SVG trail path across the 10 week nodes
  const svgHeight = Math.max(200, (weeks.length - 1) * ROW_STEP_Y + 92);
  const trailPathData = useMemo(() => {
    if (weeks.length === 0) return '';
    const points = weeks.map((_, idx) => ({
      x: SVG_CENTER_X + SNAKE_OFFSETS[idx % SNAKE_OFFSETS.length],
      y: 44 + idx * ROW_STEP_Y,
    }));
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const curr = points[i];
      const midY = (prev.y + curr.y) / 2;
      d += ` C ${prev.x} ${midY}, ${curr.x} ${midY}, ${curr.x} ${curr.y}`;
    }
    return d;
  }, [weeks]);

  return (
    <AnimatePresence mode="wait">
      {selectedWeek === null ? (
        /* SCREEN A: Duolingo-Styled Winding 10-Week Checkpoint Path */
        <motion.div
          key="roadmap-path-screen"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                7-Week Board Journey (Until Jan 31) · Tap Any Week Checkpoint
              </p>
              <h1 className="font-display mt-1 text-xl font-bold tracking-tight text-[#181715] dark:text-[#F3EFE7] sm:text-2xl text-balance">
                02. Weekly Roadmap
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('progress');
                  rebuildRoadmapSchedule();
                }}
                className="stone-btn-ghost min-h-[44px] text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Rebuild Roadmap</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.play('progress');
                  rebalancePlan(state.activeDate);
                }}
                className="stone-btn-ghost min-h-[44px] text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Rebalance Unfinished ({unfinishedUpToActive})</span>
              </button>
            </div>
          </div>

          {/* Overall Roadmap Progress Strip */}
          <section
            aria-label="Roadmap progress"
            className="surface-3d-elevated p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {roadmapProgress.completedBlocks}/{roadmapProgress.totalBlocks} milestones completed
                </span>
              </div>
              <span className="font-mono text-base font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                {roadmapProgress.overallPct}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/12">
              <motion.div
                className="h-full origin-left rounded-full bg-[#181715] dark:bg-[#DCD3C4]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: roadmapProgress.overallPct / 100 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-0.5 text-[11px]">
              <div className="flex items-center justify-between text-[#6B6254] dark:text-[#9D9384]">
                <span>Phase 1 · Dec 14–25 (4.5–5h)</span>
                <span className="font-mono font-semibold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                  {roadmapProgress.phase1}%
                </span>
              </div>
              <div className="flex items-center justify-between text-[#6B6254] dark:text-[#9D9384]">
                <span>Phase 2 · Dec 26–Jan 31 (8–9h)</span>
                <span className="font-mono font-semibold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                  {roadmapProgress.phase2}%
                </span>
              </div>
            </div>
          </section>

          {/* Subject-wise Syllabus Completion Countdown before Jan 31 */}
          <section
            aria-label="Subject completion countdown before Jan 31"
            className="glass-surface p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock
                  className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4]"
                  aria-hidden="true"
                />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[#181715] dark:text-[#F5F1EA]">
                  Syllabus Completion Countdown · Jan 31
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                {daysToJan31}d left
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {coreSubjectsCountdown.map((item) => (
                <div
                  key={item.subject.id}
                  className={`glass-surface-subtle luminous-card subject-aura-${item.subject.id} p-3 space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold ${item.subject.accentColor}`}>
                      {item.subject.name}
                    </span>
                    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${item.status.tone}`}>
                      {item.status.label === 'Ahead' || item.status.label === 'On Track' ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>{item.status.label}</span>
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    <span className="font-mono tabular-nums">
                      {item.chaptersDone}/{item.totalChapters} ch ({item.stagesPct}%)
                    </span>
                    <span className="font-mono tabular-nums">
                      {item.remainingBlocks} blks · {item.paceLabel}/d
                    </span>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/12">
                    <div
                      className="h-full rounded-full bg-[#181715] dark:bg-[#DCD3C4]"
                      style={{ width: `${item.stagesPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Computer Applications (165) is kept outside the 7-week Jan 31 syllabus plan and remains available anytime in Mastery &amp; Question Practice.
            </p>
          </section>

          {/* Animated Winding Duolingo-Style Path */}
          <section
            aria-label="Weekly checkpoint path"
            className="glass-surface px-3 py-6 sm:px-6 overflow-x-hidden"
          >
            <div
              className="relative mx-auto"
              style={{ width: SVG_WIDTH, height: svgHeight }}
            >
              {/* Animated SVG Curved Connector Trail */}
              <svg
                width={SVG_WIDTH}
                height={svgHeight}
                viewBox={`0 0 ${SVG_WIDTH} ${svgHeight}`}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <path
                  d={trailPathData}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray="10 10"
                  className="text-[#1E1C19]/12 dark:text-[#DCD3C4]/14"
                />
                <motion.path
                  d={trailPathData}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
                  className="text-[#181715]/30 dark:text-[#DCD3C4]/30"
                />
              </svg>

              {/* Week Nodes Along the Curve */}
              {weeks.map((wk, idx) => {
                const offsetX = SNAKE_OFFSETS[idx % SNAKE_OFFSETS.length];
                const topY = 44 + idx * ROW_STEP_Y;
                const centerX = SVG_CENTER_X + offsetX;
                const isActiveWeek = wk.dates.includes(state.activeDate);
                const isDone = wk.pct === 100 && wk.totalCount > 0;
                const radius = 32;
                const circumference = 2 * Math.PI * radius;
                const dashOffset = circumference - (wk.pct / 100) * circumference;

                return (
                  <motion.div
                    key={wk.weekNumber}
                    initial={{ opacity: 0, scale: 0.86, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{
                      delay: idx * 0.045,
                      type: 'spring',
                      stiffness: 260,
                      damping: 22,
                    }}
                    style={{
                      left: centerX,
                      top: topY,
                      transform: 'translate(-50%, -39px)',
                    }}
                    className="absolute flex flex-col items-center"
                  >
                    <div className="relative flex items-center justify-center">
                      {isActiveWeek && (
                        <motion.span
                          aria-hidden="true"
                          animate={{
                            scale: [1, 1.16, 1],
                            opacity: [0.45, 0.12, 0.45],
                          }}
                          transition={{
                            duration: 2.2,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          }}
                          className="pointer-events-none absolute h-[84px] w-[84px] rounded-full border-2 border-[#181715]/45 dark:border-[#DCD3C4]/50"
                        />
                      )}

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.07 }}
                        whileTap={{ scale: 0.93 }}
                        onClick={() => {
                          soundEngine.play('tap');
                          setExamFormOpen(false);
                          setSelectedWeekNum(wk.weekNumber);
                        }}
                        aria-label={`Open ${wk.title} details (${wk.pct}% complete)`}
                        className="group relative flex h-[78px] w-[78px] items-center justify-center rounded-full bg-[#F6F3EC]/85 shadow-[0_14px_28px_-10px_rgba(24,22,19,0.4)] backdrop-blur-xl cursor-pointer focus:outline-none dark:bg-[#11100E]/90"
                      >
                        <svg
                          className="absolute inset-0 h-full w-full -rotate-90"
                          viewBox="0 0 78 78"
                          aria-hidden="true"
                        >
                          <circle
                            cx="39"
                            cy="39"
                            r={radius}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="4.5"
                            className="text-[#1E1C19]/12 dark:text-[#DCD3C4]/15"
                          />
                          <motion.circle
                            cx="39"
                            cy="39"
                            r={radius}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            initial={{ strokeDashoffset: circumference }}
                            animate={{ strokeDashoffset: dashOffset }}
                            transition={{
                              duration: 0.75,
                              delay: idx * 0.04,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            className="text-[#181715] dark:text-[#DCD3C4]"
                          />
                        </svg>

                        <div
                          className={`flex h-[58px] w-[58px] flex-col items-center justify-center rounded-full border transition-all ${
                            isActiveWeek
                              ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#F5F1EA] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                              : isDone
                              ? 'border-[#181715]/35 bg-[#EAE3D7] text-[#181715] dark:border-[#DCD3C4]/45 dark:bg-[#23201B] dark:text-[#F5F1EA]'
                              : 'border-[#1E1C19]/18 bg-[#FAF8F4] text-[#181715] group-hover:border-[#181715]/45 dark:border-[#DCD3C4]/22 dark:bg-[#171614] dark:text-[#F3EFE7]'
                          }`}
                        >
                          {isDone ? (
                            <Check className="h-4 w-4 mb-0.5" aria-hidden="true" />
                          ) : isActiveWeek ? (
                            <Sparkles className="h-3.5 w-3.5 mb-0.5" aria-hidden="true" />
                          ) : null}
                          <span className="font-mono text-xs font-bold leading-none">
                            W{wk.weekNumber}
                          </span>
                        </div>
                      </motion.button>
                    </div>

                    <div className="mt-1.5 whitespace-nowrap rounded-full border border-[#1E1C19]/10 bg-[#FAF8F4]/85 px-2.5 py-0.5 text-center backdrop-blur-md dark:border-[#DCD3C4]/14 dark:bg-[#121110]/85">
                      <span className="text-[11px] font-semibold text-[#181715] dark:text-[#F3EFE7]">
                        {wk.title}
                        {isActiveWeek ? ' · Now' : ''}
                      </span>
                      <span className="ml-1.5 font-mono text-[10px] text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                        {wk.pct}%
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>
        </motion.div>
      ) : (
        /* SCREEN B: Dedicated Week X View (Tests Top -> Revision Middle -> Chapters Bottom) */
        <motion.div
          key={`week-detail-${selectedWeek.weekNumber}`}
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 28 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-3xl space-y-4"
        >
          {/* Week X Navigation & Progress Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setSelectedWeekNum(null);
                setExamFormOpen(false);
              }}
              className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Weeks</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedWeek.weekNumber <= 1}
                onClick={() => {
                  soundEngine.play('tap');
                  setExamFormOpen(false);
                  setSelectedWeekNum((w) => (w && w > 1 ? w - 1 : w));
                }}
                aria-label="Previous week"
                className="stone-btn-ghost min-h-[42px] min-w-[42px] px-2.5 disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="px-2 font-mono text-xs font-semibold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
                W{selectedWeek.weekNumber}/{weeks.length}
              </span>
              <button
                type="button"
                disabled={selectedWeek.weekNumber >= weeks.length}
                onClick={() => {
                  soundEngine.play('tap');
                  setExamFormOpen(false);
                  setSelectedWeekNum((w) =>
                    w && w < weeks.length ? w + 1 : w
                  );
                }}
                aria-label="Next week"
                className="stone-btn-ghost min-h-[42px] min-w-[42px] px-2.5 disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <section className="glass-surface p-4 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs text-[#6B6254] dark:text-[#BFB4A0]">
                  {shortMonthDay(selectedWeek.dates[0])} –{' '}
                  {shortMonthDay(selectedWeek.dates[selectedWeek.dates.length - 1])}
                </p>
                <h1 className="font-display mt-1 text-lg font-bold leading-snug text-[#181715] dark:text-[#F5F1EA] sm:text-xl">
                  {selectedWeek.title} · {selectedWeek.subtitle}
                </h1>
              </div>

              <div className="flex items-baseline gap-2 sm:block sm:text-right shrink-0">
                <p className="font-mono text-2xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                  {selectedWeek.pct}%
                </p>
                <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                  {selectedWeek.doneCount}/{selectedWeek.totalCount} steps
                </p>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/12">
              <motion.div
                className="h-full origin-left rounded-full bg-[#181715] dark:bg-[#DCD3C4]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: selectedWeek.pct / 100 }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </section>

          {/* 1. TOP SECTION: Tests & Exams */}
          <motion.section
            aria-label="Week tests and exams"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05, duration: 0.25 }}
            className="glass-surface p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-bold text-[#181715] dark:text-[#F3EFE7]">
                    Tests & Exams
                  </h2>
                  <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    Compulsory checkpoints & custom scheduled tests
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setExamFormOpen((v) => !v);
                }}
                className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{examFormOpen ? 'Cancel' : 'Add Custom Exam'}</span>
              </button>
            </div>

            <AnimatePresence>
              {examFormOpen && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleAddCustomExam}
                  className="glass-surface-subtle overflow-hidden p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <input
                      type="text"
                      value={examTitle}
                      onChange={(e) => setExamTitle(e.target.value)}
                      placeholder="Test title (e.g. Ch 1-3 Unit Test)"
                      className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7] sm:col-span-9"
                    />
                    <input
                      type="number"
                      min={10}
                      max={80}
                      value={examMarks}
                      onChange={(e) => setExamMarks(e.target.value)}
                      aria-label="Max marks"
                      placeholder="Marks"
                      className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 font-mono text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7] sm:col-span-3"
                    />
                  </div>

                  {/* Liquid Glass Subject Selector Chips */}
                  <div>
                    <p className="mb-1.5 text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                      Subject
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SUBJECTS.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setExamSubject(s.id);
                          }}
                          className={`min-h-[34px] rounded-xl px-2.5 text-xs font-medium transition-all cursor-pointer ${
                            examSubject === s.id
                              ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                              : 'border border-[#1E1C19]/15 bg-white/40 text-[#4B453B] dark:border-[#DCD3C4]/15 dark:bg-black/25 dark:text-[#CEC5B6]'
                          }`}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Liquid Glass Date Selector Chips */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {selectedWeek.dates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setExamDate(d);
                          }}
                          className={`min-h-[32px] rounded-lg px-2 font-mono text-[11px] transition-all cursor-pointer ${
                            examDate === d
                              ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                              : 'border border-[#1E1C19]/12 text-[#6B6254] dark:border-[#DCD3C4]/15 dark:text-[#9D9384]'
                          }`}
                        >
                          {shortMonthDay(d)}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      className="stone-btn-primary min-h-[40px] px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Save Test
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {examLaunchError && (
              <div
                role="alert"
                className="glass-surface-subtle flex items-center gap-2 px-3 py-2 text-xs text-[#6B2D26] dark:text-[#F4B8AE]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{examLaunchError}</span>
              </div>
            )}

            <div className="space-y-2">
              {selectedWeek.compulsoryExams.map((ex) => {
                const scopeNames = (ex.testScopeChapterIds ?? [])
                  .map((id) => CHAPTER_MAP[id]?.name)
                  .filter((n): n is string => Boolean(n));
                const isLaunching = launchingExamId === ex.id;
                const canLaunchAiTest = ex.subjectId !== 'english' || Boolean(ex.blockId);

                return (
                  <div
                    key={ex.id}
                    className="glass-surface-subtle flex flex-col gap-2.5 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug text-[#181715] dark:text-[#F3EFE7]">
                        {ex.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                        {shortMonthDay(ex.date)} · {SUBJECT_MAP[ex.subjectId].name}
                        {ex.maxMarks ? ` · ${ex.maxMarks} marks` : ''}
                        {ex.completed ? ' · Completed' : ' · Compulsory'}
                      </p>
                      {scopeNames.length > 0 && (
                        <p className="mt-1 text-[11px] leading-relaxed text-[#5C5447] dark:text-[#BFB4A0]">
                          Syllabus: {scopeNames.join(' · ')}
                        </p>
                      )}
                    </div>

                    {canLaunchAiTest ? (
                      <button
                        type="button"
                        disabled={Boolean(launchingExamId)}
                        onClick={() =>
                          void handleLaunchWeeklyAiTest(ex, selectedWeek.weekNumber)
                        }
                        className="stone-btn-primary min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {isLaunching ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isLaunching
                            ? 'Generating...'
                            : ex.completed
                            ? 'Retake AI Test'
                            : 'Start 40m AI Test'}
                        </span>
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] font-semibold text-[#181715] dark:text-[#DCD3C4] shrink-0">
                        Compulsory
                      </span>
                    )}
                  </div>
                );
              })}

              {weekCustomExams.map((ce) => (
                <div
                  key={ce.id}
                  className="glass-surface-subtle flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      {ce.title}
                    </p>
                    <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                      {shortMonthDay(ce.date)} · {SUBJECT_MAP[ce.subjectId].name} ·{' '}
                      {ce.maxMarks}m · Custom
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomExam(ce.id)}
                    aria-label={`Remove ${ce.title}`}
                    className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </motion.section>

          {/* 2. MIDDLE SECTION: Revision Schedule */}
          <motion.section
            aria-label="Week revision schedule"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.11, duration: 0.25 }}
            className="glass-surface p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#181715] dark:text-[#F3EFE7]">
                  Revision Schedule
                </h2>
                <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  Written recall checks & formula review dates
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selectedWeek.revisions.map((rev) => (
                <div
                  key={rev.date}
                  className="glass-surface-subtle px-3.5 py-2.5 text-xs"
                >
                  <p className="font-mono text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                    {shortMonthDay(rev.date)} · {rev.label}
                  </p>
                  <p className="mt-0.5 truncate font-medium text-[#181715] dark:text-[#F3EFE7]">
                    {rev.focus}
                  </p>
                </div>
              ))}
            </div>
          </motion.section>

          {/* 3. BOTTOM SECTION: Chapters to be Completed */}
          <motion.section
            aria-label="Chapters to be completed"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.17, duration: 0.25 }}
            className="glass-surface p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-bold text-[#181715] dark:text-[#F3EFE7]">
                    Chapters to be Completed ({selectedWeek.chapters.length})
                  </h2>
                  <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    Study workaround guides & chapter PYQs
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  onJumpToDayInToday(selectedWeek.dates[0]);
                }}
                className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Week in Today</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selectedWeek.chapters.map((ch, idx) => {
                const subj = SUBJECT_MAP[ch.subjectId];
                const chapterMeta = ch.chapterId
                  ? CHAPTER_MAP[ch.chapterId]
                  : undefined;
                const isChapDone = ch.done >= ch.total && ch.total > 0;
                return (
                  <div
                    key={`${ch.name}-${idx}`}
                    className="glass-surface-subtle flex flex-col gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`font-semibold leading-snug ${
                          isChapDone
                            ? 'line-through text-[#7B7265]'
                            : 'text-[#181715] dark:text-[#F3EFE7]'
                        }`}
                      >
                        {ch.name}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#6B6254] dark:text-[#9D9384]">
                        {subj.name}
                        {chapterMeta
                          ? ` · ${DIFFICULTY_LIMITS[chapterMeta.difficulty].label} · ${chapterMeta.recommendedTeacher}`
                          : ''}{' '}
                        ·{' '}
                        <span className="font-mono tabular-nums">
                          {ch.done}/{ch.total} steps
                        </span>
                      </p>
                    </div>
                    {ch.chapterId && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            onOpenChapterGuide(ch.chapterId!);
                          }}
                          className="min-h-[34px] px-2 text-xs font-medium text-[#181715] underline-offset-2 hover:underline dark:text-[#DCD3C4] cursor-pointer"
                        >
                          Guide
                        </button>
                        {onPracticeChapter && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.play('tap');
                              onPracticeChapter(ch.chapterId!);
                            }}
                            className="min-h-[34px] px-2 text-xs font-medium text-[#5C5447] underline-offset-2 hover:underline dark:text-[#9D9384] cursor-pointer"
                          >
                            PYQs
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
