import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Loader2,
  Play,
  RotateCw,
  Target,
} from 'lucide-react';
import { CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { ENGLISH_GRAMMAR_LESSONS, ENGLISH_PILLAR_META } from '../data/englishCurriculumData';
import { CHEAT_SHEET_ENTRIES, FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import { useStudyStore } from '../store/useStudyStore';
import { EnglishGrammarPillar, ExamSessionQuestion, SubjectId } from '../types/study';
import { loadAllVideoWeaknesses } from '../utils/aiChapterNotes';
import { sampleBankMcqs } from '../utils/questionBankLoader';
import { getFlashAuraClass } from '../utils/themePresets';
import { soundEngine } from '../utils/soundEngine';
import { MarkdownText } from './MarkdownText';

interface DrillFlashcard {
  id: string;
  subjectId: SubjectId;
  chapterId?: string;
  sourceLabel: string;
  title: string;
  prompt: string;
  answer: string;
  ruleTip: string;
}

interface DrillMemoryState {
  reviewedIdsByDate: Record<string, string[]>;
  masteredCardIds: string[];
  requeueCounts: Record<string, number>;
}

const DRILL_MEMORY_KEY = 'cbse10_drill_memory_v1';

function loadDrillMemory(): DrillMemoryState {
  try {
    const raw = localStorage.getItem(DRILL_MEMORY_KEY);
    if (!raw) {
      return { reviewedIdsByDate: {}, masteredCardIds: [], requeueCounts: {} };
    }
    const parsed = JSON.parse(raw) as Partial<DrillMemoryState>;
    return {
      reviewedIdsByDate:
        parsed.reviewedIdsByDate && typeof parsed.reviewedIdsByDate === 'object'
          ? parsed.reviewedIdsByDate
          : {},
      masteredCardIds: Array.isArray(parsed.masteredCardIds)
        ? parsed.masteredCardIds
        : [],
      requeueCounts:
        parsed.requeueCounts && typeof parsed.requeueCounts === 'object'
          ? parsed.requeueCounts
          : {},
    };
  } catch {
    return { reviewedIdsByDate: {}, masteredCardIds: [], requeueCounts: {} };
  }
}

function saveDrillMemory(next: DrillMemoryState) {
  try {
    localStorage.setItem(DRILL_MEMORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export const WeakTopicDrillPanel: React.FC = () => {
  const {
    state,
    metrics,
    wrongQuestions,
    englishProfile,
    startExamSession,
    auraPreset,
    activeAuraSubject,
  } = useStudyStore();
  const auraClass = getFlashAuraClass(auraPreset, activeAuraSubject);

  const [memory, setMemory] = useState<DrillMemoryState>(() => loadDrillMemory());
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>('all');
  const [launchingQuiz, setLaunchingQuiz] = useState(false);

  const cards = useMemo<DrillFlashcard[]>(() => {
    const items: DrillFlashcard[] = [];
    const seen = new Set<string>();

    // 1. Unmastered Wrong Questions
    for (const wq of wrongQuestions.filter((w) => !w.mastered).slice(0, 12)) {
      const id = `wq-${wq.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        id,
        subjectId: wq.subjectId,
        chapterId: wq.chapterId,
        sourceLabel: `Missed PYQ/MCQ · ${wq.wrongCount}x`,
        title: wq.chapterName,
        prompt: wq.questionText,
        answer: wq.correctAnswer,
        ruleTip: wq.explanation || 'Review NCERT concept and rewrite cleanly.',
      });
    }

    // 2. Video Checkpoint Weaknesses
    for (const vw of loadAllVideoWeaknesses().slice(0, 10)) {
      const ch = CHAPTER_MAP[vw.chapterId];
      const id = `vw-${vw.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        id,
        subjectId: ch?.subjectId ?? 'science',
        chapterId: vw.chapterId,
        sourceLabel: `Video Checkpoint · ${vw.topicTitle}`,
        title: ch?.name ?? vw.topicTitle,
        prompt: vw.questionText,
        answer: vw.correctAnswer,
        ruleTip: vw.explanation,
      });
    }

    // 3. Weak English Grammar Pillars
    const pillars = Object.keys(ENGLISH_PILLAR_META) as EnglishGrammarPillar[];
    const weakPillars = pillars
      .filter((p) => {
        const sc = englishProfile.pillarScores[p];
        return sc && sc.total > 0 && sc.correct / sc.total < 0.75;
      })
      .sort((a, b) => {
        const sa = englishProfile.pillarScores[a];
        const sb = englishProfile.pillarScores[b];
        return sa.correct / Math.max(1, sa.total) - sb.correct / Math.max(1, sb.total);
      });

    for (const p of weakPillars) {
      const lesson = ENGLISH_GRAMMAR_LESSONS.find((l) => l.pillar === p);
      if (!lesson) continue;
      const ex = lesson.examples[0];
      const id = `eng-${lesson.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        id,
        subjectId: 'english',
        chapterId: 'eng-grammar-integrated',
        sourceLabel: `Weak English Pillar · ${ENGLISH_PILLAR_META[p].shortLabel}`,
        title: lesson.title,
        prompt: ex
          ? `Fix this sentence: "${ex.wrong}"`
          : `Recall key formula for ${lesson.title}`,
        answer: ex ? ex.clean : lesson.quickFormula,
        ruleTip: ex ? `${ex.why} · ${lesson.quickFormula}` : lesson.rules[0] ?? '',
      });
    }

    // 4. Weak Chapters from Tests -> Formula Cards & Workarounds
    for (const wc of metrics.weakChapters.slice(0, 8)) {
      const fm = FORMULA_FLASHCARDS.find((f) => f.chapterId === wc.chapterId);
      const ch = CHAPTER_MAP[wc.chapterId];
      const id = `wc-${wc.chapterId}`;
      if (seen.has(id) || !ch) continue;
      seen.add(id);
      items.push({
        id,
        subjectId: wc.subjectId,
        chapterId: wc.chapterId,
        sourceLabel: `Weak Chapter (-${wc.totalMarksLost}m lost)`,
        title: ch.name,
        prompt: fm
          ? `Recall the board formula & trap for ${fm.title}`
          : `What is the high-yield focus for ${ch.name}?`,
        answer: fm ? fm.formulaLatex : ch.workaround.conceptTip,
        ruleTip: fm
          ? `Trap: ${fm.boardTrap}`
          : `NCERT Focus: ${ch.workaround.ncertFocus}`,
      });
    }

    // 5. High-Yield Cheat-Sheet Fallbacks if deck has < 6 cards
    if (items.length < 6) {
      for (const cs of CHEAT_SHEET_ENTRIES) {
        const id = `cs-${cs.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          subjectId: cs.subjectId,
          sourceLabel: `High-Yield Board Recall · ${cs.category}`,
          title: cs.title,
          prompt: `State the core formula/rule & common CBSE board trap for ${cs.title}.`,
          answer: cs.quickFormulaOrRule,
          ruleTip: `${cs.keyPoints[0]} · Trap: ${cs.boardTrap}`,
        });
        if (items.length >= 10) break;
      }
    }

    // Sort: unmastered & requeued cards first
    return items.sort((a, b) => {
      const aMastered = memory.masteredCardIds.includes(a.id) ? 1 : 0;
      const bMastered = memory.masteredCardIds.includes(b.id) ? 1 : 0;
      if (aMastered !== bMastered) return aMastered - bMastered;
      return (memory.requeueCounts[b.id] ?? 0) - (memory.requeueCounts[a.id] ?? 0);
    });
  }, [wrongQuestions, englishProfile.pillarScores, metrics.weakChapters, memory]);

  const filteredCards = useMemo(
    () =>
      cards.filter((c) => subjectFilter === 'all' || c.subjectId === subjectFilter),
    [cards, subjectFilter]
  );

  const safeIdx = Math.min(cardIdx, Math.max(0, filteredCards.length - 1));
  const activeCard = filteredCards[safeIdx] ?? cards[0];
  const reviewedTodayCount = (memory.reviewedIdsByDate[state.activeDate] ?? []).length;

  const markCardResponse = (outcome: 'got_it' | 'again') => {
    if (!activeCard) return;
    soundEngine.play(outcome === 'got_it' ? 'progress' : 'tap');

    const todayReviewed = new Set(memory.reviewedIdsByDate[state.activeDate] ?? []);
    todayReviewed.add(activeCard.id);

    const masteredSet = new Set(memory.masteredCardIds);
    const nextRequeue = { ...memory.requeueCounts };

    if (outcome === 'got_it') {
      masteredSet.add(activeCard.id);
    } else {
      masteredSet.delete(activeCard.id);
      nextRequeue[activeCard.id] = (nextRequeue[activeCard.id] ?? 0) + 1;
    }

    const updated: DrillMemoryState = {
      reviewedIdsByDate: {
        ...memory.reviewedIdsByDate,
        [state.activeDate]: Array.from(todayReviewed),
      },
      masteredCardIds: Array.from(masteredSet),
      requeueCounts: nextRequeue,
    };
    setMemory(updated);
    saveDrillMemory(updated);
    setFlipped(false);
    setCardIdx((idx) => (idx + 1) % Math.max(1, filteredCards.length));
  };

  const handleLaunch5QuestionMicroDrill = async () => {
    if (launchingQuiz) return;
    soundEngine.play('tap');
    setLaunchingQuiz(true);

    try {
      const sessionItems: ExamSessionQuestion[] = [];
      const seenQ = new Set<string>();

      for (const wq of wrongQuestions.filter((w) => !w.mastered)) {
        if (sessionItems.length >= 5) break;
        if (subjectFilter !== 'all' && wq.subjectId !== subjectFilter) continue;
        if (seenQ.has(wq.questionText)) continue;
        seenQ.add(wq.questionText);
        sessionItems.push({
          id: wq.id,
          type: wq.type,
          marks: wq.marks,
          subjectId: wq.subjectId,
          chapterId: wq.chapterId,
          chapterName: wq.chapterName,
          questionText: wq.questionText,
          options: wq.options,
          correctIndex: wq.correctIndex,
          hint: wq.hint,
          keyPoints: wq.keyPoints,
          modelAnswer: wq.correctAnswer,
          explanation: wq.explanation,
        });
      }

      if (sessionItems.length < 5) {
        const targetSubject =
          subjectFilter !== 'all'
            ? subjectFilter
            : metrics.weakChapters[0]?.subjectId ?? activeCard?.subjectId ?? 'maths';
        const targetChapterId =
          metrics.weakChapters.find(
            (w) => subjectFilter === 'all' || w.subjectId === subjectFilter
          )?.chapterId ?? 'all';

        const sampled = await sampleBankMcqs({
          subjectId: targetSubject,
          chapterId: targetChapterId,
          count: 5 - sessionItems.length,
          difficulty: 'hots',
        });

        for (const m of sampled) {
          if (seenQ.has(m.questionText)) continue;
          seenQ.add(m.questionText);
          sessionItems.push({
            id: m.id,
            type: 'mcq',
            marks: 1,
            subjectId: m.subjectId,
            chapterId: m.chapterId,
            chapterName: CHAPTER_MAP[m.chapterId]?.name ?? SUBJECT_MAP[m.subjectId].name,
            yearTag: m.yearTag,
            difficultyRank: m.difficultyRank,
            sourceRef: m.sourceRef,
            questionText: m.questionText,
            options: m.options,
            correctIndex: m.correctIndex,
            modelAnswer: `${['A', 'B', 'C', 'D'][m.correctIndex]}. ${m.options[m.correctIndex]}`,
            explanation: m.explanation,
            diagram: m.diagram,
          });
        }
      }

      if (sessionItems.length > 0) {
        startExamSession({
          id: `weak-drill-${Date.now()}`,
          title: 'Smart Weak-Topic 5-Q Micro-Drill',
          subtitle: `${sessionItems.length} targeted active-recall questions`,
          source: wrongQuestions.some((w) => !w.mastered) ? 'mistake_retry' : 'mcq',
          subjectId: sessionItems[0].subjectId,
          difficultyTier: 'Targeted Daily Drill',
          items: sessionItems,
        });
      }
    } finally {
      setLaunchingQuiz(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Daily Micro-Drill Launcher */}
      <section className="glass-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Active Recall Queue</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Flame className="h-3 w-3" aria-hidden="true" />
                {reviewedTodayCount} cards today
              </span>
            </div>
            <h2 className="font-display mt-0.5 text-lg font-bold text-[#181715] dark:text-[#F5F1EA]">
              Smart Weak-Topic Daily Drill &amp; Flashcards
            </h2>
          </div>

          <button
            type="button"
            disabled={launchingQuiz}
            onClick={() => void handleLaunch5QuestionMicroDrill()}
            className="stone-btn-primary min-h-[44px] px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {launchingQuiz ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Launch 5-Q Micro-Drill</span>
          </button>
        </div>

        {/* Subject Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'maths', 'science', 'sst', 'english', 'kannada'] as const).map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setSubjectFilter(sid);
                setCardIdx(0);
                setFlipped(false);
              }}
              className={`min-h-[36px] rounded-xl px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                subjectFilter === sid ? 'stone-btn-primary' : 'stone-btn-ghost'
              }`}
            >
              {sid === 'all' ? `All (${cards.length})` : SUBJECT_MAP[sid].name}
            </button>
          ))}
        </div>
      </section>

      {/* Interactive Active-Recall Flashcard */}
      {activeCard && (
        <section className="glass-surface p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[#6B6254] dark:text-[#9D9384]">
            <span>{activeCard.sourceLabel}</span>
            <span className="font-mono font-semibold tabular-nums">
              {safeIdx + 1} / {Math.max(1, filteredCards.length)}
            </span>
          </div>

          <div className="flashcard-scene">
            <div
              onClick={() => {
                soundEngine.play('flip');
                setFlipped((f) => !f);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  soundEngine.play('flip');
                  setFlipped((f) => !f);
                }
              }}
              aria-label="Flip weak-topic flashcard"
              className={`flashcard-inner grid min-h-[235px] w-full cursor-pointer ${
                flipped ? 'is-flipped' : ''
              }`}
            >
              {/* Front Face */}
              <div
                className={`${auraClass} flashcard-glass flashcard-face surface-3d-elevated subject-aura-${activeCard.subjectId} col-start-1 row-start-1 flex flex-col justify-between gap-4 p-5`}
              >
                <span aria-hidden="true" className="flashcard-aura-wash" />
                <span aria-hidden="true" className="flashcard-aura-sheen" />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${SUBJECT_MAP[activeCard.subjectId].accentColor}`}>
                    {SUBJECT_MAP[activeCard.subjectId].name} · {activeCard.title}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tap to Reveal</span>
                  </span>
                </div>

                <div className="py-4 text-center space-y-2">
                  <p className="font-display text-base sm:text-lg font-bold text-[#181715] dark:text-[#F5F1EA] text-balance">
                    {activeCard.prompt}
                  </p>
                  <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                    Say the full answer aloud or write the step before flipping.
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  <span>
                    {memory.masteredCardIds.includes(activeCard.id)
                      ? 'Marked mastered earlier'
                      : 'Active weak spot'}
                  </span>
                  <span>Click card to flip</span>
                </div>
              </div>

              {/* Back Face */}
              <div
                className={`${auraClass} flashcard-glass flashcard-face flashcard-face-back surface-3d-elevated subject-aura-${activeCard.subjectId} col-start-1 row-start-1 flex flex-col justify-between gap-4 p-5`}
              >
                <span aria-hidden="true" className="flashcard-aura-wash" />
                <span aria-hidden="true" className="flashcard-aura-sheen" />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${SUBJECT_MAP[activeCard.subjectId].accentColor}`}>
                    {SUBJECT_MAP[activeCard.subjectId].name} · {activeCard.title}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rule &amp; Answer</span>
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/75 p-3.5 text-sm font-semibold text-[#181715] dark:border-[#DCD3C4]/15 dark:bg-[#0B0B0C]/65 dark:text-[#F5F1EA]">
                    <MarkdownText text={activeCard.answer} />
                  </div>
                  <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                    <strong className="text-[#181715] dark:text-[#F3EFE7]">Board Rule: </strong>
                    {activeCard.ruleTip}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  <span>Rate confidence below</span>
                  <span>Click card to flip back</span>
                </div>
              </div>
            </div>
          </div>

          {/* Confidence Grading & Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => markCardResponse('again')}
                className="stone-btn-ghost min-h-[44px] px-3.5 text-xs cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Need Another Rep</span>
              </button>
              <button
                type="button"
                onClick={() => markCardResponse('got_it')}
                className="stone-btn-primary min-h-[44px] px-4 text-xs cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Got It</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setFlipped(false);
                  setCardIdx(
                    (idx) =>
                      (idx - 1 + Math.max(1, filteredCards.length)) %
                      Math.max(1, filteredCards.length)
                  );
                }}
                aria-label="Previous drill flashcard"
                className="stone-btn-ghost min-h-[42px] min-w-[42px] px-2.5 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setFlipped(false);
                  setCardIdx((idx) => (idx + 1) % Math.max(1, filteredCards.length));
                }}
                aria-label="Next drill flashcard"
                className="stone-btn-ghost min-h-[42px] min-w-[42px] px-2.5 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
