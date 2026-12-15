import React, { useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  AdaptiveDifficultyTier,
  AiModelChoice,
  CustomTestItem,
  ExamSessionQuestion,
  SubjectId,
} from '../types/study';
import { soundEngine } from '../utils/soundEngine';
import { LiquidGlassPicker } from './LiquidGlassPicker';

interface CustomTestRunnerProps {
  onOpenReview?: (reviewId: string) => void;
}

export const CustomTestRunner: React.FC<CustomTestRunnerProps> = () => {
  const { state, metrics, startExamSession } = useStudyStore();

  const [subjectId, setSubjectId] = useState<SubjectId>('maths');
  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const [chapterScope, setChapterScope] = useState<string>('all');
  const [difficultyMode, setDifficultyMode] =
    useState<AdaptiveDifficultyTier>('adaptive');
  const [paperMix, setPaperMix] = useState<'compact' | 'standard'>('compact');
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recentAvgPct = useMemo(() => {
    if (state.mockTests.length === 0) return null;
    const sum = state.mockTests.reduce(
      (acc, m) => acc + (m.score / m.maxMarks) * 100,
      0
    );
    return Math.round(sum / state.mockTests.length);
  }, [state.mockTests]);

  const targetedWeak = useMemo(() => {
    const subjWeak = metrics.weakChapters.filter(
      (w) => w.subjectId === subjectId
    );
    return (subjWeak.length > 0 ? subjWeak : metrics.weakChapters).slice(0, 3);
  }, [metrics.weakChapters, subjectId]);

  const handleSubjectChange = (next: SubjectId) => {
    setSubjectId(next);
    setChapterScope('all');
  };

  const handleGenerateAndLaunch = async () => {
    if (generating) return;
    soundEngine.play('tap');
    setGenerating(true);
    setErrorMsg(null);

    const subj = SUBJECT_MAP[subjectId];
    const selectedChapters =
      chapterScope === 'all'
        ? subjectChapters
        : subjectChapters.filter((c) => c.id === chapterScope);

    const mcqCount = paperMix === 'standard' ? 5 : 3;
    const writtenCount = paperMix === 'standard' ? 3 : 2;

    try {
      const res = await fetch('/api/ai/custom-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId,
          subjectName: subj.name,
          subjectCode: subj.code,
          difficultyMode,
          recentAvgPct,
          mcqCount,
          writtenCount,
          modelChoice,
          chapters: selectedChapters.map((c) => ({ id: c.id, name: c.name })),
          weakChapters: targetedWeak.map((w) => ({
            name: w.chapterName,
            reason: w.primaryReason,
            marksLost: w.totalMarksLost,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Could not generate adaptive test.');
        return;
      }

      const list: CustomTestItem[] = Array.isArray(data.items)
        ? data.items
        : [];
      if (list.length === 0) {
        soundEngine.play('error');
        setErrorMsg('No questions returned. Try again.');
        return;
      }

      const sessionItems: ExamSessionQuestion[] = list.map((it) => {
        const validChapterId =
          it.chapterId && CHAPTER_MAP[it.chapterId]
            ? it.chapterId
            : selectedChapters[0]?.id ?? CHAPTERS[0].id;
        return {
          id: it.id,
          type: it.type,
          marks: it.marks,
          subjectId,
          chapterId: validChapterId,
          chapterName: it.chapterName,
          questionText: it.questionText,
          options: it.options,
          correctIndex: it.correctIndex,
          hint: it.hint,
          keyPoints: it.keyPoints,
          modelAnswer: it.modelAnswer,
          explanation: it.explanation,
        };
      });

      soundEngine.play('progress');
      startExamSession({
        id: `custom-exam-${Date.now()}`,
        title: data.title || `${subj.name} Adaptive Test`,
        subtitle:
          data.difficultySummary ||
          'Adaptive difficulty calibrated from your recent scores.',
        source: 'custom',
        subjectId,
        difficultyTier: data.difficultySummary || difficultyMode,
        items: sessionItems,
      });
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error reaching custom test generator.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="surface-3d-elevated p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
              Adaptive Custom Test
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
              {recentAvgPct !== null
                ? `Calibrated to your ${recentAvgPct}% avg`
                : 'Targets high-weightage chapters'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setModelChoice('lite');
              }}
              className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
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
          chapterId={chapterScope}
          onChangeChapter={setChapterScope}
          allowAllChapters
          allChaptersLabel="All Weak + Key Chapters"
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
              Difficulty Calibration
            </p>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              {(
                [
                  { id: 'easy', label: 'Easy' },
                  { id: 'medium', label: 'Medium' },
                  { id: 'hard', label: 'Hard' },
                  { id: 'expert', label: 'Expert' },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setDifficultyMode(d.id);
                  }}
                  className={`min-h-[38px] rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    difficultyMode === d.id
                      ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                      : 'text-[#5C5447] dark:text-[#9D9384]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
              Paper Format
            </p>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setPaperMix('compact');
                }}
                className={`min-h-[38px] rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  paperMix === 'compact'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                3 MCQ + 2 Written
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setPaperMix('standard');
                }}
                className={`min-h-[38px] rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  paperMix === 'standard'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                5 MCQ + 3 Written
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerateAndLaunch()}
          className="stone-btn-primary min-h-[46px] w-full text-xs whitespace-nowrap cursor-pointer"
        >
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Building Paper &amp; Launching Exam Arena...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Build &amp; Launch Full-Screen Adaptive Test</span>
            </>
          )}
        </button>

        {errorMsg && (
          <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
            {errorMsg}
          </p>
        )}
      </section>
    </div>
  );
};
