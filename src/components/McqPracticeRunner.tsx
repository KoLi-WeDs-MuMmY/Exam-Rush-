import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiModelChoice,
  LostMarkEntry,
  McqQuestion,
  SubjectId,
  TestReviewItem,
} from '../types/study';
import { addDays, getAllRoadmapDates } from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import { saveTestReview } from '../utils/testReviewStorage';
import { LiquidGlassPicker } from './LiquidGlassPicker';
import { MarkdownText } from './MarkdownText';

interface McqPracticeRunnerProps {
  scope: 'mcq' | 'daily' | 'weekly';
  onSavedToLog?: (reviewId?: string) => void;
}

function formatClock(totalSecs: number): string {
  const m = Math.floor(totalSecs / 60);
  const s = totalSecs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const McqPracticeRunner: React.FC<McqPracticeRunnerProps> = ({
  scope,
  onSavedToLog,
}) => {
  const { state, metrics, addMockTest, setAttemptingTest } = useStudyStore();

  const [subjectId, setSubjectId] = useState<SubjectId>('maths');
  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const [chapterId, setChapterId] = useState<string>(
    () => CHAPTERS.find((c) => c.subjectId === 'maths')?.id ?? CHAPTERS[0].id
  );
  const [questionCount, setQuestionCount] = useState<5 | 10>(5);
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');

  const [questions, setQuestions] = useState<McqQuestion[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [inTestSeconds, setInTestSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedReviewId, setSavedReviewId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const answeredCount = Object.keys(answers).length;
  const isAttemptingQuiz =
    questions.length > 0 && answeredCount < questions.length;

  useEffect(() => {
    setAttemptingTest(isAttemptingQuiz);
    return () => setAttemptingTest(false);
  }, [isAttemptingQuiz, setAttemptingTest]);

  useEffect(() => {
    if (!isAttemptingQuiz) return;
    const id = window.setInterval(() => setInTestSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isAttemptingQuiz]);

  const scopePreset = useMemo(() => {
    if (scope === 'daily') {
      const todayIds = Array.from(
        new Set(
          state.schedule
            .filter((b) => b.date === state.activeDate && b.chapterId)
            .map((b) => b.chapterId!)
        )
      );
      const weakIds = metrics.weakChapters.slice(0, 2).map((w) => w.chapterId);
      const mergedIds = Array.from(new Set([...todayIds, ...weakIds])).slice(0, 5);
      const chapters = (
        mergedIds.length > 0
          ? mergedIds.map((id) => CHAPTER_MAP[id]).filter(Boolean)
          : CHAPTERS.filter((c) => c.isHighWeightage).slice(0, 4)
      ).map((c) => ({ id: c.id, name: c.name, subjectId: c.subjectId }));
      return {
        label: "Today's Scheduled + Weak Chapters",
        subjectName: 'Daily Mixed CBSE',
        primarySubjectId: chapters[0]?.subjectId ?? 'maths',
        chapters,
      };
    }

    if (scope === 'weekly') {
      const allDates = getAllRoadmapDates();
      const idx = Math.max(0, allDates.indexOf(state.activeDate));
      const weekIdx = Math.floor(idx / 7);
      const weekDates = new Set(allDates.slice(weekIdx * 7, (weekIdx + 1) * 7));
      const weekChapterIds = Array.from(
        new Set(
          state.schedule
            .filter((b) => weekDates.has(b.date) && b.chapterId)
            .map((b) => b.chapterId!)
        )
      ).slice(0, 6);
      const chapters = (
        weekChapterIds.length > 0
          ? weekChapterIds.map((id) => CHAPTER_MAP[id]).filter(Boolean)
          : CHAPTERS.filter((c) => c.isHighWeightage).slice(0, 5)
      ).map((c) => ({ id: c.id, name: c.name, subjectId: c.subjectId }));
      return {
        label: `Week ${weekIdx + 1} Checkpoint Chapters`,
        subjectName: `Week ${weekIdx + 1} CBSE Revision`,
        primarySubjectId: chapters[0]?.subjectId ?? 'science',
        chapters,
      };
    }

    const chosen = CHAPTER_MAP[chapterId] ?? subjectChapters[0];
    return {
      label: chosen?.name ?? 'Selected Chapter',
      subjectName: SUBJECT_MAP[subjectId].name,
      primarySubjectId: subjectId,
      chapters: chosen
        ? [{ id: chosen.id, name: chosen.name, subjectId: chosen.subjectId }]
        : [],
    };
  }, [
    scope,
    state.schedule,
    state.activeDate,
    metrics.weakChapters,
    chapterId,
    subjectId,
    subjectChapters,
  ]);

  const handleGenerate = async () => {
    if (loading || scopePreset.chapters.length === 0) return;
    soundEngine.play('tap');
    setLoading(true);
    setErrorMsg(null);
    setSavedNotice(null);
    setSavedReviewId(null);
    setQuestions([]);
    setAnswers({});
    setInTestSeconds(0);
    setActiveIdx(0);

    try {
      const res = await fetch('/api/ai/mcq-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope,
          subjectName: scopePreset.subjectName,
          chapters: scopePreset.chapters,
          count: questionCount,
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Could not generate MCQs.');
        return;
      }
      const list: McqQuestion[] = Array.isArray(data.questions) ? data.questions : [];
      if (list.length === 0) {
        soundEngine.play('error');
        setErrorMsg('No MCQs returned. Try again.');
        return;
      }
      soundEngine.play('progress');
      setQuestions(list);
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error reaching MCQ generator.');
    } finally {
      setLoading(false);
    }
  };

  const savePracticeResult = (finalAnswers: Record<string, number>) => {
    if (questions.length === 0) return;

    let correctCount = 0;
    const missedByChapter = new Map<
      string,
      { count: number; notes: string[]; subjectId: SubjectId }
    >();
    const reviewItems: TestReviewItem[] = [];

    for (const q of questions) {
      const picked = finalAnswers[q.id];
      const isCorrect = picked === q.correctIndex;
      if (isCorrect) {
        correctCount++;
      } else if (picked !== undefined) {
        const chId =
          q.chapterId && CHAPTER_MAP[q.chapterId]
            ? q.chapterId
            : scopePreset.chapters[0]?.id ?? CHAPTERS[0].id;
        const chSubj =
          CHAPTER_MAP[chId]?.subjectId ?? scopePreset.primarySubjectId;
        const cur = missedByChapter.get(chId) ?? {
          count: 0,
          notes: [],
          subjectId: chSubj,
        };
        cur.count += 1;
        cur.notes.push(q.questionText.slice(0, 75));
        missedByChapter.set(chId, cur);
      }

      const letters = ['A', 'B', 'C', 'D'];
      reviewItems.push({
        id: q.id,
        type: 'mcq',
        chapterName: q.chapterName,
        questionText: q.questionText,
        maxMarks: 1,
        awardedMarks: isCorrect ? 1 : 0,
        studentAnswer:
          picked !== undefined && q.options[picked]
            ? `${letters[picked]}. ${q.options[picked]}`
            : 'Not answered',
        correctAnswer: q.options[q.correctIndex]
          ? `${letters[q.correctIndex]}. ${q.options[q.correctIndex]}`
          : '',
        explanation: q.explanation,
      });
    }

    const primarySubj = scopePreset.primarySubjectId;
    const maxMarks = SUBJECT_MAP[primarySubj].theoryMarks;
    const totalQ = questions.length;
    const scaledScore = Math.max(
      0,
      Math.min(maxMarks, Math.round((correctCount / totalQ) * maxMarks))
    );

    const perQuestionLost = Math.max(1, Math.round(maxMarks / totalQ));
    const lostMarks: LostMarkEntry[] = Array.from(missedByChapter.entries()).map(
      ([chId, info], idx) => ({
        id: `lm-${Date.now()}-${idx}`,
        chapterId: chId,
        marksLost: Math.min(maxMarks, info.count * perQuestionLost),
        reason: info.subjectId === 'english' ? 'English Framing' : 'Concept Gap',
        note: `Missed ${info.count} ${scope.toUpperCase()} Qs · ${info.notes[0] ?? ''}`.slice(
          0,
          260
        ),
      })
    );

    const scopeLabel =
      scope === 'daily'
        ? `Daily Practice (${addDays(state.activeDate, 0)})`
        : scope === 'weekly'
        ? 'Weekly Practice Drill'
        : `MCQ Drill · ${scopePreset.label}`;

    addMockTest({
      subjectId: primarySubj,
      paperTitle: `${scopeLabel} · ${correctCount}/${totalQ} correct`,
      date: state.activeDate,
      score: scaledScore,
      maxMarks,
      lostMarks,
    });

    const revId = `mcq-rev-${Date.now()}`;
    saveTestReview({
      id: revId,
      title: scopeLabel,
      date: state.activeDate,
      subjectId: primarySubj,
      score: correctCount,
      maxMarks: totalQ,
      difficultyTier: `${totalQ} MCQs · ${formatClock(inTestSeconds)}`,
      source: 'mcq',
      items: reviewItems,
    });

    setSavedReviewId(revId);
    setSavedNotice(
      `Saved ${correctCount}/${totalQ} (${Math.round(
        (correctCount / totalQ) * 100
      )}%) to Recent Tests & Mock Log.`
    );
  };

  const handleSelectOption = (q: McqQuestion, optIdx: number) => {
    if (answers[q.id] !== undefined) return;
    const isCorrect = optIdx === q.correctIndex;
    soundEngine.play(isCorrect ? 'progress' : 'error');

    const nextAnswers = { ...answers, [q.id]: optIdx };
    setAnswers(nextAnswers);

    if (Object.keys(nextAnswers).length === questions.length && !savedNotice) {
      savePracticeResult(nextAnswers);
    }
  };

  const currentQ = questions[activeIdx] ?? null;
  const correctTotal = questions.filter(
    (q) => answers[q.id] === q.correctIndex
  ).length;

  return (
    <div className="space-y-4">
      {/* Structured Liquid Glass Setup Card */}
      <section className="glass-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
              Chapter MCQ Practice
            </h2>
            <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
              {scopePreset.label} · Auto-saves full Q&amp;A review
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setModelChoice('lite');
              }}
              className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-medium cursor-pointer ${
                modelChoice === 'lite'
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'text-[#5C5447] dark:text-[#9D9384]'
              }`}
            >
              Flash Lite
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setModelChoice('flash');
              }}
              className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-medium cursor-pointer ${
                modelChoice === 'flash'
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'text-[#5C5447] dark:text-[#9D9384]'
              }`}
            >
              Gemini 4
            </button>
          </div>
        </div>

        {scope === 'mcq' && (
          <LiquidGlassPicker
            subjectId={subjectId}
            onChangeSubject={(next) => {
              setSubjectId(next);
              const first = CHAPTERS.find((c) => c.subjectId === next);
              if (first) setChapterId(first.id);
            }}
            chapterId={chapterId}
            onChangeChapter={setChapterId}
          />
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75 sm:col-span-5">
            {([5, 10] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setQuestionCount(cnt);
                }}
                className={`min-h-[38px] rounded-lg font-mono text-xs font-semibold cursor-pointer ${
                  questionCount === cnt
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                {cnt} MCQs
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="stone-btn-primary min-h-[46px] text-xs whitespace-nowrap sm:col-span-7 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Building Quiz...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {questions.length > 0 ? 'Generate New Quiz' : 'Start MCQ Practice'}
                </span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
            {errorMsg}
          </p>
        )}
      </section>

      {savedNotice && (
        <div className="glass-surface-subtle flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[#181715] dark:text-[#F5F1EA]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </span>
          {onSavedToLog && (
            <button
              type="button"
              onClick={() => onSavedToLog(savedReviewId ?? undefined)}
              className="font-semibold underline underline-offset-2 cursor-pointer"
            >
              Open Full Review
            </button>
          )}
        </div>
      )}

      {/* Elevated Single Focused MCQ Stage */}
      {currentQ ? (
        <section className="glass-surface p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => {
                soundEngine.play('tap');
                setActiveIdx((i) => Math.max(0, i - 1));
              }}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prev</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-bold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
                Q{activeIdx + 1}/{questions.length} · Score {correctTotal}/{answeredCount}
              </span>
              <span
                aria-label="In-test timer"
                className="inline-flex items-center gap-1 font-mono text-xs text-[#6B6254] dark:text-[#BFB4A0] tabular-nums"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatClock(inTestSeconds)}</span>
              </span>
            </div>

            <button
              type="button"
              disabled={activeIdx >= questions.length - 1}
              onClick={() => {
                soundEngine.play('tap');
                setActiveIdx((i) => Math.min(questions.length - 1, i + 1));
              }}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs disabled:opacity-35 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="glass-surface-subtle p-4 space-y-2">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
              {currentQ.chapterName} · 1 Mark MCQ
            </p>
            <div className="text-sm font-semibold leading-relaxed text-[#181715] dark:text-[#F5F1EA] sm:text-base">
              <MarkdownText text={currentQ.questionText} />
            </div>
          </div>

          <div className="space-y-2.5">
            {currentQ.options.map((opt, idx) => {
              const chosenIdx = answers[currentQ.id];
              const isRevealed = chosenIdx !== undefined;
              const isSelected = chosenIdx === idx;
              const isCorrectOpt = idx === currentQ.correctIndex;
              const letter = ['A', 'B', 'C', 'D'][idx] ?? String(idx + 1);

              let cls =
                'border-[#1E1C19]/12 bg-[#FAF8F4]/72 text-[#181715] hover:border-[#181715]/35 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/72 dark:text-[#F3EFE7]';
              if (isRevealed) {
                if (isCorrectOpt) {
                  cls =
                    'border-[#181715] bg-[#181715] text-[#F6F3EC] shadow-[0_12px_26px_-10px_rgba(24,22,19,0.5)] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]';
                } else if (isSelected) {
                  cls =
                    'border-[#1E1C19]/40 bg-[#EDE8DF] text-[#5C5447] line-through dark:border-[#DCD3C4]/30 dark:bg-[#23201B] dark:text-[#9D9384]';
                } else {
                  cls =
                    'border-[#1E1C19]/10 bg-transparent text-[#7B7265] opacity-60 dark:border-[#DCD3C4]/10 dark:text-[#847B6E]';
                }
              }

              return (
                <motion.button
                  key={idx}
                  type="button"
                  whileTap={isRevealed ? undefined : { scale: 0.99 }}
                  disabled={isRevealed}
                  onClick={() => handleSelectOption(currentQ, idx)}
                  className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-xs font-medium transition-all cursor-pointer disabled:cursor-default sm:text-sm ${cls}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1E1C19]/8 font-mono text-xs font-bold dark:bg-[#DCD3C4]/12">
                      {letter}
                    </span>
                    <span className="min-w-0 flex-1">{opt}</span>
                  </div>
                  {isRevealed && isCorrectOpt && (
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  {isRevealed && isSelected && !isCorrectOpt && (
                    <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </motion.button>
              );
            })}
          </div>

          <AnimatePresence>
            {answers[currentQ.id] !== undefined && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-surface-subtle p-3.5 text-xs text-[#4B453B] dark:text-[#CEC5B6]"
              >
                <MarkdownText text={`**Explanation:** ${currentQ.explanation}`} />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      ) : null}
    </div>
  );
};
