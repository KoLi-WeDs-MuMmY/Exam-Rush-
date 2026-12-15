import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Flame,
  Loader2,
  RotateCcw,
  Sparkles,
  Sunrise,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  FlashcardConfidence,
  MorningFlashcardItem,
  SubjectId,
} from '../types/study';
import {
  buildLocalFallbackMorningDeck,
  fetchOrBuildMorningDeck,
  loadFlashcardSrsMap,
  loadMorningSession,
  recordFlashcardSrsRating,
  saveMorningSession,
} from '../utils/morningFlashcards';
import { formatReadableDate } from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import { getFlashAuraClass } from '../utils/themePresets';

interface MorningFlashcardsGateModalProps {
  isOpen: boolean;
  replayMode?: boolean;
  onCompleted: () => void;
  onCloseReplay?: () => void;
}

interface SubjectCardPalette {
  backdropGradient: string;
  orbPrimary: string;
  orbSecondary: string;
  frontGradient: string;
  backGradient: string;
  stackBg: string;
  badgeBg: string;
  borderTint: string;
}

const SUBJECT_PALETTES: Record<SubjectId, SubjectCardPalette> = {
  maths: {
    backdropGradient:
      'from-[#0A1128] via-[#12224C] to-[#0B1530]',
    orbPrimary: 'bg-sky-400/18',
    orbSecondary: 'bg-indigo-400/18',
    frontGradient: 'from-[#2F5AD6] via-[#2447B8] to-[#172C74]',
    backGradient: 'from-[#1B347E] via-[#2447B8] to-[#101F55]',
    stackBg: 'bg-[#1B347E]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-sky-200/28',
  },
  science: {
    backdropGradient:
      'from-[#04191C] via-[#082B30] to-[#051B1E]',
    orbPrimary: 'bg-teal-400/18',
    orbSecondary: 'bg-cyan-400/16',
    frontGradient: 'from-[#12897D] via-[#0F6F66] to-[#0A4A45]',
    backGradient: 'from-[#0A4A45] via-[#0F6F66] to-[#06302D]',
    stackBg: 'bg-[#0A4A45]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-teal-200/28',
  },
  sst: {
    backdropGradient:
      'from-[#20120A] via-[#2F1C0D] to-[#190E07]',
    orbPrimary: 'bg-amber-400/18',
    orbSecondary: 'bg-orange-400/16',
    frontGradient: 'from-[#B87814] via-[#94570D] to-[#6B3C07]',
    backGradient: 'from-[#6B3C07] via-[#94570D] to-[#472505]',
    stackBg: 'bg-[#6B3C07]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-amber-200/28',
  },
  english: {
    backdropGradient:
      'from-[#190D2E] via-[#261343] to-[#130A24]',
    orbPrimary: 'bg-fuchsia-400/16',
    orbSecondary: 'bg-violet-400/18',
    frontGradient: 'from-[#6D3BC9] via-[#572BA5] to-[#3A1A70]',
    backGradient: 'from-[#3A1A70] via-[#572BA5] to-[#25104A]',
    stackBg: 'bg-[#3A1A70]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-violet-200/28',
  },
  kannada: {
    backdropGradient:
      'from-[#08190F] via-[#0C2618] to-[#06130B]',
    orbPrimary: 'bg-emerald-400/16',
    orbSecondary: 'bg-lime-300/14',
    frontGradient: 'from-[#128261] via-[#0C6449] to-[#073F2E]',
    backGradient: 'from-[#073F2E] via-[#0C6449] to-[#04281D]',
    stackBg: 'bg-[#073F2E]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-emerald-200/28',
  },
  computer: {
    backdropGradient:
      'from-[#071620] via-[#0B2230] to-[#05121A]',
    orbPrimary: 'bg-cyan-400/16',
    orbSecondary: 'bg-emerald-400/14',
    frontGradient: 'from-[#137AA6] via-[#0F5F84] to-[#0A425D]',
    backGradient: 'from-[#0A425D] via-[#0F5F84] to-[#062A3B]',
    stackBg: 'bg-[#0A425D]',
    badgeBg: 'bg-white/14 text-white border-white/22',
    borderTint: 'border-cyan-200/28',
  },
};

export const MorningFlashcardsGateModal: React.FC<MorningFlashcardsGateModalProps> = ({
  isOpen,
  replayMode = false,
  onCompleted,
  onCloseReplay,
}) => {
  const {
    state,
    realTodayDate,
    wrongQuestions,
    auraPreset,
    activeAuraSubject,
  } = useStudyStore();
  const auraClass = getFlashAuraClass(auraPreset, activeAuraSubject);

  const [loading, setLoading] = useState(true);
  const [deckTitle, setDeckTitle] = useState('Previous Days AI Active Recall');
  const [allCards, setAllCards] = useState<MorningFlashcardItem[]>([]);
  const [queue, setQueue] = useState<MorningFlashcardItem[]>([]);
  const [reviewedIds, setReviewedIds] = useState<string[]>([]);
  const [againCount, setAgainCount] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const srsMap = useMemo(() => loadFlashcardSrsMap(), [reviewedIds.length, isOpen]);

  // Load or build today's Morning Recall Deck on open
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setUnlocking(false);
    setIsFlipped(false);

    const existing = loadMorningSession();
    if (
      !replayMode &&
      existing &&
      existing.date === realTodayDate &&
      !existing.completed &&
      existing.cards.length > 0
    ) {
      const doneSet = new Set(existing.reviewedCardIds || []);
      const remaining = existing.cards.filter((c) => !doneSet.has(c.id));
      const initialQueue = remaining.length > 0 ? remaining : existing.cards;
      setDeckTitle(existing.deckTitle || 'Previous Days AI Active Recall');
      setAllCards(existing.cards);
      setQueue(initialQueue);
      setReviewedIds(existing.reviewedCardIds || []);
      setAgainCount(existing.againCount || 0);
      setLoading(false);
      return;
    }

    if (
      replayMode &&
      existing &&
      existing.date === realTodayDate &&
      existing.cards.length > 0
    ) {
      setDeckTitle(existing.deckTitle || 'Previous Days AI Active Recall');
      setAllCards(existing.cards);
      setQueue(existing.cards);
      setReviewedIds([]);
      setAgainCount(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    fetchOrBuildMorningDeck({
      state,
      wrongQuestions,
      realTodayDate,
    })
      .then(({ cards, deckTitle: nextTitle }) => {
        if (cancelled) return;
        const safeCards =
          cards.length > 0
            ? cards
            : buildLocalFallbackMorningDeck({ state, wrongQuestions, realTodayDate });
        setDeckTitle(nextTitle);
        setAllCards(safeCards);
        setQueue(safeCards);
        setReviewedIds([]);
        setAgainCount(0);
        if (!replayMode) {
          saveMorningSession({
            date: realTodayDate,
            completed: false,
            deckTitle: nextTitle,
            cards: safeCards,
            reviewedCardIds: [],
            againCount: 0,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, replayMode, realTodayDate]);

  if (!isOpen) return null;

  const activeCard = queue[0] ?? null;
  const nextCard1 = queue[1] ?? null;
  const nextCard2 = queue[2] ?? null;

  const palette = activeCard
    ? SUBJECT_PALETTES[activeCard.subjectId] ?? SUBJECT_PALETTES.science
    : SUBJECT_PALETTES.science;
  const subjName = activeCard
    ? SUBJECT_MAP[activeCard.subjectId]?.name ?? 'CBSE Class 10'
    : 'CBSE Class 10';

  const totalUnique = Math.max(1, allCards.length);
  const clearedCount = Math.min(totalUnique, reviewedIds.length);
  const progressPct = Math.round((clearedCount / totalUnique) * 100);

  const handleFlip = () => {
    soundEngine.play('flip');
    setIsFlipped((prev) => !prev);
  };

  const handleRate = (confidence: FlashcardConfidence) => {
    if (!activeCard || unlocking) return;
    recordFlashcardSrsRating(activeCard.id, confidence, realTodayDate);

    if (confidence === 'again') {
      soundEngine.play('error');
      const nextAgain = againCount + 1;
      setAgainCount(nextAgain);
      const rest = queue.slice(1);
      const insertAt = Math.min(2, rest.length);
      const nextQueue = [
        ...rest.slice(0, insertAt),
        activeCard,
        ...rest.slice(insertAt),
      ];
      setIsFlipped(false);
      window.setTimeout(() => {
        setQueue(nextQueue);
      }, 210);

      if (!replayMode) {
        saveMorningSession({
          date: realTodayDate,
          completed: false,
          deckTitle,
          cards: allCards,
          reviewedCardIds: reviewedIds,
          againCount: nextAgain,
        });
      }
      return;
    }

    soundEngine.play('cardDeal');
    const nextReviewed = Array.from(new Set([...reviewedIds, activeCard.id]));
    const nextQueue = queue.slice(1);
    setReviewedIds(nextReviewed);
    setIsFlipped(false);

    if (nextQueue.length === 0) {
      setUnlocking(true);
      soundEngine.play('milestone');
      if (!replayMode) {
        saveMorningSession({
          date: realTodayDate,
          completed: true,
          completedAt: new Date().toISOString(),
          deckTitle,
          cards: allCards,
          reviewedCardIds: nextReviewed,
          againCount,
        });
      }
      window.setTimeout(() => {
        onCompleted();
      }, 950);
      return;
    }

    window.setTimeout(() => {
      setQueue(nextQueue);
    }, 210);

    if (!replayMode) {
      saveMorningSession({
        date: realTodayDate,
        completed: false,
        deckTitle,
        cards: allCards,
        reviewedCardIds: nextReviewed,
        againCount,
      });
    }
  };

  const activeSrs = activeCard ? srsMap[activeCard.id] : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="morning-flashcards-title"
      className={`fixed inset-0 z-[95] flex flex-col justify-between overflow-y-auto bg-gradient-to-br ${palette.backdropGradient} px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-white backdrop-blur-2xl transition-colors duration-700 sm:px-6 sm:py-7`}
    >
      {/* Dynamic Luminous Ambient Glow Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className={`absolute -left-24 -top-24 h-80 w-80 rounded-full blur-[110px] transition-colors duration-700 ${palette.orbPrimary}`}
        />
        <div
          className={`absolute -bottom-24 -right-24 h-96 w-96 rounded-full blur-[120px] transition-colors duration-700 ${palette.orbSecondary}`}
        />
      </div>

      {/* Top Header Strip */}
      <header className="relative z-10 mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-lg">
            <Sunrise className="h-5 w-5 text-amber-200" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/80">
              {formatReadableDate(realTodayDate)} ·{' '}
              {replayMode ? 'Replay Mode' : 'Morning Lock'}
            </p>
            <h1
              id="morning-flashcards-title"
              className="font-display text-base font-bold leading-tight text-white sm:text-lg"
            >
              {deckTitle}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="font-mono text-sm font-bold text-white tabular-nums">
              {clearedCount}/{totalUnique} cleared
            </p>
            <p className="text-[11px] text-white/75">
              {replayMode
                ? 'Active recall practice'
                : 'Finish all cards to enter workspace'}
            </p>
          </div>
          {replayMode && onCloseReplay && (
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                onCloseReplay();
              }}
              aria-label="Close flashcard replay"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Progress Bar */}
      <div className="relative z-10 mx-auto mt-3 w-full max-w-2xl">
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
          <motion.div
            className="h-full rounded-full bg-white shadow-[0_0_16px_rgba(255,255,255,0.6)]"
            animate={{ width: `${unlocking ? 100 : progressPct}%` }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>

      {/* Center 3D Stacked Deck & Flipping Flashcard */}
      <main className="relative z-10 mx-auto my-auto flex w-full max-w-2xl flex-col items-center justify-center py-6">
        {loading ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/20 bg-white/10 px-8 py-12 text-center shadow-2xl backdrop-blur-xl">
            <Loader2 className="h-8 w-8 animate-spin text-white" aria-hidden="true" />
            <p className="font-display text-base font-bold text-white">
              Building Today’s Morning Recall Deck...
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-white/80">
              Scanning your previous days’ chapters, saved video notes, and logged mistakes.
            </p>
          </div>
        ) : unlocking ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border border-emerald-200/40 bg-emerald-500/25 px-8 py-10 text-center shadow-2xl backdrop-blur-xl"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-emerald-700 shadow-lg">
              <Check className="h-8 w-8" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-bold text-white">
              Morning Revision Complete
            </h2>
            <p className="text-xs leading-relaxed text-white/90">
              {totalUnique} recall cards locked in. Entering your Command Center now...
            </p>
          </motion.div>
        ) : activeCard ? (
          <div className="w-full max-w-xl space-y-5">
            {/* Real 3D Depth Stack Wrapper */}
            <div className="relative mx-auto w-full pt-1 pb-6">
              {/* Depth Card 2 (Furthest back) */}
              {nextCard2 && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-4 bottom-0 top-6 rounded-3xl border border-white/20 ${
                    (SUBJECT_PALETTES[nextCard2.subjectId] ?? palette).stackBg
                  } opacity-45 shadow-2xl transition-all duration-700`}
                  style={{
                    transform: 'translateY(16px) scale(0.90)',
                  }}
                />
              )}

              {/* Depth Card 1 (Directly behind active card) */}
              {nextCard1 && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-2 bottom-2 top-3 rounded-3xl border border-white/25 ${
                    (SUBJECT_PALETTES[nextCard1.subjectId] ?? palette).stackBg
                  } opacity-75 shadow-2xl transition-all duration-700`}
                  style={{
                    transform: 'translateY(8px) scale(0.95)',
                  }}
                />
              )}

              {/* Active 3D Flipping Card */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeCard.id}-${queue.length}`}
                  initial={{ opacity: 0, y: 24, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -18, scale: 0.95 }}
                  transition={{
                    duration: 0.45,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="flashcard-scene relative w-full"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={handleFlip}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleFlip();
                      }
                    }}
                    aria-label={
                      isFlipped
                        ? 'Flashcard answer shown. Tap to view question.'
                        : 'Tap card to reveal answer'
                    }
                    className={`flashcard-inner grid min-h-[310px] w-full cursor-pointer sm:min-h-[340px] ${
                      isFlipped ? 'is-flipped' : ''
                    }`}
                  >
                    {/* FRONT FACE (Question / Active Recall Prompt) */}
                    <div
                      className={`${auraClass} flashcard-face col-start-1 row-start-1 flex flex-col justify-between rounded-3xl border border-[var(--flash-rim,rgba(255,255,255,0.3))] bg-gradient-to-br ${palette.frontGradient} p-6 text-white shadow-[0_30px_74px_-18px_rgba(0,0,0,0.68),inset_0_1px_1px_rgba(255,255,255,0.4)] sm:p-8`}
                    >
                      <span aria-hidden="true" className="flashcard-aura-wash" />
                      <span aria-hidden="true" className="flashcard-aura-sheen" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${palette.badgeBg}`}
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {subjName} · {activeCard.sourceLabel}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-medium text-white/80 tabular-nums flashcard-aura-accent">
                          {queue.length} left
                          {activeSrs ? ` · Int ${activeSrs.intervalDays}d` : ''}
                        </span>
                      </div>

                      <div className="my-auto py-4">
                        <p className="flashcard-aura-accent font-mono text-[11px] font-semibold uppercase tracking-wider">
                          {activeCard.chapterName}
                        </p>
                        <h2 className="font-display mt-2 text-lg font-bold leading-snug text-white sm:text-2xl text-balance">
                          {activeCard.frontPrompt}
                        </h2>
                      </div>

                      <div className="flex items-center justify-between border-t border-white/20 pt-3 text-xs text-white/85">
                        <span>Recall the answer mentally first</span>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tap card to flip</span>
                        </span>
                      </div>
                    </div>

                    {/* BACK FACE (Board Model Answer + Examiner Trap) */}
                    <div
                      className={`${auraClass} flashcard-face flashcard-face-back col-start-1 row-start-1 flex flex-col justify-between rounded-3xl border border-[var(--flash-rim,rgba(255,255,255,0.3))] bg-gradient-to-br ${palette.backGradient} p-6 text-white shadow-[0_30px_74px_-18px_rgba(0,0,0,0.68),inset_0_1px_1px_rgba(255,255,255,0.4)] sm:p-8`}
                    >
                      <span aria-hidden="true" className="flashcard-aura-wash" />
                      <span aria-hidden="true" className="flashcard-aura-sheen" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${palette.badgeBg}`}
                        >
                          <Flame className="h-3 w-3" aria-hidden="true" />
                          <span>Model Answer · {activeCard.chapterName}</span>
                        </span>
                        <span className="font-mono text-[11px] text-white/75">
                          Tap to view prompt
                        </span>
                      </div>

                      <div className="my-auto space-y-3 py-3 overflow-y-auto max-h-[200px]">
                        <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-white sm:text-base">
                          {activeCard.backAnswer}
                        </p>
                        {activeCard.examTip && (
                          <div className="rounded-2xl border border-white/25 bg-black/20 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
                            <strong className="font-semibold text-white">
                              Examiner Tip:{' '}
                            </strong>
                            {activeCard.examTip}
                          </div>
                        )}
                      </div>

                      <div className="border-t border-white/20 pt-3 text-center text-[11px] font-medium text-white/80">
                        Rate your recall confidence below to advance
                      </div>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Spaced Repetition Confidence Action Bar */}
            <div className="min-h-[64px]">
              {!isFlipped ? (
                <button
                  type="button"
                  onClick={handleFlip}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-white/30 bg-white/18 px-5 py-3 text-sm font-bold text-white shadow-xl backdrop-blur-md transition-all duration-300 hover:bg-white/25 active:scale-[0.99] cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Flip Card &amp; Check Answer</span>
                </button>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="grid grid-cols-3 gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => handleRate('again')}
                    className="flex min-h-[52px] flex-col items-center justify-center rounded-2xl border border-rose-200/45 bg-rose-600/85 px-3 py-2 text-white shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                  >
                    <span className="text-xs font-bold sm:text-sm">Again</span>
                    <span className="text-[10px] text-rose-100">Retry in deck</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRate('good')}
                    className="flex min-h-[52px] flex-col items-center justify-center rounded-2xl border border-amber-200/45 bg-amber-500/85 px-3 py-2 text-slate-950 shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                  >
                    <span className="text-xs font-bold sm:text-sm">Good</span>
                    <span className="text-[10px] text-slate-900/85">Next in 2d</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRate('easy')}
                    className="flex min-h-[52px] flex-col items-center justify-center rounded-2xl border border-emerald-200/50 bg-emerald-400/90 px-3 py-2 text-slate-950 shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1 text-xs font-bold sm:text-sm">
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Easy</span>
                    </span>
                    <span className="text-[10px] text-slate-900/85">Lock 3d+</span>
                  </button>
                </motion.div>
              )}
            </div>
          </div>
        ) : null}
      </main>

      {/* Subtle Footer Note */}
      <footer className="relative z-10 mx-auto w-full max-w-2xl text-center text-[11px] text-white/70">
        {replayMode
          ? 'Spaced repetition intervals update with every rating.'
          : 'First-open daily lock · Clear every card cleanly to unlock your study workspace.'}
      </footer>
    </div>
  );
};
