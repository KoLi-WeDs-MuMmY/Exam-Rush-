import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CHAPTERS,
  CHAPTER_MAP,
  SUBJECTS,
  SUBJECT_MAP,
} from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  LostMarkEntry,
  MockTestEntry,
  SavedTestReview,
  SubjectId,
} from '../types/study';
import { soundEngine } from '../utils/soundEngine';
import {
  deleteSavedTestReview,
  loadSavedTestReviews,
} from '../utils/testReviewStorage';
import { MarkdownText } from './MarkdownText';
import { QuestionDiagram } from './QuestionDiagram';

interface RecentTestsViewProps {
  initialReviewId?: string | null;
  onClearInitialReview?: () => void;
  onOpenChapterGuide: (chapterId: string) => void;
  onJumpToCustomTest: () => void;
}

type UnifiedTestRow =
  | {
      kind: 'review';
      id: string;
      date: string;
      subjectId: SubjectId;
      title: string;
      score: number;
      maxMarks: number;
      subtitle: string;
      review: SavedTestReview;
    }
  | {
      kind: 'mock';
      id: string;
      date: string;
      subjectId: SubjectId;
      title: string;
      score: number;
      maxMarks: number;
      subtitle: string;
      mock: MockTestEntry;
    };

export const RecentTestsView: React.FC<RecentTestsViewProps> = ({
  initialReviewId,
  onClearInitialReview,
  onOpenChapterGuide,
  onJumpToCustomTest,
}) => {
  const { state, metrics, addMockTest, deleteMockTest } = useStudyStore();

  const [reviews, setReviews] = useState<SavedTestReview[]>(() =>
    loadSavedTestReviews()
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    initialReviewId ?? null
  );
  const [itemIdx, setItemIdx] = useState(0);
  const [showLogForm, setShowLogForm] = useState(false);

  // Offline Sample Paper Manual Log Form
  const [subjectId, setSubjectId] = useState<SubjectId>('maths');
  const [paperTitle, setPaperTitle] = useState('');
  const [testDate, setTestDate] = useState(state.activeDate);
  const [scoreInput, setScoreInput] = useState('');
  const [draftLostMarks, setDraftLostMarks] = useState<
    Omit<LostMarkEntry, 'id'>[]
  >([]);
  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const [rowChapterId, setRowChapterId] = useState(subjectChapters[0]?.id ?? '');
  const [rowMarks, setRowMarks] = useState('4');
  const [rowReason, setRowReason] =
    useState<LostMarkEntry['reason']>('Concept Gap');
  const [rowNote, setRowNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setReviews(loadSavedTestReviews());
  }, [state.mockTests.length]);

  useEffect(() => {
    if (initialReviewId) {
      setReviews(loadSavedTestReviews());
      setSelectedId(initialReviewId);
      setItemIdx(0);
    }
  }, [initialReviewId]);

  const maxMarks = SUBJECT_MAP[subjectId].theoryMarks;

  const unifiedRows = useMemo<UnifiedTestRow[]>(() => {
    const revRows: UnifiedTestRow[] = reviews.map((rev) => ({
      kind: 'review',
      id: rev.id,
      date: rev.date,
      subjectId: rev.subjectId,
      title: rev.title,
      score: rev.score,
      maxMarks: rev.maxMarks,
      subtitle: `${rev.items.length} questions · Full Q&A Review`,
      review: rev,
    }));

    // Deduplicate against seeded mockLogId or same-day title matches so every baseline & AI test opens rich Q&A
    const linkedMockIds = new Set(
      reviews.map((r) => r.mockLogId).filter(Boolean) as string[]
    );
    const reviewPrefixes = new Set(
      reviews.map((r) => `${r.date}:${r.title.toLowerCase()}`)
    );

    const mockRows: UnifiedTestRow[] = state.mockTests
      .filter((m) => {
        if (linkedMockIds.has(m.id)) return false;
        const cleanTitle = m.paperTitle
          .replace(/\s*\([^)]*\)\s*$/, '')
          .toLowerCase();
        return !reviewPrefixes.has(`${m.date}:${cleanTitle}`);
      })
      .map((m) => ({
        kind: 'mock',
        id: m.id,
        date: m.date,
        subjectId: m.subjectId,
        title: m.paperTitle,
        score: m.score,
        maxMarks: m.maxMarks,
        subtitle:
          m.lostMarks.length > 0
            ? `${m.lostMarks.length} weak chapter tag(s)`
            : 'Score logged',
        mock: m,
      }));

    return [...revRows, ...mockRows].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [reviews, state.mockTests]);

  const activeRow = useMemo(
    () => unifiedRows.find((r) => r.id === selectedId) ?? null,
    [unifiedRows, selectedId]
  );

  const handleCloseDetail = () => {
    soundEngine.play('tap');
    setSelectedId(null);
    setItemIdx(0);
    onClearInitialReview?.();
  };

  const handleDeleteRow = (row: UnifiedTestRow) => {
    soundEngine.play('tap');
    if (row.kind === 'review') {
      const next = deleteSavedTestReview(row.id);
      setReviews(next);
      if (row.review.mockLogId) {
        deleteMockTest(row.review.mockLogId);
      }
    } else {
      deleteMockTest(row.id);
    }
    if (selectedId === row.id) {
      handleCloseDetail();
    }
  };

  const handleAddLostMarkRow = () => {
    const marks = Number(rowMarks);
    if (!rowChapterId || Number.isNaN(marks) || marks <= 0) {
      soundEngine.play('error');
      setFormError('Select a chapter and enter marks lost (> 0).');
      return;
    }
    soundEngine.play('tap');
    setDraftLostMarks((prev) => [
      ...prev,
      {
        chapterId: rowChapterId,
        marksLost: marks,
        reason: rowReason,
        note: rowNote.trim() || 'Review via 4-stage Workaround.',
      },
    ]);
    setRowNote('');
    setFormError(null);
  };

  const handleSaveManualMock = (e: React.FormEvent) => {
    e.preventDefault();
    const score = Number(scoreInput);
    if (Number.isNaN(score) || score < 0 || score > maxMarks) {
      soundEngine.play('error');
      setFormError(`Enter a valid score between 0 and ${maxMarks}.`);
      return;
    }
    soundEngine.play('progress');
    addMockTest({
      subjectId,
      paperTitle:
        paperTitle.trim() ||
        `Sample Paper · ${SUBJECT_MAP[subjectId].name} (${SUBJECT_MAP[subjectId].code})`,
      date: testDate,
      score,
      maxMarks,
      lostMarks: draftLostMarks.map((d, idx) => ({
        ...d,
        id: `lm-${Date.now()}-${idx}`,
      })),
    });
    setPaperTitle('');
    setScoreInput('');
    setDraftLostMarks([]);
    setFormError(null);
    setShowLogForm(false);
  };

  // Detailed Question-by-Question Review Screen
  if (activeRow) {
    const pct = Math.round(
      (activeRow.score / Math.max(1, activeRow.maxMarks)) * 100
    );
    const subj = SUBJECT_MAP[activeRow.subjectId];

    if (activeRow.kind === 'review') {
      const rev = activeRow.review;
      const currentQ = rev.items[itemIdx] ?? rev.items[0] ?? null;

      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCloseDetail}
              className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Recent Tests</span>
            </button>

            <button
              type="button"
              onClick={() => handleDeleteRow(activeRow)}
              aria-label={`Delete ${rev.title}`}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <section className="glass-surface p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                {subj.name} ({subj.code}) · {rev.date}
              </p>
              <h2 className="mt-0.5 font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                {rev.title}
              </h2>
              <p className="mt-0.5 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                {rev.difficultyTier}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-2xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                {rev.score}/{rev.maxMarks}
              </p>
              <p className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                {pct}%
              </p>
            </div>
          </section>

          {currentQ && (
            <section className="glass-surface p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
                <button
                  type="button"
                  disabled={itemIdx === 0}
                  onClick={() => {
                    soundEngine.play('tap');
                    setItemIdx((i) => Math.max(0, i - 1));
                  }}
                  className="stone-btn-ghost min-h-[42px] px-3 text-xs whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Prev</span>
                </button>

                <div className="text-center">
                  <p className="font-mono text-xs font-bold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
                    Q{itemIdx + 1}/{rev.items.length} · Awarded{' '}
                    {currentQ.awardedMarks}/{currentQ.maxMarks}m
                  </p>
                  <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    {currentQ.chapterName} ·{' '}
                    {currentQ.type === 'mcq' ? 'MCQ' : 'Written'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={itemIdx >= rev.items.length - 1}
                  onClick={() => {
                    soundEngine.play('tap');
                    setItemIdx((i) =>
                      Math.min(rev.items.length - 1, i + 1)
                    );
                  }}
                  className="stone-btn-ghost min-h-[42px] px-3 text-xs whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {rev.items.map((it, idx) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setItemIdx(idx);
                    }}
                    className={`min-h-[36px] rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums cursor-pointer ${
                      idx === itemIdx
                        ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                        : 'border border-[#1E1C19]/12 text-[#5C5447] dark:border-[#DCD3C4]/14 dark:text-[#9D9384]'
                    }`}
                  >
                    Q{idx + 1} ({it.awardedMarks}/{it.maxMarks})
                  </button>
                ))}
              </div>

              <div className="glass-surface-subtle p-4 font-exam font-medium text-[#181715] dark:text-[#F5F1EA]">
                <MarkdownText text={currentQ.questionText} />
                <QuestionDiagram spec={currentQ.diagram} />
              </div>

              <div className="glass-surface-subtle p-3.5 space-y-2">
                <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                  What You Answered
                </p>
                {currentQ.photoThumb && (
                  <img
                    src={currentQ.photoThumb}
                    alt="Submitted handwritten answer"
                    className="max-h-44 rounded-lg border border-[#1E1C19]/15 object-contain"
                  />
                )}
                <p className="text-xs leading-relaxed text-[#181715] dark:text-[#F3EFE7]">
                  {currentQ.studentAnswer}
                </p>
              </div>

              {currentQ.stepBreakdown && currentQ.stepBreakdown.length > 0 && (
                <div className="glass-surface-subtle p-3.5 space-y-2">
                  <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                    CBSE Step-Marking Rubric
                  </p>
                  <div className="divide-y divide-[#1E1C19]/10 dark:divide-[#DCD3C4]/10">
                    {currentQ.stepBreakdown.map((sb, sIdx) => (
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

              <div className="glass-surface-subtle p-3.5 space-y-1.5">
                <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                  Correct / Model CBSE Answer
                </p>
                <div className="text-xs leading-relaxed text-[#181715] dark:text-[#F3EFE7]">
                  <MarkdownText text={currentQ.correctAnswer} />
                </div>
              </div>

              <div className="glass-surface-subtle p-3.5 space-y-2">
                <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                  Marks Explanation &amp; Takeaway
                </p>
                <div className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                  <MarkdownText text={currentQ.explanation} />
                </div>
                {currentQ.englishFix && (
                  <div className="border-t border-[#1E1C19]/10 pt-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/12 dark:text-[#CEC5B6]">
                    <MarkdownText
                      text={`**English Framing:** ${currentQ.englishFix}`}
                    />
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      );
    }

    const mock = activeRow.mock;
    return (
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCloseDetail}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>All Recent Tests</span>
          </button>

          <button
            type="button"
            onClick={() => handleDeleteRow(activeRow)}
            aria-label={`Delete ${mock.paperTitle}`}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7] cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <section className="glass-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
            <div>
              <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                {subj.name} ({subj.code}) · {mock.date}
              </p>
              <h2 className="mt-0.5 font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                {mock.paperTitle}
              </h2>
            </div>
            <div className="text-right">
              <p className="font-mono text-xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                {mock.score}/{mock.maxMarks}
              </p>
              <p className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                {pct}%
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
              Marks Lost Breakdown ({mock.lostMarks.length})
            </h3>
            {mock.lostMarks.length === 0 ? (
              <p className="mt-2 text-xs text-[#6B6254] dark:text-[#9D9384]">
                No chapter-wise lost marks were tagged for this entry.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {mock.lostMarks.map((lm) => (
                  <div
                    key={lm.id}
                    className="glass-surface-subtle flex flex-wrap items-center justify-between gap-2 p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                        {CHAPTER_MAP[lm.chapterId]?.name ?? lm.chapterId} ·{' '}
                        <span className="font-mono">-{lm.marksLost}m</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                        {lm.reason} · {lm.note}
                      </p>
                    </div>
                    {CHAPTER_MAP[lm.chapterId] && (
                      <button
                        type="button"
                        onClick={() => onOpenChapterGuide(lm.chapterId)}
                        className="inline-flex min-h-[38px] items-center gap-1 text-xs font-medium text-[#181715] underline-offset-2 hover:underline dark:text-[#DCD3C4] cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open Guide</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
            Recent Tests &amp; Full Q&amp;A Reviews ({unifiedRows.length})
          </h2>
          <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
            Tap any test to inspect questions, your answers, marks &amp; explanations
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.play('tap');
            setShowLogForm((v) => !v);
          }}
          className="stone-btn-ghost min-h-[42px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showLogForm ? 'Hide Paper Form' : 'Log Offline Paper'}</span>
        </button>
      </div>

      {showLogForm && (
        <form
          onSubmit={handleSaveManualMock}
          className="glass-surface space-y-3.5 p-4 sm:p-5"
        >
          <h3 className="font-display text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]">
            Log Full 50 / 80-Mark Sample Paper
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              aria-label="Paper subject"
              value={subjectId}
              onChange={(e) => {
                const next = e.target.value as SubjectId;
                setSubjectId(next);
                const first = CHAPTERS.find((c) => c.subjectId === next);
                setRowChapterId(first?.id ?? '');
                setDraftLostMarks([]);
              }}
              className="min-h-[44px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 py-2 text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Paper date"
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 py-2 font-mono text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
            />

            <input
              type="text"
              aria-label="Paper name"
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              placeholder="e.g. Pre-Board Set 1"
              className="min-h-[44px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 py-2 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
            />

            <input
              type="number"
              aria-label="Score achieved"
              min={0}
              max={maxMarks}
              value={scoreInput}
              onChange={(e) => setScoreInput(e.target.value)}
              placeholder={`Score / ${maxMarks}`}
              className="min-h-[44px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 py-2 font-mono text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
            />
          </div>

          <div className="border-t border-[#1E1C19]/10 pt-3 dark:border-[#DCD3C4]/10 space-y-2">
            <p className="text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
              Tag Lost Marks (Feeds Adaptive Custom Tests)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                aria-label="Chapter where marks were lost"
                value={rowChapterId}
                onChange={(e) => setRowChapterId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs text-[#181715] dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7] sm:col-span-4"
              >
                {subjectChapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <input
                type="number"
                min={1}
                max={maxMarks}
                aria-label="Marks lost"
                value={rowMarks}
                onChange={(e) => setRowMarks(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-2.5 py-2 font-mono text-xs text-[#181715] dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7] sm:col-span-2"
              />

              <select
                aria-label="Reason for lost marks"
                value={rowReason}
                onChange={(e) =>
                  setRowReason(e.target.value as LostMarkEntry['reason'])
                }
                className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-2.5 py-2 text-xs text-[#181715] dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7] sm:col-span-3"
              >
                <option value="Concept Gap">Concept Gap</option>
                <option value="Silly Mistake">Silly Mistake</option>
                <option value="English Framing">English Framing</option>
              </select>

              <button
                type="button"
                onClick={handleAddLostMarkRow}
                className="stone-btn-ghost min-h-[42px] px-3 text-xs whitespace-nowrap sm:col-span-3 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Tag</span>
              </button>
            </div>

            {draftLostMarks.length > 0 && (
              <ul className="divide-y divide-[#1E1C19]/10 text-xs dark:divide-[#DCD3C4]/10">
                {draftLostMarks.map((d, i) => (
                  <li key={i} className="flex items-center justify-between py-1.5">
                    <span className="truncate text-[#4B453B] dark:text-[#CEC5B6]">
                      {CHAPTER_MAP[d.chapterId]?.name} · {d.reason}
                    </span>
                    <span className="font-mono font-semibold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                      -{d.marksLost}m
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {formError && (
            <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="stone-btn-primary min-h-[44px] w-full text-xs cursor-pointer"
          >
            Save Sample Paper
          </button>
        </form>
      )}

      {metrics.weakChapters.length > 0 && (
        <section className="glass-surface p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
              Priority Weak Chapters
            </h3>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                onJumpToCustomTest();
              }}
              className="text-xs font-semibold text-[#181715] underline underline-offset-2 dark:text-[#DCD3C4] cursor-pointer"
            >
              Generate Adaptive Test for Weak Areas
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {metrics.weakChapters.slice(0, 3).map((wk) => (
              <div
                key={wk.chapterId}
                className="glass-surface-subtle flex items-center justify-between gap-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                    {wk.chapterName}
                  </p>
                  <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    {wk.primaryReason} · -{wk.totalMarksLost}m
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChapterGuide(wk.chapterId)}
                  aria-label={`Open guide for ${wk.chapterName}`}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#181715] dark:text-[#DCD3C4] cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {unifiedRows.length === 0 ? (
        <section className="glass-surface p-6 text-center space-y-2">
          <p className="text-sm font-medium text-[#181715] dark:text-[#F3EFE7]">
            No recent tests taken yet
          </p>
          <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
            Take an AI Custom Test, check a handwritten PYQ, or log an offline sample paper above to review marks and explanations here.
          </p>
        </section>
      ) : (
        <div className="space-y-2.5">
          {unifiedRows.map((row) => {
            const subj = SUBJECT_MAP[row.subjectId];
            const pct = Math.round(
              (row.score / Math.max(1, row.maxMarks)) * 100
            );
            return (
              <article
                key={row.id}
                className="glass-surface flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4"
              >
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setSelectedId(row.id);
                    setItemIdx(0);
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                    <span className={`font-medium ${subj.accentColor}`}>
                      {subj.name} ({subj.code})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{row.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.subtitle}</span>
                  </div>
                  <h3 className="mt-1 font-display text-sm font-semibold leading-snug text-[#181715] dark:text-[#F3EFE7]">
                    {row.title}
                  </h3>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setSelectedId(row.id);
                      setItemIdx(0);
                    }}
                    className="text-right cursor-pointer min-h-[44px] px-2 flex flex-col justify-center"
                  >
                    <span className="font-mono text-sm font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                      {row.score}/{row.maxMarks}
                    </span>
                    <span className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                      {pct}% · Review
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteRow(row)}
                    aria-label={`Delete ${row.title}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
