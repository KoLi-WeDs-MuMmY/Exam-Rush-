import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiModelChoice,
  PracticeGradeResult,
  PracticeQuestion,
  SubjectId,
  TestReviewItem,
} from '../types/study';
import { CompressedPhoto } from '../utils/imageCompress';
import { soundEngine } from '../utils/soundEngine';
import { saveTestReview } from '../utils/testReviewStorage';
import { LiquidGlassPicker } from './LiquidGlassPicker';
import { MarkdownText } from './MarkdownText';
import { PhotoSnapModal } from './PhotoSnapModal';
import { QuestionDiagram } from './QuestionDiagram';

const MAX_ANSWER_CHARS = 1200;

interface QuestionPracticeViewProps {
  initialChapterId?: string | null;
  autoLogToMocks?: boolean;
  onSessionLogged?: (summary: string) => void;
}

function formatClock(totalSecs: number): string {
  const m = Math.floor(totalSecs / 60);
  const s = totalSecs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const QuestionPracticeView: React.FC<QuestionPracticeViewProps> = ({
  initialChapterId,
  autoLogToMocks = false,
  onSessionLogged,
}) => {
  const { state, addMockTest, setAttemptingTest } = useStudyStore();

  const defaultChapter = useMemo(() => {
    if (initialChapterId && CHAPTER_MAP[initialChapterId]) {
      return CHAPTER_MAP[initialChapterId];
    }
    const todayBlk = state.schedule.find(
      (b) => b.date === state.activeDate && b.chapterId
    );
    if (todayBlk?.chapterId) {
      return CHAPTERS.find((c) => c.id === todayBlk.chapterId) ?? CHAPTERS[0];
    }
    return CHAPTERS[0];
  }, [initialChapterId, state.schedule, state.activeDate]);

  const [subjectId, setSubjectId] = useState<SubjectId>(defaultChapter.subjectId);
  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const [chapterId, setChapterId] = useState<string>(defaultChapter.id);
  const [marksFilter, setMarksFilter] = useState<'mixed' | 1 | 3 | 5>('mixed');
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');

  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [subTab, setSubTab] = useState<'write' | 'grade'>('write');
  const [showHint, setShowHint] = useState(false);

  const [answersByQ, setAnswersByQ] = useState<Record<string, string>>({});
  const [photosByQ, setPhotosByQ] = useState<Record<string, CompressedPhoto>>({});
  const [gradesByQ, setGradesByQ] = useState<Record<string, PracticeGradeResult>>({});
  const [snapOpen, setSnapOpen] = useState(false);
  const [sessionSaved, setSessionSaved] = useState(false);
  const [inTestSeconds, setInTestSeconds] = useState(0);

  const [generating, setGenerating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialChapterId && CHAPTER_MAP[initialChapterId]) {
      const ch = CHAPTER_MAP[initialChapterId];
      setSubjectId(ch.subjectId);
      setChapterId(ch.id);
    }
  }, [initialChapterId]);

  const gradedCount = Object.keys(gradesByQ).length;
  const isAttemptingPractice =
    questions.length > 0 && !sessionSaved && gradedCount < questions.length;

  useEffect(() => {
    setAttemptingTest(isAttemptingPractice);
    return () => setAttemptingTest(false);
  }, [isAttemptingPractice, setAttemptingTest]);

  useEffect(() => {
    if (!isAttemptingPractice) return;
    const id = window.setInterval(() => setInTestSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isAttemptingPractice]);

  const activeChapter =
    subjectChapters.find((c) => c.id === chapterId) ?? subjectChapters[0];
  const currentQ = questions[activeIdx] ?? null;

  const handleSubjectChange = (next: SubjectId) => {
    setSubjectId(next);
    const first = CHAPTERS.find((c) => c.subjectId === next);
    if (first) setChapterId(first.id);
  };

  const handleGenerate = async () => {
    if (!activeChapter || generating) return;
    soundEngine.play('tap');
    setGenerating(true);
    setErrorMsg(null);
    setQuestions([]);
    setGradesByQ({});
    setPhotosByQ({});
    setSessionSaved(false);
    setInTestSeconds(0);
    setActiveIdx(0);
    setSubTab('write');
    setShowHint(false);

    const subj = SUBJECT_MAP[activeChapter.subjectId];
    try {
      const res = await fetch('/api/ai/practice-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId: activeChapter.subjectId,
          chapterId: activeChapter.id,
          subjectName: subj.name,
          subjectCode: subj.code,
          chapterName: activeChapter.name,
          unitOrBook: activeChapter.unitOrBook,
          weightageLabel: activeChapter.weightageLabel,
          marksFilter,
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Could not generate CBSE practice questions.');
        return;
      }
      const list = Array.isArray(data.questions) ? data.questions : [];
      if (list.length === 0) {
        soundEngine.play('error');
        setErrorMsg('No questions returned. Try again.');
        return;
      }
      soundEngine.play('progress');
      setQuestions(list);
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error reaching AI practice route.');
    } finally {
      setGenerating(false);
    }
  };

  const logSessionToMockHistory = (
    nextGrades: Record<string, PracticeGradeResult>
  ) => {
    if (!activeChapter || questions.length === 0) return;
    const subj = SUBJECT_MAP[activeChapter.subjectId];
    const maxTheory = subj.theoryMarks;
    let awarded = 0;
    let totalMax = 0;
    const lostNotes: string[] = [];
    const reviewItems: TestReviewItem[] = [];

    for (const q of questions) {
      const g = nextGrades[q.id];
      const textAns = (answersByQ[q.id] ?? '').trim();
      const photo = photosByQ[q.id];
      if (!g) continue;
      awarded += g.scoreAwarded;
      totalMax += g.maxMarks;
      if (g.scoreAwarded < g.maxMarks) {
        lostNotes.push(`${q.marks}m Q: ${g.verdict}`);
      }
      reviewItems.push({
        id: q.id,
        type: 'written',
        chapterName: activeChapter.name,
        questionText: q.questionText,
        maxMarks: g.maxMarks,
        awardedMarks: g.scoreAwarded,
        studentAnswer:
          textAns || (photo ? 'Submitted via handwritten photo' : 'Not answered'),
        photoThumb: photo?.thumbUrl,
        correctAnswer: g.improvedAnswer || q.modelAnswer,
        explanation: g.conceptFeedback || q.keyPoints.join(' · '),
        englishFix: g.englishFix,
      });
    }

    if (totalMax <= 0) return;
    const scaledScore = Math.max(
      0,
      Math.min(maxTheory, Math.round((awarded / totalMax) * maxTheory))
    );
    const missedRatio = Math.max(0, totalMax - awarded) / totalMax;
    const scaledLost = Math.round(missedRatio * maxTheory);

    const paperTitle = `PYQ Drill · ${activeChapter.name} (${awarded}/${totalMax})`;
    addMockTest({
      subjectId: activeChapter.subjectId,
      paperTitle,
      date: state.activeDate,
      score: scaledScore,
      maxMarks: maxTheory,
      lostMarks:
        scaledLost > 0
          ? [
              {
                id: `lm-${Date.now()}`,
                chapterId: activeChapter.id,
                marksLost: scaledLost,
                reason:
                  activeChapter.subjectId === 'english'
                    ? 'English Framing'
                    : 'Concept Gap',
                note:
                  lostNotes.join(' · ').slice(0, 260) ||
                  'Review missed CBSE marking points.',
              },
            ]
          : [],
    });

    saveTestReview({
      id: `pyq-drill-${Date.now()}`,
      title: `PYQ Drill · ${activeChapter.name}`,
      date: state.activeDate,
      subjectId: activeChapter.subjectId,
      score: awarded,
      maxMarks: totalMax,
      difficultyTier: `PYQ Practice · ${formatClock(inTestSeconds)}`,
      source: 'pyq',
      items: reviewItems,
    });

    setSessionSaved(true);
    onSessionLogged?.(
      `Saved ${awarded}/${totalMax} (${Math.round((awarded / totalMax) * 100)}%) to Recent Tests.`
    );
  };

  const handleCheckAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQ || !activeChapter || checking) return;
    const studentAnswer = (answersByQ[currentQ.id] ?? '').trim();
    const attachedPhoto = photosByQ[currentQ.id];
    if (!studentAnswer && !attachedPhoto) {
      soundEngine.play('error');
      setErrorMsg('Write an answer or attach a photo snap before checking.');
      return;
    }

    soundEngine.play('tap');
    setChecking(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/ai/practice-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: SUBJECT_MAP[activeChapter.subjectId].name,
          chapterName: activeChapter.name,
          questionText: currentQ.questionText,
          marks: currentQ.marks,
          modelAnswer: currentQ.modelAnswer,
          keyPoints: currentQ.keyPoints,
          studentAnswer: studentAnswer.slice(0, MAX_ANSWER_CHARS),
          imageBase64: attachedPhoto?.base64,
          imageMimeType: attachedPhoto?.mimeType,
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Failed to check answer.');
        return;
      }
      soundEngine.play('progress');
      const nextGrades = { ...gradesByQ, [currentQ.id]: data };
      setGradesByQ(nextGrades);
      setSubTab('grade');

      if (
        autoLogToMocks &&
        !sessionSaved &&
        Object.keys(nextGrades).length === questions.length
      ) {
        logSessionToMockHistory(nextGrades);
      }
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error while checking answer.');
    } finally {
      setChecking(false);
    }
  };

  const currentAnswer = currentQ ? answersByQ[currentQ.id] ?? '' : '';
  const currentPhoto = currentQ ? photosByQ[currentQ.id] ?? null : null;
  const currentGrade = currentQ ? gradesByQ[currentQ.id] ?? null : null;

  return (
    <div className="space-y-4">
      {/* Structured Liquid Glass Setup Bar */}
      <section className="glass-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
              AI PYQ Question Practice
            </h2>
            <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
              Typed or Photo Snap check · Instant CBSE marking feedback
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

        <LiquidGlassPicker
          subjectId={subjectId}
          onChangeSubject={handleSubjectChange}
          chapterId={activeChapter?.id ?? ''}
          onChangeChapter={setChapterId}
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75 sm:col-span-7">
            {(
              [
                { v: 'mixed', label: 'Mixed' },
                { v: 1, label: '1-Mark' },
                { v: 3, label: '3-Mark' },
                { v: 5, label: '5-Mark' },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.v)}
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setMarksFilter(opt.v);
                }}
                className={`min-h-[38px] rounded-lg font-mono text-[11px] font-semibold cursor-pointer ${
                  marksFilter === opt.v
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="stone-btn-primary min-h-[46px] text-xs whitespace-nowrap sm:col-span-5 cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {questions.length > 0 ? 'New 3 PYQs' : 'Generate 3 PYQs'}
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

      {/* Single Focused PYQ Card */}
      {currentQ ? (
        <section className="glass-surface p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => {
                soundEngine.play('tap');
                setActiveIdx((i) => Math.max(0, i - 1));
                setSubTab('write');
                setShowHint(false);
              }}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prev</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-bold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
                Q{activeIdx + 1}/{questions.length} · {currentQ.marks} Marks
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
                setSubTab('write');
                setShowHint(false);
              }}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs disabled:opacity-35 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="glass-surface-subtle p-4 font-exam font-medium text-[#181715] dark:text-[#F5F1EA]">
            <MarkdownText text={currentQ.questionText} />
            <QuestionDiagram spec={currentQ.diagram} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setSubTab('write');
                }}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                  subTab === 'write' ? 'stone-btn-primary' : 'stone-btn-ghost'
                }`}
              >
                Answer / Snap
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setSubTab('grade');
                }}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                  subTab === 'grade' ? 'stone-btn-primary' : 'stone-btn-ghost'
                }`}
              >
                {currentGrade
                  ? `AI Grade (${currentGrade.scoreAwarded}/${currentGrade.maxMarks})`
                  : 'Marking Points'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setShowHint((v) => !v);
              }}
              className="inline-flex min-h-[38px] items-center gap-1 text-xs font-medium text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:text-[#F3EFE7] cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showHint ? 'Hide Hint' : 'Show Hint'}</span>
            </button>
          </div>

          {showHint && (
            <div className="glass-surface-subtle px-3.5 py-2.5 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
              <MarkdownText text={`**Hint:** ${currentQ.hint}`} />
            </div>
          )}

          {subTab === 'write' ? (
            <form onSubmit={handleCheckAnswer} className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  <span>Write or snap your handwritten notebook steps</span>
                  <span className="font-mono tabular-nums">
                    {currentAnswer.length}/{MAX_ANSWER_CHARS}
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={MAX_ANSWER_CHARS}
                  value={currentAnswer}
                  onChange={(e) => {
                    soundEngine.play('key');
                    const nextVal = e.target.value.slice(0, MAX_ANSWER_CHARS);
                    setAnswersByQ((prev) => ({ ...prev, [currentQ.id]: nextVal }));
                  }}
                  placeholder="Write your board exam answer or attach a notebook photo below..."
                  className="mt-1.5 w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/60 p-3.5 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/60 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E]"
                />
              </div>

              {currentPhoto ? (
                <div className="glass-surface-subtle flex items-center justify-between gap-2.5 px-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={currentPhoto.thumbUrl}
                      alt="Attached handwritten answer"
                      className="h-12 w-12 rounded-lg border border-[#1E1C19]/15 object-cover shrink-0"
                    />
                    <span className="truncate text-xs font-medium text-[#181715] dark:text-[#F5F1EA]">
                      Handwritten photo ready for grading
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setPhotosByQ((prev) => {
                        const copy = { ...prev };
                        delete copy[currentQ.id];
                        return copy;
                      });
                    }}
                    aria-label="Remove attached photo"
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setSnapOpen(true);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#1E1C19]/25 bg-transparent px-4 py-2.5 text-xs font-semibold text-[#181715] transition-colors hover:border-[#181715]/50 dark:border-[#DCD3C4]/25 dark:text-[#EDE8DF] cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Click Image / Snap Handwritten Answer</span>
                </button>
              )}

              <button
                type="submit"
                disabled={checking}
                className="stone-btn-primary min-h-[46px] w-full text-xs cursor-pointer"
              >
                {checking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Checking Answer...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Check With CBSE Scheme</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              {currentGrade ? (
                <div className="glass-surface-subtle space-y-2.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{currentGrade.verdict}</span>
                    </span>
                    <span className="font-mono text-sm font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                      {currentGrade.scoreAwarded}/{currentGrade.maxMarks} marks
                    </span>
                  </div>
                  <div className="text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                    <MarkdownText
                      text={`**Concept:** ${currentGrade.conceptFeedback}`}
                    />
                  </div>
                  <div className="text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                    <MarkdownText
                      text={`**English Fix:** ${currentGrade.englishFix}`}
                    />
                  </div>
                  <div className="border-t border-[#1E1C19]/10 pt-2 dark:border-[#DCD3C4]/12">
                    <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                      Exam-Ready Version
                    </p>
                    <div className="mt-1 text-xs text-[#181715] dark:text-[#F3EFE7]">
                      <MarkdownText text={currentGrade.improvedAnswer} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="glass-surface-subtle space-y-2 p-4">
                  <p className="text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
                    CBSE Key Points to Include
                  </p>
                  <ul className="space-y-1 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                    {currentQ.keyPoints.map((kp, i) => (
                      <li key={i}>• {kp}</li>
                    ))}
                  </ul>
                  <div className="border-t border-[#1E1C19]/10 pt-2 dark:border-[#DCD3C4]/12">
                    <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                      Model Answer
                    </p>
                    <div className="mt-1 text-xs text-[#181715] dark:text-[#F3EFE7]">
                      <MarkdownText text={currentQ.modelAnswer} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {gradedCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E1C19]/10 pt-2.5 dark:border-[#DCD3C4]/12 text-xs">
              <span className="font-mono text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                Graded {gradedCount}/{questions.length}
                {sessionSaved ? ' · Saved to Recent Tests' : ''}
              </span>
              {!sessionSaved && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('progress');
                    logSessionToMockHistory(gradesByQ);
                  }}
                  className="stone-btn-ghost min-h-[36px] px-3 text-xs cursor-pointer"
                >
                  Save to Recent Tests
                </button>
              )}
            </div>
          )}
        </section>
      ) : null}

      <PhotoSnapModal
        isOpen={snapOpen}
        title="Snap Handwritten PYQ Answer"
        onClose={() => setSnapOpen(false)}
        onConfirm={(photo) => {
          if (currentQ) {
            setPhotosByQ((prev) => ({ ...prev, [currentQ.id]: photo }));
          }
          setSnapOpen(false);
        }}
      />
    </div>
  );
};
