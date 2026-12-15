import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { getBankMcqs, getBankPyqs } from '../data/questionBank';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiModelChoice,
  ExamSessionQuestion,
  PracticeGradeResult,
  SubjectId,
} from '../types/study';
import { CompressedPhoto } from '../utils/imageCompress';
import {
  MathsManifest,
  getMathsManifest,
  loadChapterBank,
  sampleBankMcqs,
  sampleBankPyqs,
} from '../utils/questionBankLoader';
import { soundEngine } from '../utils/soundEngine';
import { saveTestReview } from '../utils/testReviewStorage';
import { LiquidGlassPicker } from './LiquidGlassPicker';
import { MarkdownText } from './MarkdownText';
import { McqPracticeRunner } from './McqPracticeRunner';
import { PhotoSnapModal } from './PhotoSnapModal';
import { QuestionPracticeView } from './QuestionPracticeView';

interface ReadyPracticeViewProps {
  mode: 'mcq' | 'pyq';
  onOpenRecentTests: (reviewId?: string) => void;
}

export const ReadyPracticeView: React.FC<ReadyPracticeViewProps> = ({
  mode,
  onOpenRecentTests,
}) => {
  const { state, startExamSession } = useStudyStore();
  const [subjectId, setSubjectId] = useState<SubjectId>('maths');
  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const [chapterId, setChapterId] = useState<string>('all');
  const [marksFilter, setMarksFilter] = useState<'all' | 1 | 2 | 3 | 5>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'board' | 'hots'>('all');
  const [questionCount, setQuestionCount] = useState<number>(mode === 'mcq' ? 20 : 10);
  const [showAiRunner, setShowAiRunner] = useState(false);

  const [mathsManifest, setMathsManifest] = useState<MathsManifest | null>(null);
  const [launchingExam, setLaunchingExam] = useState(false);
  const [generatingHots, setGeneratingHots] = useState(false);
  const [hotsError, setHotsError] = useState<string | null>(null);

  // Collapsible Photo Snap drawer for PYQ mode
  const [showPhotoChecker, setShowPhotoChecker] = useState(false);
  const [pyqPrompt, setPyqPrompt] = useState('');
  const [typedAnswer, setTypedAnswer] = useState('');
  const [photos, setPhotos] = useState<CompressedPhoto[]>([]);
  const [snapOpen, setSnapOpen] = useState(false);
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');
  const [checking, setChecking] = useState(false);
  const [gradeResult, setGradeResult] = useState<PracticeGradeResult | null>(null);
  const [savedReviewId, setSavedReviewId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setQuestionCount(mode === 'mcq' ? 20 : 10);
  }, [mode]);

  useEffect(() => {
    void getMathsManifest().then((m) => {
      if (m) setMathsManifest(m);
    });
  }, []);

  const activeChapter =
    chapterId === 'all'
      ? subjectChapters[0]
      : subjectChapters.find((c) => c.id === chapterId) ?? subjectChapters[0];

  const availableCount = useMemo(() => {
    if (subjectId === 'maths' && mathsManifest) {
      if (chapterId === 'all') {
        return mode === 'mcq' ? mathsManifest.totalMcqs : mathsManifest.totalPyqs;
      }
      const chStats = mathsManifest.chapters[chapterId];
      if (chStats) {
        return mode === 'mcq' ? chStats.mcqs : chStats.pyqs;
      }
    }
    return mode === 'mcq'
      ? getBankMcqs(subjectId, chapterId).length
      : getBankPyqs(subjectId, chapterId, marksFilter).length;
  }, [subjectId, chapterId, marksFilter, mode, mathsManifest]);

  const handleSubjectChange = (next: SubjectId) => {
    setSubjectId(next);
    setChapterId('all');
    setHotsError(null);
  };

  const handleStartCuratedExam = async () => {
    if (launchingExam || availableCount === 0) return;
    soundEngine.play('tap');
    setLaunchingExam(true);
    setHotsError(null);

    try {
      const subj = SUBJECT_MAP[subjectId];
      const scopeLabel =
        chapterId === 'all'
          ? `All ${subj.name} Chapters`
          : CHAPTER_MAP[chapterId]?.name ?? subj.name;

      if (mode === 'mcq') {
        const picked = await sampleBankMcqs({
          subjectId,
          chapterId,
          count: questionCount,
          difficulty: difficultyFilter,
        });
        if (picked.length === 0) return;

        const sessionItems: ExamSessionQuestion[] = picked.map((q) => ({
          id: q.id,
          type: 'mcq',
          marks: 1,
          subjectId: q.subjectId,
          chapterId: q.chapterId,
          chapterName: CHAPTER_MAP[q.chapterId]?.name ?? subj.name,
          yearTag: q.yearTag,
          difficultyRank: q.difficultyRank,
          sourceRef: q.sourceRef,
          diagram: q.diagram,
          questionText: q.questionText,
          options: q.options,
          correctIndex: q.correctIndex,
          modelAnswer: `${['A', 'B', 'C', 'D'][q.correctIndex]}. ${q.options[q.correctIndex]}`,
          explanation: q.explanation,
        }));

        startExamSession({
          id: `exam-mcq-${Date.now()}`,
          title: `${subj.name} · MCQ Practice`,
          subtitle: scopeLabel,
          source: 'mcq',
          subjectId,
          difficultyTier:
            difficultyFilter === 'hots'
              ? `Board-Plus HOTS · ${sessionItems.length} MCQs`
              : difficultyFilter === 'board'
              ? `CBSE Board · ${sessionItems.length} MCQs`
              : `Mixed Rank · ${sessionItems.length} MCQs`,
          items: sessionItems,
        });
        return;
      }

      const picked = await sampleBankPyqs({
        subjectId,
        chapterId,
        count: questionCount,
        marksFilter,
        difficulty: difficultyFilter,
      });
      if (picked.length === 0) return;

      const sessionItems: ExamSessionQuestion[] = picked.map((q) => ({
        id: q.id,
        type: 'written',
        marks: q.marks,
        subjectId: q.subjectId,
        chapterId: q.chapterId,
        chapterName: CHAPTER_MAP[q.chapterId]?.name ?? subj.name,
        yearTag: q.yearTag,
        difficultyRank: q.difficultyRank,
        sourceRef: q.sourceRef,
        diagram: q.diagram,
        questionText: q.questionText,
        hint: q.hint,
        keyPoints: q.keyPoints,
        modelAnswer: q.modelAnswer,
        explanation: `CBSE Key Points: ${q.keyPoints.join(' · ')}`,
      }));

      startExamSession({
        id: `exam-pyq-${Date.now()}`,
        title: `${subj.name} · Board PYQs`,
        subtitle: scopeLabel,
        source: 'pyq',
        subjectId,
        difficultyTier:
          difficultyFilter === 'hots'
            ? `Board-Plus HOTS · ${sessionItems.length} PYQs`
            : `CBSE PYQ Bank · ${sessionItems.length} Questions`,
        items: sessionItems,
      });
    } finally {
      setLaunchingExam(false);
    }
  };

  const handleGenerateMathsHots = async () => {
    if (generatingHots || subjectId !== 'maths') return;
    const targetChapter = activeChapter;
    if (!targetChapter) return;

    soundEngine.play('tap');
    setGeneratingHots(true);
    setHotsError(null);

    try {
      const shard = await loadChapterBank('maths', targetChapter.id);
      const refs = shard.pyqs
        .slice(0, 3)
        .map((p) => p.questionText);

      const res = await fetch('/api/ai/maths-hots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterId: targetChapter.id,
          chapterName: targetChapter.name,
          mode,
          count: 5,
          referenceSamples: refs,
          modelChoice: 'flash',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setHotsError(data.error || 'Could not generate tougher Maths set.');
        return;
      }

      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        soundEngine.play('error');
        setHotsError('No HOTS questions returned. Try again.');
        return;
      }

      const sessionItems: ExamSessionQuestion[] = items.map(
        (
          it: {
            marks?: number;
            questionText: string;
            options?: string[];
            correctIndex?: number;
            explanation?: string;
            hint?: string;
            keyPoints?: string[];
            modelAnswer?: string;
          },
          idx: number
        ) =>
          mode === 'mcq'
            ? {
                id: `ai-hots-mcq-${Date.now()}-${idx}`,
                type: 'mcq' as const,
                marks: 1,
                subjectId: 'maths' as const,
                chapterId: targetChapter.id,
                chapterName: targetChapter.name,
                difficultyRank: 'hots' as const,
                sourceRef: 'AI HOTS · Grounded on CBSE PYQs',
                questionText: it.questionText,
                options: Array.isArray(it.options) ? it.options.slice(0, 4) : ['A', 'B', 'C', 'D'],
                correctIndex: Number(it.correctIndex) || 0,
                modelAnswer:
                  Array.isArray(it.options) && it.options[Number(it.correctIndex) || 0]
                    ? it.options[Number(it.correctIndex) || 0]
                    : '',
                explanation: it.explanation || '',
              }
            : {
                id: `ai-hots-pyq-${Date.now()}-${idx}`,
                type: 'written' as const,
                marks: Number(it.marks) === 5 ? 5 : 3,
                subjectId: 'maths' as const,
                chapterId: targetChapter.id,
                chapterName: targetChapter.name,
                difficultyRank: 'hots' as const,
                sourceRef: 'AI HOTS · Grounded on CBSE PYQs',
                questionText: it.questionText,
                hint: it.hint || '',
                keyPoints: Array.isArray(it.keyPoints) ? it.keyPoints : [],
                modelAnswer: it.modelAnswer || '',
                explanation: Array.isArray(it.keyPoints)
                  ? `Key Steps: ${it.keyPoints.join(' · ')}`
                  : '',
              }
      );

      soundEngine.play('progress');
      startExamSession({
        id: `exam-ai-hots-${Date.now()}`,
        title: `Maths · AI Harder HOTS Set`,
        subtitle: targetChapter.name,
        source: mode,
        subjectId: 'maths',
        difficultyTier: 'Tougher Than CBSE Standard · Reference-Grounded',
        items: sessionItems,
      });
    } catch {
      soundEngine.play('error');
      setHotsError('Network error reaching Maths HOTS generator.');
    } finally {
      setGeneratingHots(false);
    }
  };

  const handleCheckPyqPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChapter || checking) return;
    if (photos.length === 0 && !typedAnswer.trim()) {
      soundEngine.play('error');
      setErrorMsg('Snap 1–4 pages or type your answer steps first.');
      return;
    }

    const effectiveMarks = marksFilter === 'all' ? 3 : marksFilter;
    const questionText =
      pyqPrompt.trim() ||
      `Board PYQ from ${activeChapter.name} (${effectiveMarks} marks).`;

    soundEngine.play('tap');
    setChecking(true);
    setErrorMsg(null);
    setGradeResult(null);
    setSavedReviewId(null);

    try {
      const subj = SUBJECT_MAP[activeChapter.subjectId];
      const res = await fetch('/api/ai/practice-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: subj.name,
          chapterName: activeChapter.name,
          questionText,
          marks: effectiveMarks,
          modelAnswer: activeChapter.workaround.recallDrill,
          keyPoints: [
            activeChapter.workaround.conceptTip,
            activeChapter.workaround.ncertFocus,
          ],
          studentAnswer: typedAnswer.trim().slice(0, 1200),
          images: photos.map((p) => ({
            base64: p.base64,
            mimeType: p.mimeType,
          })),
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Could not grade PYQ submission.');
        return;
      }

      soundEngine.play('progress');
      setGradeResult(data);

      const revId = `pyq-rev-${Date.now()}`;
      saveTestReview({
        id: revId,
        title: `PYQ Check · ${activeChapter.name}`,
        date: state.activeDate,
        subjectId: activeChapter.subjectId,
        score: Number(data.scoreAwarded) || 0,
        maxMarks: Number(data.maxMarks) || effectiveMarks,
        difficultyTier: `${effectiveMarks}-Mark Submission`,
        source: 'pyq',
        items: [
          {
            id: `pyq-item-${Date.now()}`,
            type: 'written',
            chapterName: activeChapter.name,
            questionText,
            maxMarks: Number(data.maxMarks) || effectiveMarks,
            awardedMarks: Number(data.scoreAwarded) || 0,
            studentAnswer:
              typedAnswer.trim() ||
              `Submitted ${photos.length} handwritten notebook page(s)`,
            photoThumb: photos[0]?.thumbUrl,
            correctAnswer: data.improvedAnswer || '',
            explanation: data.conceptFeedback || '',
            englishFix: data.englishFix,
            stepBreakdown: Array.isArray(data.stepBreakdown)
              ? data.stepBreakdown
              : undefined,
          },
        ],
      });
      setSavedReviewId(revId);
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error reaching PYQ checker.');
    } finally {
      setChecking(false);
    }
  };

  if (showAiRunner) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
            Custom AI Practice
          </p>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setShowAiRunner(false);
            }}
            className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            Back to {mode === 'mcq' ? 'MCQs' : 'PYQs'}
          </button>
        </div>

        {mode === 'mcq' ? (
          <McqPracticeRunner
            scope="mcq"
            onSavedToLog={(revId) => onOpenRecentTests(revId)}
          />
        ) : (
          <QuestionPracticeView
            initialChapterId={activeChapter?.id}
            autoLogToMocks
            onSessionLogged={() => onOpenRecentTests()}
          />
        )}
      </div>
    );
  }

  const countChoices = mode === 'mcq' ? [10, 20, 30] : [5, 10, 15];

  return (
    <div className="space-y-4">
      <section className="glass-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
              {mode === 'mcq' ? 'MCQ Practice' : 'Board PYQ Practice'}
            </h2>
            <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {availableCount.toLocaleString()} questions available
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setShowAiRunner(true);
            }}
            className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AI Generator</span>
          </button>
        </div>

        <LiquidGlassPicker
          subjectId={subjectId}
          onChangeSubject={handleSubjectChange}
          chapterId={chapterId}
          onChangeChapter={setChapterId}
          allowAllChapters
          allChaptersLabel="All Chapters"
        />

        {/* Compact Controls Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
              Question Count
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              {countChoices.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setQuestionCount(cnt);
                  }}
                  className={`min-h-[36px] rounded-lg font-mono text-xs font-semibold cursor-pointer ${
                    questionCount === cnt
                      ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                      : 'text-[#5C5447] dark:text-[#9D9384]'
                  }`}
                >
                  {cnt} Qs
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
              Difficulty Rank
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'board', label: 'Board' },
                  { id: 'hots', label: 'HOTS+' },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setDifficultyFilter(d.id);
                  }}
                  className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    difficultyFilter === d.id
                      ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                      : 'text-[#5C5447] dark:text-[#9D9384]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {mode === 'pyq' && (
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
            {(['all', 1, 2, 3, 5] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setMarksFilter(m);
                }}
                className={`min-h-[36px] rounded-lg font-mono text-xs font-semibold cursor-pointer ${
                  marksFilter === m
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                {m === 'all' ? 'All Marks' : `${m}m`}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={availableCount === 0 || launchingExam}
            onClick={() => void handleStartCuratedExam()}
            className="stone-btn-primary min-h-[46px] flex-1 text-xs whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            {launchingExam ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Loading Chapter Bank...</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start {questionCount}-Q Exam</span>
              </>
            )}
          </button>

          {subjectId === 'maths' && (
            <button
              type="button"
              disabled={generatingHots}
              onClick={() => void handleGenerateMathsHots()}
              className="stone-btn-ghost min-h-[46px] px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generatingHots ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Crafting Harder Set...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Harder HOTS (5 Qs)</span>
                </>
              )}
            </button>
          )}
        </div>

        {hotsError && (
          <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
            {hotsError}
          </p>
        )}
      </section>

      {/* Collapsible Photo Check Drawer for PYQ mode */}
      {mode === 'pyq' && (
        <section className="glass-surface overflow-hidden">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setShowPhotoChecker((v) => !v);
            }}
            className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer sm:px-5"
          >
            <div className="flex items-center gap-2.5">
              <Camera className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4]" aria-hidden="true" />
              <span className="font-display text-sm font-semibold text-[#181715] dark:text-[#F5F1EA]">
                Check Handwritten Notebook Pages (1–4 Pages)
              </span>
            </div>
            {showPhotoChecker ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showPhotoChecker && (
            <div className="space-y-3 border-t border-[#1E1C19]/10 p-4 sm:p-5 dark:border-[#DCD3C4]/12">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                  CBSE Step-Marking Evaluation
                </span>
                <div className="flex items-center gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80">
                  <button
                    type="button"
                    onClick={() => setModelChoice('lite')}
                    className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium cursor-pointer ${
                      modelChoice === 'lite'
                        ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                        : 'text-[#5C5447] dark:text-[#9D9384]'
                    }`}
                  >
                    Flash Lite
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelChoice('flash')}
                    className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium cursor-pointer ${
                      modelChoice === 'flash'
                        ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                        : 'text-[#5C5447] dark:text-[#9D9384]'
                    }`}
                  >
                    Gemini 4
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCheckPyqPhoto(e)}
                className="space-y-3"
              >
                <input
                  type="text"
                  value={pyqPrompt}
                  onChange={(e) => setPyqPrompt(e.target.value)}
                  placeholder="Question text (optional)..."
                  maxLength={400}
                  className="min-h-[42px] w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/60 px-3.5 py-2 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/60 dark:text-[#F3EFE7]"
                />

                <textarea
                  rows={3}
                  value={typedAnswer}
                  onChange={(e) => {
                    soundEngine.play('key');
                    setTypedAnswer(e.target.value.slice(0, 1200));
                  }}
                  placeholder="Typed steps (optional if snapping pages)..."
                  maxLength={1200}
                  className="w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/60 p-3 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/60 dark:text-[#F3EFE7]"
                />

                {photos.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {photos.map((p, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[#1E1C19]/15 bg-[#0A0A0B]"
                      >
                        <img
                          src={p.thumbUrl}
                          alt={`Snapped handwritten page ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F5F1EA]">
                          P{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setPhotos((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          aria-label={`Remove page ${idx + 1}`}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded bg-black/75 text-[#F5F1EA] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setSnapOpen(true);
                  }}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#1E1C19]/25 px-4 py-2.5 text-xs font-semibold text-[#181715] hover:border-[#181715]/50 dark:border-[#DCD3C4]/25 dark:text-[#EDE8DF] cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {photos.length > 0
                      ? `Manage Pages (${photos.length}/4)`
                      : 'Snap / Upload Pages (1–4)'}
                  </span>
                </button>

                {errorMsg && (
                  <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={checking}
                  className="stone-btn-primary min-h-[44px] w-full text-xs whitespace-nowrap cursor-pointer"
                >
                  {checking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Evaluating...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Grade Answer</span>
                    </>
                  )}
                </button>
              </form>

              {gradeResult && (
                <div className="glass-surface-subtle space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-2 dark:border-[#DCD3C4]/12">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{gradeResult.verdict}</span>
                    </span>
                    <span className="font-mono text-base font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                      {gradeResult.scoreAwarded}/{gradeResult.maxMarks}
                    </span>
                  </div>

                  <div className="text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                    <MarkdownText
                      text={`**Feedback:** ${gradeResult.conceptFeedback}`}
                    />
                  </div>
                  <div className="text-xs text-[#181715] dark:text-[#F3EFE7]">
                    <MarkdownText text={gradeResult.improvedAnswer} />
                  </div>

                  {savedReviewId && (
                    <button
                      type="button"
                      onClick={() => onOpenRecentTests(savedReviewId)}
                      className="text-xs font-semibold text-[#181715] underline underline-offset-2 dark:text-[#DCD3C4] cursor-pointer"
                    >
                      Open in Recent Tests
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <PhotoSnapModal
        isOpen={snapOpen}
        title="Snap Handwritten Answer (1–4 Pages)"
        maxPages={4}
        initialPhotos={photos}
        onClose={() => setSnapOpen(false)}
        onConfirmMultiple={(captured) => {
          setPhotos(captured);
          setSnapOpen(false);
        }}
      />
    </div>
  );
};
