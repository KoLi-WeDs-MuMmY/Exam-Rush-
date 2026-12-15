import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Download,
  FileQuestion,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Video,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  CHAPTERS,
  CHAPTER_MAP,
  STAGE_ORDER,
  STAGE_SHORT_LABELS,
  SUBJECTS,
  SUBJECT_MAP,
} from '../data/curriculum';
import { DIFFICULTY_LIMITS } from '../data/teacherVideos';
import { useStudyStore } from '../store/useStudyStore';
import {
  ExamSessionQuestion,
  SubjectId,
  WorkaroundStage,
} from '../types/study';
import {
  AI_NOTES_UPDATED_EVENT,
  loadAllAiChapterNotesMap,
  requestVideoTimestampJump,
} from '../utils/aiChapterNotes';
import { requestPdfNotesPreview } from '../utils/pdfExport';
import { downloadChapterNotesPdf } from '../utils/pdfNotesGenerator';
import { sampleBankMcqs, sampleBankPyqs } from '../utils/questionBankLoader';
import { soundEngine } from '../utils/soundEngine';
import { MarkdownText } from './MarkdownText';
import { MasteryVisualLab } from './MasteryVisualLab';
import { WeakTopicDrillPanel } from './WeakTopicDrillPanel';

type MasterySubScreen = 'hub' | 'subject' | 'vault' | 'visual' | 'drill' | 'notes';
type SubjectChapterFilter = 'all' | 'remaining' | 'mastered' | 'weak';

interface ChapterMatrixViewProps {
  onOpenChapterGuide: (chapterId: string) => void;
  onPracticeChapter: (chapterId: string) => void;
  onAskAiChapter: (chapterId: string) => void;
}

export const ChapterMatrixView: React.FC<ChapterMatrixViewProps> = ({
  onOpenChapterGuide,
  onPracticeChapter,
  onAskAiChapter,
}) => {
  const {
    state,
    toggleChapterStage,
    metrics,
    wrongQuestions,
    markWrongQuestionMastered,
    removeWrongQuestion,
    startExamSession,
  } = useStudyStore();

  const [subScreen, setSubScreen] = useState<MasterySubScreen>('hub');
  const [activeSubjectId, setActiveSubjectId] = useState<SubjectId>('maths');
  const [chapterFilter, setChapterFilter] = useState<SubjectChapterFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showMasteredVault, setShowMasteredVault] = useState(false);
  const [launchingChapterKey, setLaunchingChapterKey] = useState<string | null>(null);
  const [aiNotesMap, setAiNotesMap] = useState(() => loadAllAiChapterNotesMap());
  const [notesFilter, setNotesFilter] = useState<'all' | 'video' | SubjectId>('all');
  const [notesSearch, setNotesSearch] = useState('');
  const [openNoteFolders, setOpenNoteFolders] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const refresh = () => setAiNotesMap(loadAllAiChapterNotesMap());
    window.addEventListener(AI_NOTES_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(AI_NOTES_UPDATED_EVENT, refresh);
  }, []);

  const savedNotesEntries = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    return Object.values(aiNotesMap)
      .filter((entry) => Boolean(entry.notes && entry.notes.trim()))
      .map((entry) => ({
        entry,
        chapter: CHAPTER_MAP[entry.chapterId],
      }))
      .filter((item): item is { entry: typeof item.entry; chapter: NonNullable<typeof item.chapter> } =>
        Boolean(item.chapter)
      )
      .filter(({ entry, chapter }) => {
        if (notesFilter === 'video' && !entry.videoId && !entry.videoTitle) return false;
        if (notesFilter !== 'all' && notesFilter !== 'video' && chapter.subjectId !== notesFilter) {
          return false;
        }
        if (
          q &&
          !chapter.name.toLowerCase().includes(q) &&
          !(entry.videoTitle || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.entry.generatedAt.localeCompare(a.entry.generatedAt));
  }, [aiNotesMap, notesFilter, notesSearch]);

  const totalSavedNotesCount = useMemo(
    () =>
      Object.values(aiNotesMap).filter(
        (n) => Boolean(n.notes?.trim()) && Boolean(CHAPTER_MAP[n.chapterId])
      ).length,
    [aiNotesMap]
  );

  const weakMap = useMemo(() => {
    const map = new Map<string, { marksLost: number; reason: string }>();
    for (const wk of metrics.weakChapters) {
      map.set(wk.chapterId, {
        marksLost: wk.totalMarksLost,
        reason: wk.primaryReason,
      });
    }
    return map;
  }, [metrics.weakChapters]);

  const unmasteredWrongCount = useMemo(
    () => wrongQuestions.filter((w) => !w.mastered).length,
    [wrongQuestions]
  );

  const activeWrongList = useMemo(
    () => wrongQuestions.filter((w) => showMasteredVault || !w.mastered),
    [wrongQuestions, showMasteredVault]
  );

  const subjectStats = useMemo(() => {
    return SUBJECTS.map((subj) => {
      const chapters = CHAPTERS.filter((c) => c.subjectId === subj.id);
      let masteredChapters = 0;
      let weakCount = 0;
      for (const ch of chapters) {
        const st = state.chapterProgress[ch.id]?.stages;
        const done = st ? STAGE_ORDER.filter((s) => st[s]).length : 0;
        if (done === 4) masteredChapters++;
        if (weakMap.has(ch.id)) weakCount++;
      }
      return {
        subj,
        totalChapters: chapters.length,
        masteredChapters,
        weakCount,
        pct: metrics.subjectMastery[subj.id]?.pct ?? 0,
        completedStages: metrics.subjectMastery[subj.id]?.completedStages ?? 0,
        totalStages: metrics.subjectMastery[subj.id]?.totalStages ?? 0,
      };
    });
  }, [state.chapterProgress, metrics.subjectMastery, weakMap]);

  const activeSubjectChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CHAPTERS.filter((ch) => {
      if (ch.subjectId !== activeSubjectId) return false;
      const st = state.chapterProgress[ch.id]?.stages;
      const done = st ? STAGE_ORDER.filter((s) => st[s]).length : 0;
      if (chapterFilter === 'remaining' && done === 4) return false;
      if (chapterFilter === 'mastered' && done !== 4) return false;
      if (chapterFilter === 'weak' && !weakMap.has(ch.id)) return false;
      if (
        q &&
        !ch.name.toLowerCase().includes(q) &&
        !ch.unitOrBook.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeSubjectId, chapterFilter, searchQuery, state.chapterProgress, weakMap]);

  const handleOpenSubject = (subjId: SubjectId) => {
    soundEngine.play('tap');
    setActiveSubjectId(subjId);
    setChapterFilter('all');
    setSearchQuery('');
    setSubScreen('subject');
  };

  const handleQuickPractice = async (
    chapterId: string,
    kind: 'mcq' | 'pyq'
  ) => {
    const ch = CHAPTER_MAP[chapterId];
    if (!ch || launchingChapterKey) return;
    soundEngine.play('tap');
    setLaunchingChapterKey(`${chapterId}-${kind}`);

    try {
      if (kind === 'mcq') {
        const picked = await sampleBankMcqs({
          subjectId: ch.subjectId,
          chapterId: ch.id,
          count: 10,
          difficulty: 'all',
        });
        if (picked.length === 0) {
          onPracticeChapter(ch.id);
          return;
        }
        const items: ExamSessionQuestion[] = picked.map((q) => ({
          id: q.id,
          type: 'mcq',
          marks: 1,
          subjectId: q.subjectId,
          chapterId: q.chapterId,
          chapterName: ch.name,
          yearTag: q.yearTag,
          difficultyRank: q.difficultyRank,
          sourceRef: q.sourceRef,
          questionText: q.questionText,
          options: q.options,
          correctIndex: q.correctIndex,
          modelAnswer: `${['A', 'B', 'C', 'D'][q.correctIndex]}. ${q.options[q.correctIndex]}`,
          explanation: q.explanation,
          diagram: q.diagram,
        }));
        startExamSession({
          id: `mastery-mcq-${Date.now()}`,
          title: `${ch.name} · MCQs`,
          subtitle: `${SUBJECT_MAP[ch.subjectId].name} · ${items.length} Questions`,
          source: 'mcq',
          subjectId: ch.subjectId,
          difficultyTier: 'Mastery Chapter Practice',
          items,
        });
      } else {
        const picked = await sampleBankPyqs({
          subjectId: ch.subjectId,
          chapterId: ch.id,
          count: 6,
        });
        if (picked.length === 0) {
          onPracticeChapter(ch.id);
          return;
        }
        const items: ExamSessionQuestion[] = picked.map((q) => ({
          id: q.id,
          type: 'written',
          marks: q.marks,
          subjectId: q.subjectId,
          chapterId: q.chapterId,
          chapterName: ch.name,
          yearTag: q.yearTag,
          difficultyRank: q.difficultyRank,
          sourceRef: q.sourceRef,
          questionText: q.questionText,
          hint: q.hint,
          keyPoints: q.keyPoints,
          modelAnswer: q.modelAnswer,
          explanation: `CBSE Marking Key Points: ${q.keyPoints.join(' · ')}`,
          diagram: q.diagram,
        }));
        startExamSession({
          id: `mastery-pyq-${Date.now()}`,
          title: `${ch.name} · Board PYQs`,
          subtitle: `${SUBJECT_MAP[ch.subjectId].name} · ${items.length} Questions`,
          source: 'pyq',
          subjectId: ch.subjectId,
          difficultyTier: 'Mastery Chapter PYQs',
          items,
        });
      }
    } finally {
      setLaunchingChapterKey(null);
    }
  };

  const handleRetryWrongQuestions = () => {
    const queue = wrongQuestions.filter((w) => !w.mastered).slice(0, 15);
    if (queue.length === 0) return;
    soundEngine.play('tap');
    const sessionItems: ExamSessionQuestion[] = queue.map((w) => ({
      id: w.id,
      type: w.type,
      marks: w.marks,
      subjectId: w.subjectId,
      chapterId: w.chapterId,
      chapterName: w.chapterName,
      questionText: w.questionText,
      options: w.options,
      correctIndex: w.correctIndex,
      hint: w.hint,
      keyPoints: w.keyPoints,
      modelAnswer: w.correctAnswer,
      explanation: w.explanation,
    }));

    startExamSession({
      id: `retry-vault-${Date.now()}`,
      title: 'Wrong-Question Vault Drill',
      subtitle: `${sessionItems.length} missed questions · Answer correctly to mark mastered`,
      source: 'mistake_retry',
      subjectId: queue[0].subjectId,
      difficultyTier: 'Spaced Repetition Retry',
      items: sessionItems,
    });
  };

  // SUB-SCREEN -1: NOTES DIRECTORY (chapter folders -> Part 1, Part 2 ... n)
  if (subScreen === 'notes') {
    const totalPartsCount = Object.values(aiNotesMap).reduce(
      (sum, entry) => sum + (entry.parts?.length ?? (entry.notes?.trim() ? 1 : 0)),
      0
    );

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSubScreen('hub');
            }}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mastery</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              Notes Directory
            </h1>
            <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {totalSavedNotesCount} chapters · {totalPartsCount} saved parts (Part 1, 2...) 
            </p>
          </div>
        </div>

        <section className="glass-surface p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Saved' },
                  { id: 'video', label: 'Video-Derived' },
                  { id: 'maths', label: 'Maths' },
                  { id: 'science', label: 'Science' },
                  { id: 'sst', label: 'SST' },
                  { id: 'english', label: 'English' },
                  { id: 'kannada', label: 'Kannada' },
                ] as { id: 'all' | 'video' | SubjectId; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setNotesFilter(f.id);
                  }}
                  className={`min-h-[34px] rounded-xl px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    notesFilter === f.id ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7B7265]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={notesSearch}
                onChange={(e) => setNotesSearch(e.target.value)}
                placeholder="Search chapter or lecture..."
                className="min-h-[38px] w-full rounded-xl border border-[#1E1C19]/14 bg-[#FAF8F4]/70 pl-8 pr-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/16 dark:bg-[#0B0B0C]/65 dark:text-[#F3EFE7]"
              />
            </div>
          </div>
        </section>

        {savedNotesEntries.length === 0 ? (
          <section className="glass-surface p-8 text-center space-y-2">
            <p className="font-display text-sm font-semibold text-[#181715] dark:text-[#F5F1EA]">
              No saved AI notes yet matching this filter
            </p>
            <p className="text-xs leading-relaxed text-[#6B6254] dark:text-[#9D9384]">
              Open any Today Goal with a video. The AI notes for that goal are saved here as Part 1, Part 2, and so on.
            </p>
          </section>
        ) : (
          <div className="space-y-3">
            {savedNotesEntries.map(({ entry, chapter }) => {
              const prog = state.chapterProgress[chapter.id];
              const parts =
                entry.parts && entry.parts.length > 0
                  ? entry.parts
                  : [
                      {
                        id: `${chapter.id}-part-1`,
                        partNumber: 1,
                        title: 'Part 1',
                        notes: entry.notes,
                        generatedAt: entry.generatedAt,
                        modelUsed: entry.modelUsed,
                        videoId: entry.videoId,
                        videoTitle: entry.videoTitle,
                        videoAuthor: entry.videoAuthor,
                        timestampMarkers: entry.timestampMarkers,
                      },
                    ];
              const isOpen = openNoteFolders[chapter.id] ?? true;

              return (
                <article
                  key={chapter.id}
                  className={`glass-surface luminous-card float-3d p-4 space-y-3`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setOpenNoteFolders((prev) => ({
                        ...prev,
                        [chapter.id]: !(prev[chapter.id] ?? true),
                      }));
                    }}
                    className="flex w-full items-start justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                        {SUBJECT_MAP[chapter.subjectId].name} · {chapter.weightageLabel} ·{' '}
                        {parts.length} part{parts.length > 1 ? 's' : ''} · Updated{' '}
                        {new Date(entry.generatedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </p>
                      <h2 className="font-display mt-0.5 text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                        {chapter.name}
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0] shrink-0">
                      {isOpen ? 'Hide parts' : 'Show parts'}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        requestPdfNotesPreview(chapter.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('progress');
                        downloadChapterNotesPdf({
                          chapterId: chapter.id,
                          progress: prog,
                          aiNotes: entry,
                        });
                      }}
                      className="stone-btn-primary min-h-[38px] px-3 text-xs whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download .pdf (all parts)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onOpenChapterGuide(chapter.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Chapter Guide</span>
                    </button>
                  </div>

                  {isOpen && (
                    <div className="space-y-2.5 border-t border-[#1E1C19]/10 pt-3 dark:border-[#DCD3C4]/10">
                      {parts.map((part) => {
                        const snippet = part.notes
                          .replace(/#{1,4}\s+/g, '')
                          .replace(/\n+/g, ' ')
                          .trim()
                          .slice(0, 220);
                        return (
                          <div
                            key={part.id}
                            className="glass-surface-subtle p-3 space-y-2"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                                  {part.title}
                                </p>
                                <p className="mt-0.5 text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                                  {part.goalTitle ? `${part.goalTitle} · ` : ''}
                                  Saved{' '}
                                  {new Date(part.generatedAt).toLocaleString('en-IN', {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: 'numeric',
                                    minute: '2-digit',
                                    hour12: true,
                                  })}
                                  {part.sliceLabel ? ` · Watch window ${part.sliceLabel}` : ''}
                                </p>
                                {(part.videoTitle || part.videoId) && (
                                  <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B453B] dark:text-[#CEC5B6]">
                                    <Video className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>
                                      {part.videoTitle || `YouTube Lecture (${part.videoId})`}
                                    </span>
                                  </p>
                                )}
                              </div>
                            </div>

                            {part.timestampMarkers && part.timestampMarkers.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {part.timestampMarkers.map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                      soundEngine.play('tap');
                                      requestVideoTimestampJump({
                                        chapterId: chapter.id,
                                        videoId: part.videoId || entry.videoId,
                                        seconds: m.seconds,
                                        topic: m.topic,
                                      });
                                    }}
                                    title={m.takeaway || m.topic}
                                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[#1E1C19]/15 bg-[#FAF8F4]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#181715] transition-colors hover:bg-[#181715] hover:text-[#F6F3EC] dark:border-[#DCD3C4]/18 dark:bg-[#141312] dark:text-[#EDE8DF] dark:hover:bg-[#DCD3C4] dark:hover:text-[#0B0B0C] cursor-pointer"
                                  >
                                    <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                    <span>{m.timeLabel}</span>
                                    <span className="max-w-[150px] truncate font-sans font-medium">
                                      {m.topic}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}

                            {snippet && (
                              <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                                {snippet}...
                              </p>
                            )}

                            <details className="group">
                              <summary className="cursor-pointer list-none text-[11px] font-semibold text-[#181715] underline-offset-2 hover:underline dark:text-[#DCD3C4]">
                                Read {part.title} notes
                              </summary>
                              <div className="mt-2 max-h-[380px] overflow-y-auto rounded-xl border border-[#1E1C19]/10 bg-[#FAF8F4]/70 p-3 text-sm dark:border-[#DCD3C4]/12 dark:bg-[#0B0B0C]/60">
                                <MarkdownText text={part.notes} />
                              </div>
                            </details>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // SUB-SCREEN 0: WEAK-TOPIC DAILY DRILL
  if (subScreen === 'drill') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSubScreen('hub');
            }}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mastery</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              Weak-Topic Daily Drill
            </h1>
            <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Active-recall flashcards · 5-Q micro-drill
            </p>
          </div>
        </div>

        <WeakTopicDrillPanel />
      </div>
    );
  }

  // SUB-SCREEN 1: VISUAL LAB
  if (subScreen === 'visual') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSubScreen('hub');
            }}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mastery</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              Mastery Visual &amp; Cheat-Sheet Lab
            </h1>
            <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              Cheat Sheets · Formulas · Science Diagrams · SST Maps
            </p>
          </div>
        </div>

        <MasteryVisualLab />
      </div>
    );
  }

  // SUB-SCREEN 2: WRONG-QUESTION VAULT
  if (subScreen === 'vault') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSubScreen('hub');
            }}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Mastery</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              Wrong-Question Vault
            </h1>
            <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {unmasteredWrongCount} active to master
            </p>
          </div>
        </div>

        <section className="glass-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
              Spaced Repetition Mistake Queue
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
              Missed or partial questions from tests land here until you solve them cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setShowMasteredVault((v) => !v);
              }}
              className="stone-btn-ghost min-h-[42px] px-3 text-xs cursor-pointer"
            >
              {showMasteredVault ? 'Hide Mastered' : 'Show Mastered'}
            </button>
            <button
              type="button"
              disabled={unmasteredWrongCount === 0}
              onClick={handleRetryWrongQuestions}
              className="stone-btn-primary min-h-[42px] px-4 text-xs cursor-pointer disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry Active ({unmasteredWrongCount})</span>
            </button>
          </div>
        </section>

        {activeWrongList.length === 0 ? (
          <section className="glass-surface p-8 text-center space-y-2">
            <p className="font-display text-sm font-semibold text-[#181715] dark:text-[#F5F1EA]">
              No active mistakes queued
            </p>
            <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
              Attempt MCQs or Board PYQs in Tests — missed questions appear here automatically.
            </p>
          </section>
        ) : (
          <div className="space-y-2.5">
            {activeWrongList.map((w) => (
              <article key={w.id} className="glass-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                      {SUBJECT_MAP[w.subjectId]?.name ?? w.subjectId} ·{' '}
                      {w.chapterName} · Missed {w.wrongCount}x
                      {w.mastered ? ' · Mastered' : ''}
                    </p>
                    <div className="mt-1 font-exam text-[#181715] dark:text-[#F5F1EA]">
                      <MarkdownText text={w.questionText} />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!w.mastered && (
                      <button
                        type="button"
                        onClick={() => markWrongQuestionMastered(w.id)}
                        className="stone-btn-ghost min-h-[38px] px-3 text-xs cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mastered</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeWrongQuestion(w.id)}
                      aria-label="Delete from vault"
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F5F1EA] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="glass-surface-subtle p-3">
                    <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#9D9384]">
                      Your Previous Answer
                    </p>
                    <p className="mt-1 text-[#4B453B] dark:text-[#CEC5B6]">
                      {w.studentAnswer}
                    </p>
                  </div>
                  <div className="glass-surface-subtle p-3">
                    <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#9D9384]">
                      Correct Answer
                    </p>
                    <div className="mt-1 text-[#181715] dark:text-[#F5F1EA]">
                      <MarkdownText text={w.correctAnswer} />
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  // SUB-SCREEN 3: EXPANDED SUBJECT CHECKLIST
  if (subScreen === 'subject') {
    const activeStat =
      subjectStats.find((s) => s.subj.id === activeSubjectId) ?? subjectStats[0];

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSubScreen('hub');
            }}
            className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Subjects</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              {activeStat.subj.name}
            </h1>
            <p className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {activeStat.masteredChapters}/{activeStat.totalChapters} chapters ·{' '}
              {activeStat.pct}%
            </p>
          </div>
        </div>

        {/* Subject Progress & Filter Bar */}
        <section className="glass-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              Code {activeStat.subj.code} · {activeStat.completedStages}/
              {activeStat.totalStages} stages done
            </span>
            <span className="font-mono font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
              {activeStat.pct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/15">
            <div
              className="h-full rounded-full bg-[#181715] transition-all duration-300 dark:bg-[#DCD3C4]"
              style={{ width: `${activeStat.pct}%` }}
            />
          </div>

          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'remaining', label: 'Remaining' },
                  { id: 'mastered', label: 'Mastered' },
                  { id: 'weak', label: `Weak (${activeStat.weakCount})` },
                ] as { id: SubjectChapterFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setChapterFilter(f.id);
                  }}
                  className={`min-h-[36px] rounded-xl px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    chapterFilter === f.id ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7B7265]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chapter..."
                className="min-h-[38px] w-full rounded-xl border border-[#1E1C19]/14 bg-[#FAF8F4]/70 pl-8 pr-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/16 dark:bg-[#0B0B0C]/65 dark:text-[#F3EFE7]"
              />
            </div>
          </div>
        </section>

        {/* Chapter Mastery Checklists + Direct Practice Access */}
        <div className="space-y-3">
          {activeSubjectChapters.length === 0 ? (
            <section className="glass-surface p-8 text-center text-xs text-[#6B6254] dark:text-[#9D9384]">
              No chapters match this filter.
            </section>
          ) : (
            activeSubjectChapters.map((ch) => {
              const prog = state.chapterProgress[ch.id];
              const doneCount = prog
                ? STAGE_ORDER.filter((s) => prog.stages[s]).length
                : 0;
              const weakInfo = weakMap.get(ch.id);
              const isLoadingMcq = launchingChapterKey === `${ch.id}-mcq`;
              const isLoadingPyq = launchingChapterKey === `${ch.id}-pyq`;

              return (
                <article key={ch.id} className="glass-surface p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                        {ch.unitOrBook} · {ch.weightageLabel} ·{' '}
                        {DIFFICULTY_LIMITS[ch.difficulty].label} ·{' '}
                        {ch.recommendedTeacher}
                        {ch.isHighWeightage ? ' · High Yield' : ''}
                      </p>
                      <h2 className="font-display mt-0.5 text-sm font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-base">
                        {ch.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {weakInfo && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#6B6254] dark:text-[#DCD3C4]">
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>-{weakInfo.marksLost}m</span>
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums">
                        {doneCount}/4
                      </span>
                    </div>
                  </div>

                  {/* 4-Stage Mastery Checklist */}
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {STAGE_ORDER.map((stage: WorkaroundStage) => {
                      const checked = prog?.stages[stage] ?? false;
                      return (
                        <button
                          key={stage}
                          type="button"
                          onClick={() => {
                            soundEngine.play(checked ? 'tap' : 'progress');
                            toggleChapterStage(ch.id, stage);
                          }}
                          className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all cursor-pointer ${
                            checked
                              ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                              : 'border-[#1E1C19]/12 bg-[#FAF8F4]/65 text-[#4B453B] hover:border-[#181715]/30 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/70 dark:text-[#CEC5B6]'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? 'border-current bg-current/15'
                                : 'border-[#6B6254]/40'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                          </span>
                          <span className="truncate">{STAGE_SHORT_LABELS[stage]}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Direct Chapter Action Bar */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#1E1C19]/10 pt-2.5 dark:border-[#DCD3C4]/10">
                    <button
                      type="button"
                      disabled={Boolean(launchingChapterKey)}
                      onClick={() => void handleQuickPractice(ch.id, 'mcq')}
                      className="stone-btn-primary min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isLoadingMcq ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Practice MCQs</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(launchingChapterKey)}
                      onClick={() => void handleQuickPractice(ch.id, 'pyq')}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isLoadingPyq ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Board PYQs</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onPracticeChapter(ch.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Written Lab</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onOpenChapterGuide(ch.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Guide</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onOpenChapterGuide(ch.id);
                        window.setTimeout(() => {
                          document
                            .getElementById('chapter-ai-revision-notes')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 120);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {aiNotesMap[ch.id] ? 'AI Notes (Saved)' : 'AI Notes'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        requestPdfNotesPreview(ch.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Create PDF Notes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onAskAiChapter(ch.id);
                      }}
                      className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ask AI</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // HOME-STYLE MASTERY HUB (2 Top Summary Cards + 6 Expandable Subject Progress Cards)
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
            6 Subjects · {CHAPTERS.length} CBSE Chapters
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-[#181715] dark:text-[#F5F1EA] sm:text-3xl">
            Mastery Workspace
          </h1>
        </div>

        <div className="text-left sm:text-right">
          <p className="font-mono text-xl font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
            {metrics.overallMasteryPct}% Overall
          </p>
          <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
            Tap any subject to open chapter checklists
          </p>
        </div>
      </div>

      {/* Top 4 Summary Cards (Balanced 2x2 Grid): Wrong-Question Vault + Cheat-Sheet Lab + Weak-Topic Drill + Saved Notes Hub */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            soundEngine.play('cardDeal');
            setSubScreen('vault');
          }}
          className="glass-surface liquid-glass-40 luminous-card float-3d flex min-h-[92px] items-center justify-between gap-3 p-4 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Wrong-Question Vault
              </p>
              <p className="truncate text-xs text-[#6B6254] dark:text-[#9D9384]">
                Spaced repetition retry drill
              </p>
            </div>
          </div>
          <span className="font-mono text-lg font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums shrink-0">
            {unmasteredWrongCount}
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            soundEngine.play('cardDeal');
            setSubScreen('visual');
          }}
          className="glass-surface luminous-card float-3d flex min-h-[92px] items-center justify-between gap-3 p-4 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Cheat-Sheet &amp; Visual Lab
              </p>
              <p className="truncate text-xs text-[#6B6254] dark:text-[#9D9384]">
                Cheat Sheets · Formulas · Diagrams · Maps
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-[#6B6254] dark:text-[#BFB4A0] shrink-0">
            Open
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            soundEngine.play('cardDeal');
            setSubScreen('drill');
          }}
          className="glass-surface luminous-card float-3d flex min-h-[92px] items-center justify-between gap-3 p-4 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Weak-Topic Daily Drill
              </p>
              <p className="truncate text-xs text-[#6B6254] dark:text-[#9D9384]">
                Flashcards · 5-Q micro-drill
              </p>
            </div>
          </div>
          <span className="font-mono text-lg font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums shrink-0">
            {unmasteredWrongCount + metrics.weakChapters.length}
          </span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            soundEngine.play('cardDeal');
            setSubScreen('notes');
          }}
          className="glass-surface luminous-card float-3d flex min-h-[92px] items-center justify-between gap-3 p-4 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6)] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Notes Directory
              </p>
              <p className="truncate text-xs text-[#6B6254] dark:text-[#9D9384]">
                Chapter folders · Part 1, Part 2...
              </p>
            </div>
          </div>
          <span className="font-mono text-lg font-bold text-[#181715] dark:text-[#DCD3C4] tabular-nums shrink-0">
            {totalSavedNotesCount}
          </span>
        </motion.button>
      </div>

      {/* 6 Subject Progress Cards (Home-Style Sub-Sections) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {subjectStats.map(({ subj, totalChapters, masteredChapters, weakCount, pct, completedStages, totalStages }) => (
          <motion.button
            key={subj.id}
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={() => handleOpenSubject(subj.id)}
            className={`glass-surface liquid-glass-40 luminous-card float-3d-slow flex min-h-[138px] flex-col justify-between p-4 text-left cursor-pointer`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                  Code {subj.code} · {subj.theoryMarks} Marks
                </p>
                <h2 className="font-display mt-0.5 truncate text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                  {subj.name}
                </h2>
              </div>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-[#181715] dark:bg-white/10 dark:text-[#F5F1EA] border border-white/15">
                <Layers className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                  {masteredChapters}/{totalChapters} chapters · {completedStages}/{totalStages} steps
                </span>
                <span className="font-mono font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                  {pct}%
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-white/12">
                <div
                  className="h-full rounded-full bg-[#181715] transition-all duration-300 dark:bg-gradient-to-r dark:from-white/85 dark:to-white"
                  style={{ width: `${pct}%` }}
                />
              </div>

              {weakCount > 0 && (
                <p className="text-[11px] font-medium text-[#5C5447] dark:text-[#BFB4A0]">
                  {weakCount} weak spot{weakCount > 1 ? 's' : ''} logged
                </p>
              )}
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
};
