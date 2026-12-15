import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Grid3X3,
  HelpCircle,
  Loader2,
  PenTool,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { ENGLISH_PILLAR_META } from '../data/englishCurriculumData';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiModelChoice,
  EnglishGrammarPillar,
  ExamSessionQuestion,
  LostMarkEntry,
  SavedTestReview,
  TestReviewItem,
  WrongQuestionEntry,
} from '../types/study';
import { CompressedPhoto } from '../utils/imageCompress';
import { soundEngine } from '../utils/soundEngine';
import { saveTestReview } from '../utils/testReviewStorage';
import { MarkdownText } from './MarkdownText';
import { PhotoSnapModal } from './PhotoSnapModal';
import { QuestionDiagram } from './QuestionDiagram';

const MAX_ANSWER_CHARS = 1500;

function formatClock(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const FullScreenExamArena: React.FC = () => {
  const {
    state,
    activeExamSession,
    exitExamSession,
    addMockTest,
    recordWrongQuestions,
    markWrongQuestionMastered,
    saveEnglishDiagnosticResult,
    toggleScheduleBlock,
  } = useStudyStore();

  const [activeIdx, setActiveIdx] = useState(0);
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});
  const [writtenAnswers, setWrittenAnswers] = useState<Record<string, string>>(
    {}
  );
  const [writtenPhotos, setWrittenPhotos] = useState<
    Record<string, CompressedPhoto[]>
  >({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [showHint, setShowHint] = useState(false);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [scratchOpen, setScratchOpen] = useState(false);
  const [scratchNotes, setScratchNotes] = useState('');
  const [snapOpen, setSnapOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');
  const [inTestSeconds, setInTestSeconds] = useState(0);
  const [gradingStatus, setGradingStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedReview, setCompletedReview] =
    useState<SavedTestReview | null>(null);
  const [diagnosticBreakdown, setDiagnosticBreakdown] = useState<Record<
    EnglishGrammarPillar,
    { correct: number; total: number }
  > | null>(null);
  const [expandedReviewIdx, setExpandedReviewIdx] = useState<number>(0);

  // Canvas scratchpad refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const items: ExamSessionQuestion[] = activeExamSession?.items ?? [];
  const currentItem = items[activeIdx] ?? null;

  // Reset local exam state whenever a new exam session starts
  useEffect(() => {
    setActiveIdx(0);
    setMcqAnswers({});
    setWrittenAnswers({});
    setWrittenPhotos({});
    setFlaggedIds({});
    setShowHint(false);
    setPaletteOpen(false);
    setScratchOpen(false);
    setScratchNotes('');
    setConfirmExitOpen(false);
    setInTestSeconds(0);
    setGradingStatus(null);
    setErrorMsg(null);
    setCompletedReview(null);
    setDiagnosticBreakdown(null);
    setExpandedReviewIdx(0);
  }, [activeExamSession?.id]);

  // Independent in-test stopwatch
  useEffect(() => {
    if (!activeExamSession || completedReview) return;
    const id = window.setInterval(() => {
      setInTestSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeExamSession, completedReview]);

  const answeredCount = useMemo(
    () =>
      items.filter((it) =>
        it.type === 'mcq'
          ? mcqAnswers[it.id] !== undefined
          : Boolean(
              (writtenAnswers[it.id] ?? '').trim() ||
                (writtenPhotos[it.id]?.length ?? 0) > 0
            )
      ).length,
    [items, mcqAnswers, writtenAnswers, writtenPhotos]
  );

  const flaggedCount = useMemo(
    () => Object.values(flaggedIds).filter(Boolean).length,
    [flaggedIds]
  );

  if (!activeExamSession) return null;

  const isQuestionAnswered = (it: ExamSessionQuestion) =>
    it.type === 'mcq'
      ? mcqAnswers[it.id] !== undefined
      : Boolean(
          (writtenAnswers[it.id] ?? '').trim() ||
            (writtenPhotos[it.id]?.length ?? 0) > 0
        );

  const handleToggleFlag = (id: string) => {
    soundEngine.play('tap');
    setFlaggedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Scratchpad drawing handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#181715';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearScratchCanvas = () => {
    soundEngine.play('tap');
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSubmitAndGrade = async () => {
    if (items.length === 0 || gradingStatus) return;
    soundEngine.play('tap');
    setErrorMsg(null);

    const subj = SUBJECT_MAP[activeExamSession.subjectId];
    const reviewItems: TestReviewItem[] = [];
    const wrongCaptureQueue: Omit<
      WrongQuestionEntry,
      'createdAt' | 'wrongCount' | 'mastered'
    >[] = [];
    const missedByChapter = new Map<
      string,
      { lost: number; notes: string[]; reason: LostMarkEntry['reason'] }
    >();

    const pillarAgg: Record<
      EnglishGrammarPillar,
      { correct: number; total: number }
    > = {
      tenses: { correct: 0, total: 0 },
      modals: { correct: 0, total: 0 },
      determiners: { correct: 0, total: 0 },
      concord: { correct: 0, total: 0 },
      reported: { correct: 0, total: 0 },
    };

    let totalAwarded = 0;
    let totalRawMax = 0;

    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        totalRawMax += item.marks;
        const safeChapterId =
          item.chapterId && CHAPTER_MAP[item.chapterId]
            ? item.chapterId
            : CHAPTERS.find((c) => c.subjectId === item.subjectId)?.id ??
              CHAPTERS[0].id;
        const itemSubject = SUBJECT_MAP[item.subjectId] ?? subj;

        if (item.type === 'mcq') {
          const picked = mcqAnswers[item.id];
          const correctIdx = item.correctIndex ?? 0;
          const isCorrect = picked === correctIdx;
          const awarded = isCorrect ? item.marks : 0;
          totalAwarded += awarded;

          if (item.pillar) {
            pillarAgg[item.pillar].total += 1;
            if (isCorrect) pillarAgg[item.pillar].correct += 1;
          }

          const pickedText =
            picked !== undefined && item.options?.[picked]
              ? `${['A', 'B', 'C', 'D'][picked]}. ${item.options[picked]}`
              : 'Not answered';
          const correctText = item.options?.[correctIdx]
            ? `${['A', 'B', 'C', 'D'][correctIdx]}. ${item.options[correctIdx]}`
            : item.modelAnswer;

          if (activeExamSession.source === 'mistake_retry' && isCorrect) {
            markWrongQuestionMastered(item.id);
          } else if (!isCorrect) {
            const cur = missedByChapter.get(safeChapterId) ?? {
              lost: 0,
              notes: [],
              reason:
                item.subjectId === 'english'
                  ? 'English Framing'
                  : 'Concept Gap',
            };
            cur.lost += item.marks;
            cur.notes.push(item.questionText.slice(0, 70));
            missedByChapter.set(safeChapterId, cur);

            wrongCaptureQueue.push({
              id: item.id,
              source:
                activeExamSession.source === 'mistake_retry'
                  ? 'mcq'
                  : activeExamSession.source,
              subjectId: item.subjectId,
              chapterId: safeChapterId,
              chapterName: item.chapterName,
              type: 'mcq',
              marks: item.marks,
              questionText: item.questionText,
              options: item.options,
              correctIndex: item.correctIndex,
              studentAnswer: pickedText,
              correctAnswer: correctText,
              explanation: item.explanation,
            });
          }

          reviewItems.push({
            id: item.id,
            type: 'mcq',
            chapterName: item.chapterName,
            questionText: item.questionText,
            maxMarks: item.marks,
            awardedMarks: awarded,
            studentAnswer: pickedText,
            correctAnswer: correctText,
            explanation: item.explanation,
            diagram: item.diagram,
          });
          continue;
        }

        // Written answer (supports up to 4 handwritten photos + typed text)
        const textAns = (writtenAnswers[item.id] ?? '').trim();
        const photos = writtenPhotos[item.id] ?? [];

        if (!textAns && photos.length === 0) {
          const cur = missedByChapter.get(safeChapterId) ?? {
            lost: 0,
            notes: [],
            reason: 'Concept Gap',
          };
          cur.lost += item.marks;
          cur.notes.push(`Skipped ${item.marks}m Q`);
          missedByChapter.set(safeChapterId, cur);

          wrongCaptureQueue.push({
            id: item.id,
            source:
              activeExamSession.source === 'mistake_retry'
                ? 'pyq'
                : activeExamSession.source,
            subjectId: item.subjectId,
            chapterId: safeChapterId,
            chapterName: item.chapterName,
            type: 'written',
            marks: item.marks,
            questionText: item.questionText,
            studentAnswer: 'Not answered',
            correctAnswer: item.modelAnswer,
            explanation: item.explanation,
            hint: item.hint,
            keyPoints: item.keyPoints,
          });

          reviewItems.push({
            id: item.id,
            type: 'written',
            chapterName: item.chapterName,
            questionText: item.questionText,
            maxMarks: item.marks,
            awardedMarks: 0,
            studentAnswer: 'Not answered',
            correctAnswer: item.modelAnswer,
            explanation: item.explanation,
            diagram: item.diagram,
          });
          continue;
        }

        setGradingStatus(`Grading Q${i + 1}/${items.length}...`);

        const res = await fetch('/api/ai/practice-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subjectName: itemSubject.name,
            chapterName: item.chapterName,
            questionText: item.questionText,
            marks: item.marks,
            modelAnswer: item.modelAnswer,
            keyPoints: item.keyPoints ?? [],
            studentAnswer: textAns.slice(0, MAX_ANSWER_CHARS),
            images: photos.map((p) => ({
              base64: p.base64,
              mimeType: p.mimeType,
            })),
            modelChoice,
          }),
        });

        const grade = await res.json();
        if (!res.ok) {
          throw new Error(grade.error || `Failed grading Q${i + 1}.`);
        }

        const awarded = Math.max(
          0,
          Math.min(item.marks, Number(grade.scoreAwarded) || 0)
        );
        totalAwarded += awarded;

        if (activeExamSession.source === 'mistake_retry' && awarded >= item.marks) {
          markWrongQuestionMastered(item.id);
        } else if (awarded < item.marks) {
          const cur = missedByChapter.get(safeChapterId) ?? {
            lost: 0,
            notes: [],
            reason:
              item.subjectId === 'english'
                ? 'English Framing'
                : 'Concept Gap',
          };
          cur.lost += Math.max(0.5, item.marks - awarded);
          cur.notes.push(grade.verdict || item.chapterName);
          missedByChapter.set(safeChapterId, cur);

          wrongCaptureQueue.push({
            id: item.id,
            source:
              activeExamSession.source === 'mistake_retry'
                ? 'pyq'
                : activeExamSession.source,
            subjectId: item.subjectId,
            chapterId: safeChapterId,
            chapterName: item.chapterName,
            type: 'written',
            marks: item.marks,
            questionText: item.questionText,
            studentAnswer:
              textAns ||
              `Submitted ${photos.length} handwritten notebook page(s)`,
            correctAnswer: grade.improvedAnswer || item.modelAnswer,
            explanation: grade.conceptFeedback || item.explanation,
            hint: item.hint,
            keyPoints: item.keyPoints,
          });
        }

        reviewItems.push({
          id: item.id,
          type: 'written',
          chapterName: item.chapterName,
          questionText: item.questionText,
          maxMarks: item.marks,
          awardedMarks: awarded,
          studentAnswer:
            textAns || `Submitted ${photos.length} handwritten notebook page(s)`,
          photoThumb: photos[0]?.thumbUrl,
          correctAnswer: grade.improvedAnswer || item.modelAnswer,
          explanation: grade.conceptFeedback || item.explanation,
          englishFix: grade.englishFix,
          stepBreakdown: Array.isArray(grade.stepBreakdown)
            ? grade.stepBreakdown
            : undefined,
          diagram: item.diagram,
        });
      }

      if (wrongCaptureQueue.length > 0) {
        recordWrongQuestions(wrongCaptureQueue);
      }

      const roundedAwarded = Math.round(totalAwarded * 10) / 10;
      const safeRawMax = Math.max(1, totalRawMax);

      if (activeExamSession.source === 'english_diagnostic') {
        saveEnglishDiagnosticResult(roundedAwarded, safeRawMax, pillarAgg);
        setDiagnosticBreakdown(pillarAgg);
      } else if (activeExamSession.source !== 'mistake_retry') {
        const maxTheory = subj.theoryMarks;
        const scaledScore = Math.max(
          0,
          Math.min(maxTheory, Math.round((totalAwarded / safeRawMax) * maxTheory))
        );

        const lostMarks: LostMarkEntry[] = Array.from(
          missedByChapter.entries()
        ).map(([chId, info], idx) => ({
          id: `lm-${Date.now()}-${idx}`,
          chapterId: chId,
          marksLost: Math.min(
            maxTheory,
            Math.max(1, Math.round((info.lost / safeRawMax) * maxTheory))
          ),
          reason: info.reason,
          note: info.notes.join(' · ').slice(0, 260) || 'Revise weak steps.',
        }));

        addMockTest({
          subjectId: activeExamSession.subjectId,
          paperTitle: `${activeExamSession.title} (${roundedAwarded}/${safeRawMax})`,
          date: state.activeDate,
          score: scaledScore,
          maxMarks: maxTheory,
          lostMarks,
        });
      }

      const savedReview: SavedTestReview = {
        id: `rev-${Date.now()}`,
        title: activeExamSession.title,
        date: state.activeDate,
        subjectId: activeExamSession.subjectId,
        score: roundedAwarded,
        maxMarks: safeRawMax,
        difficultyTier: activeExamSession.difficultyTier,
        source: activeExamSession.source,
        items: reviewItems,
      };

      saveTestReview(savedReview);
      if (activeExamSession.onCompleteCallbackId?.startsWith('complete-block:')) {
        const blkId = activeExamSession.onCompleteCallbackId.replace('complete-block:', '');
        const targetBlk = state.schedule.find((b) => b.id === blkId);
        if (targetBlk && !targetBlk.completed) {
          toggleScheduleBlock(blkId, false);
        }
      }
      soundEngine.play('progress');
      setCompletedReview(savedReview);
      setPaletteOpen(false);
      setScratchOpen(false);
    } catch (err) {
      soundEngine.play('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Error while grading paper.'
      );
    } finally {
      setGradingStatus(null);
    }
  };

  // COMPLETION & DETAILED STEP-MARKING REPORT SCREEN
  if (completedReview) {
    const pct = Math.round(
      (completedReview.score / Math.max(1, completedReview.maxMarks)) * 100
    );

    return (
      <div className="min-h-screen w-full px-3 py-5 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl space-y-5">
          <section className="glass-surface p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Exam Graded · Saved to Recent Tests</span>
                </span>
                <h1 className="mt-1 font-display text-lg font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-xl">
                  {completedReview.title}
                </h1>
                <p className="mt-0.5 font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                  Time taken: {formatClock(inTestSeconds)} · Wrong items saved to Vault
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-3xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                  {completedReview.score}/{completedReview.maxMarks}
                </p>
                <p className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                  {pct}% Accuracy
                </p>
              </div>
            </div>

            {diagnosticBreakdown && (
              <div className="glass-surface-subtle p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                  5-Pillar English Grammar Breakdown
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    Object.keys(ENGLISH_PILLAR_META) as EnglishGrammarPillar[]
                  ).map((pillar) => {
                    const stats = diagnosticBreakdown[pillar];
                    const pPct =
                      stats.total > 0
                        ? Math.round((stats.correct / stats.total) * 100)
                        : 0;
                    return (
                      <div key={pillar} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#181715] dark:text-[#EDE8DF]">
                            {ENGLISH_PILLAR_META[pillar].shortLabel}
                          </span>
                          <span className="font-mono text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                            {stats.correct}/{stats.total} ({pPct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/15">
                          <div
                            className="h-full rounded-full bg-[#181715] dark:bg-[#DCD3C4]"
                            style={{ width: `${pPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                exitExamSession();
              }}
              className="stone-btn-primary min-h-[46px] w-full text-xs cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Return to Study Workspace</span>
            </button>
          </section>

          {/* Per-Question Breakdown */}
          <section className="space-y-2.5">
            {completedReview.items.map((revItem, idx) => {
              const isOpen = expandedReviewIdx === idx;
              const isFull = revItem.awardedMarks >= revItem.maxMarks;
              return (
                <article
                  key={revItem.id}
                  className="glass-surface overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setExpandedReviewIdx(isOpen ? -1 : idx);
                    }}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                        Q{idx + 1} · {revItem.chapterName} ·{' '}
                        {revItem.type === 'mcq' ? 'MCQ' : 'Written'}
                      </p>
                      <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                        {revItem.questionText.replace(/\$/g, '')}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                        isFull
                          ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                          : 'border border-[#1E1C19]/20 text-[#181715] dark:border-[#DCD3C4]/25 dark:text-[#DCD3C4]'
                      }`}
                    >
                      {revItem.awardedMarks}/{revItem.maxMarks}m
                    </span>
                  </button>

                  {isOpen && (
                    <div className="space-y-3 border-t border-[#1E1C19]/10 px-4 py-4 dark:border-[#DCD3C4]/12">
                      <div className="font-exam text-[#181715] dark:text-[#F5F1EA]">
                        <MarkdownText text={revItem.questionText} />
                      </div>
                      <QuestionDiagram spec={revItem.diagram} />

                      <div className="glass-surface-subtle p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                          Your Answer
                        </p>
                        {revItem.photoThumb && (
                          <img
                            src={revItem.photoThumb}
                            alt="Submitted page thumbnail"
                            className="max-h-36 rounded-lg border border-[#1E1C19]/15 object-contain"
                          />
                        )}
                        <p className="text-xs text-[#181715] dark:text-[#F3EFE7]">
                          {revItem.studentAnswer}
                        </p>
                      </div>

                      {revItem.stepBreakdown &&
                        revItem.stepBreakdown.length > 0 && (
                          <div className="glass-surface-subtle p-3 space-y-2">
                            <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                              CBSE Step-Marking Rubric
                            </p>
                            <div className="divide-y divide-[#1E1C19]/10 dark:divide-[#DCD3C4]/10">
                              {revItem.stepBreakdown.map((sb, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="flex items-start justify-between gap-3 py-1.5 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                      {sb.step}
                                    </p>
                                    <p className="text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                                      {sb.feedback}
                                    </p>
                                  </div>
                                  <span className="shrink-0 font-mono font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                                    {sb.marksAwarded}/{sb.maxMarks}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      <div className="glass-surface-subtle p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                          Model Answer &amp; Explanation
                        </p>
                        <div className="text-xs text-[#181715] dark:text-[#F3EFE7]">
                          <MarkdownText text={revItem.correctAnswer} />
                        </div>
                        <div className="border-t border-[#1E1C19]/10 pt-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/10 dark:text-[#CEC5B6]">
                          <MarkdownText text={revItem.explanation} />
                        </div>
                        {revItem.englishFix && (
                          <div className="border-t border-[#1E1C19]/10 pt-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/10 dark:text-[#CEC5B6]">
                            <MarkdownText
                              text={`**English Framing Fix:** ${revItem.englishFix}`}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      </div>
    );
  }

  const currentPhotos = currentItem ? writtenPhotos[currentItem.id] ?? [] : [];

  return (
    <div className="min-h-screen w-full flex flex-col">
      {/* Sticky Distraction-Free Exam Header */}
      <header className="glass-chrome sticky top-0 z-30 border-b px-3 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                if (answeredCount > 0) {
                  setConfirmExitOpen((v) => !v);
                } else {
                  exitExamSession();
                }
              }}
              className="stone-btn-ghost min-h-[42px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Exit</span>
            </button>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                {activeExamSession.title}
              </p>
              <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                Q{activeIdx + 1} of {items.length} · {answeredCount} answered
                {flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setScratchOpen((v) => !v);
              }}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                scratchOpen
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'stone-btn-ghost'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Scratchpad</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setPaletteOpen((v) => !v);
              }}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                paletteOpen
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'stone-btn-ghost'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Palette</span>
            </button>

            <div
              aria-label="In-test timer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1E1C19]/15 bg-[#EDE8DF]/85 px-3 font-mono text-xs font-bold text-[#181715] tabular-nums dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/85 dark:text-[#F5F1EA]"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{formatClock(inTestSeconds)}</span>
            </div>
          </div>
        </div>

        {confirmExitOpen && (
          <div className="mx-auto mt-2.5 flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1E1C19]/20 bg-[#FAF8F4] px-3.5 py-2.5 text-xs dark:border-[#DCD3C4]/22 dark:bg-[#141311]">
            <span className="font-medium text-[#181715] dark:text-[#F5F1EA]">
              Leave exam without submitting? Your unsubmitted responses will be cleared.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="stone-btn-ghost min-h-[36px] px-3 text-xs cursor-pointer"
              >
                Keep Answering
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  exitExamSession();
                }}
                className="stone-btn-primary min-h-[36px] px-3 text-xs cursor-pointer"
              >
                Confirm Exit
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Centered Exam Stage */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-4 sm:px-6 sm:py-6 space-y-4">
        {/* Rough Scratchpad Drawer */}
        {scratchOpen && (
          <section className="glass-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                  Rough Work Scratchpad
                </h2>
                <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  Sketch calculations, diagrams, or formula checks
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearScratchCanvas}
                  className="stone-btn-ghost min-h-[36px] px-2.5 text-xs cursor-pointer"
                >
                  <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear Pad</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScratchOpen(false)}
                  aria-label="Close scratchpad"
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-8">
                <canvas
                  ref={canvasRef}
                  width={680}
                  height={240}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="h-48 w-full touch-none rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] cursor-crosshair"
                />
              </div>
              <div className="md:col-span-4">
                <textarea
                  rows={6}
                  value={scratchNotes}
                  onChange={(e) => setScratchNotes(e.target.value)}
                  placeholder="Quick rough notes, formulas, or unit reminders..."
                  className="h-48 w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/70 p-3 font-mono text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/65 dark:text-[#F3EFE7]"
                />
              </div>
            </div>
          </section>
        )}

        {/* Active Question Card */}
        {currentItem && (
          <AnimatePresence mode="wait">
            <motion.section
              key={currentItem.id}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.16 }}
              className="glass-surface p-4 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                  <span>
                    Q{activeIdx + 1} · {currentItem.chapterName}
                  </span>
                  {(currentItem.sourceRef || currentItem.yearTag) && (
                    <span>
                      · {currentItem.sourceRef || currentItem.yearTag}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                    {currentItem.marks} Mark{currentItem.marks > 1 ? 's' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleFlag(currentItem.id)}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium cursor-pointer transition-colors ${
                      flaggedIds[currentItem.id]
                        ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                        : 'stone-btn-ghost'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{flaggedIds[currentItem.id] ? 'Flagged' : 'Flag'}</span>
                  </button>
                </div>
              </div>

              <div className="font-exam font-medium text-[#181715] dark:text-[#F5F1EA]">
                <MarkdownText text={currentItem.questionText} />
              </div>

              <QuestionDiagram spec={currentItem.diagram} />

              {currentItem.type === 'mcq' && currentItem.options ? (
                <div className="space-y-2.5 pt-1">
                  {currentItem.options.map((opt, idx) => {
                    const isSelected = mcqAnswers[currentItem.id] === idx;
                    const letter = ['A', 'B', 'C', 'D'][idx] ?? String(idx + 1);
                    return (
                      <motion.button
                        key={idx}
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        onClick={() => {
                          soundEngine.play('tap');
                          setMcqAnswers((prev) => ({
                            ...prev,
                            [currentItem.id]: idx,
                          }));
                        }}
                        className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left font-exam-option font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] shadow-[0_12px_26px_-10px_rgba(24,22,19,0.5)] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                            : 'border-[#1E1C19]/12 bg-[#FAF8F4]/72 text-[#181715] hover:border-[#181715]/35 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/72 dark:text-[#F3EFE7]'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            isSelected
                              ? 'bg-[#F6F3EC]/18 text-[#F6F3EC] dark:bg-[#0B0B0C]/15 dark:text-[#0B0B0C]'
                              : 'bg-[#1E1C19]/8 text-[#181715] dark:bg-[#DCD3C4]/12 dark:text-[#DCD3C4]'
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="min-w-0 flex-1">
                          <MarkdownText text={opt} inverted={isSelected} />
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              ) : (
                <div className="glass-surface-subtle p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      Written Exam Answer Sheet
                    </span>

                    <div className="flex items-center gap-2">
                      {currentItem.hint && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setShowHint((v) => !v);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 text-xs font-medium text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:text-[#F3EFE7] cursor-pointer"
                        >
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{showHint ? 'Hide Hint' : 'Hint'}</span>
                        </button>
                      )}

                      <div className="flex items-center gap-1 rounded-lg border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setModelChoice('lite');
                          }}
                          className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium cursor-pointer ${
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
                          className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium cursor-pointer ${
                            modelChoice === 'flash'
                              ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                              : 'text-[#5C5447] dark:text-[#9D9384]'
                          }`}
                        >
                          Gemini 4
                        </button>
                      </div>
                    </div>
                  </div>

                  {showHint && currentItem.hint && (
                    <div className="rounded-xl border border-[#1E1C19]/10 bg-[#FAF8F4]/60 px-3 py-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/12 dark:bg-[#0B0B0C]/55 dark:text-[#CEC5B6]">
                      <MarkdownText text={`**Hint:** ${currentItem.hint}`} />
                    </div>
                  )}

                  <div>
                    <textarea
                      rows={5}
                      maxLength={MAX_ANSWER_CHARS}
                      value={writtenAnswers[currentItem.id] ?? ''}
                      onChange={(e) => {
                        soundEngine.play('key');
                        const nextVal = e.target.value.slice(0, MAX_ANSWER_CHARS);
                        setWrittenAnswers((prev) => ({
                          ...prev,
                          [currentItem.id]: nextVal,
                        }));
                      }}
                      placeholder="Write structured CBSE points, formulas, and final boxed answer here, OR attach up to 4 handwritten notebook pages below..."
                      className="w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/65 p-3.5 text-sm leading-relaxed text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/65 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E] dark:focus:border-[#DCD3C4]"
                    />
                    <div className="mt-1 flex justify-end font-mono text-[10px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                      {(writtenAnswers[currentItem.id] ?? '').length}/
                      {MAX_ANSWER_CHARS} chars
                    </div>
                  </div>

                  {/* Multi-page Photo Strip (up to 4 pages) */}
                  {currentPhotos.length > 0 && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-4 gap-2">
                        {currentPhotos.map((p, pIdx) => (
                          <div
                            key={pIdx}
                            className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[#1E1C19]/15 bg-[#0A0A0B]"
                          >
                            <img
                              src={p.thumbUrl}
                              alt={`Handwritten page ${pIdx + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F5F1EA]">
                              P{pIdx + 1}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove page ${pIdx + 1}`}
                              onClick={() => {
                                soundEngine.play('tap');
                                setWrittenPhotos((prev) => ({
                                  ...prev,
                                  [currentItem.id]: (
                                    prev[currentItem.id] ?? []
                                  ).filter((_, i) => i !== pIdx),
                                }));
                              }}
                              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded bg-black/75 text-[#F5F1EA] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setSnapOpen(true);
                    }}
                    className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#1E1C19]/25 bg-transparent px-4 py-3 text-xs font-semibold text-[#181715] transition-colors hover:border-[#181715]/50 hover:bg-[#181715]/[0.03] dark:border-[#DCD3C4]/25 dark:text-[#EDE8DF] dark:hover:border-[#DCD3C4]/50 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {currentPhotos.length > 0
                        ? `Manage / Add Handwritten Pages (${currentPhotos.length}/4)`
                        : 'Click / Upload Handwritten Pages (Up to 4)'}
                    </span>
                  </button>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
                  {errorMsg}
                </p>
              )}

              {/* Prev / Next + Submit Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E1C19]/10 pt-4 dark:border-[#DCD3C4]/12">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIdx === 0}
                    onClick={() => {
                      soundEngine.play('tap');
                      setActiveIdx((i) => Math.max(0, i - 1));
                      setShowHint(false);
                    }}
                    className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Prev</span>
                  </button>

                  <button
                    type="button"
                    disabled={activeIdx >= items.length - 1}
                    onClick={() => {
                      soundEngine.play('tap');
                      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
                      setShowHint(false);
                    }}
                    className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap disabled:opacity-35 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={Boolean(gradingStatus)}
                  onClick={() => void handleSubmitAndGrade()}
                  className="stone-btn-primary min-h-[46px] px-5 text-xs whitespace-nowrap cursor-pointer"
                >
                  {gradingStatus ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>{gradingStatus}</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Submit Paper ({answeredCount}/{items.length})
                      </span>
                    </>
                  )}
                </button>
              </div>
            </motion.section>
          </AnimatePresence>
        )}
      </main>

      {/* Slide-over Question Navigator Palette */}
      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Question Navigator Palette"
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-surface h-full w-full max-w-sm rounded-none rounded-l-2xl p-5 flex flex-col justify-between overflow-y-auto"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
                <div>
                  <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                    Question Navigator
                  </h2>
                  <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    {answeredCount} answered · {flaggedCount} flagged ·{' '}
                    {items.length - answeredCount} left
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPaletteOpen(false)}
                  aria-label="Close navigator"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {items.map((it, idx) => {
                  const done = isQuestionAnswered(it);
                  const flagged = Boolean(flaggedIds[it.id]);
                  const isCurrent = idx === activeIdx;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        setActiveIdx(idx);
                        setShowHint(false);
                        setPaletteOpen(false);
                      }}
                      className={`relative flex min-h-[44px] items-center justify-center rounded-xl font-mono text-xs font-bold tabular-nums cursor-pointer transition-all ${
                        isCurrent
                          ? 'bg-[#181715] text-[#F6F3EC] ring-2 ring-[#181715]/40 dark:bg-[#DCD3C4] dark:text-[#0B0B0C] dark:ring-[#DCD3C4]/50'
                          : done
                          ? 'border border-[#181715]/30 bg-[#EDE8DF] text-[#181715] dark:border-[#DCD3C4]/35 dark:bg-[#23201B] dark:text-[#F5F1EA]'
                          : 'border border-[#1E1C19]/14 text-[#6B6254] dark:border-[#DCD3C4]/16 dark:text-[#9D9384]'
                      }`}
                    >
                      {idx + 1}
                      {flagged && (
                        <span
                          aria-label="Flagged"
                          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-current"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="glass-surface-subtle p-3 space-y-1.5 text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                <p>Solid Fill: Answered question</p>
                <p>Corner Dot: Flagged for review</p>
                <p>Outline Only: Not answered yet</p>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(gradingStatus)}
              onClick={() => {
                setPaletteOpen(false);
                void handleSubmitAndGrade();
              }}
              className="stone-btn-primary min-h-[46px] w-full text-xs cursor-pointer mt-4"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Submit Paper Now</span>
            </button>
          </div>
        </div>
      )}

      <PhotoSnapModal
        isOpen={snapOpen}
        title="Snap Handwritten Solution (1–4 Pages)"
        maxPages={4}
        initialPhotos={currentPhotos}
        onClose={() => setSnapOpen(false)}
        onConfirmMultiple={(photos) => {
          if (currentItem) {
            setWrittenPhotos((prev) => ({
              ...prev,
              [currentItem.id]: photos,
            }));
          }
          setSnapOpen(false);
        }}
      />
    </div>
  );
};
