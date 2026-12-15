import { CHAPTER_MAP, CHAPTERS, SUBJECT_MAP } from '../data/curriculum';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import {
  AppState,
  FlashcardConfidence,
  FlashcardSrsMemory,
  MorningFlashcardItem,
  MorningRevisionSessionState,
  WrongQuestionEntry,
} from '../types/study';
import {
  loadAllAiChapterNotesMap,
  loadAllVideoWeaknesses,
} from './aiChapterNotes';
import { addDays } from './scheduleGenerator';

const MORNING_SESSION_KEY = 'cbse10_morning_revision_v1';
const FLASHCARD_SRS_KEY = 'cbse10_flashcard_srs_v1';
export const MORNING_REVISION_UPDATED_EVENT = 'cbse10-morning-revision-updated';

function emitMorningUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MORNING_REVISION_UPDATED_EVENT));
  }
}

export function loadMorningSession(): MorningRevisionSessionState | null {
  try {
    const raw = localStorage.getItem(MORNING_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MorningRevisionSessionState;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveMorningSession(session: MorningRevisionSessionState): void {
  try {
    localStorage.setItem(MORNING_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore quota limits
  }
  emitMorningUpdated();
}

export function isMorningRevisionDoneForDate(todayDate: string): boolean {
  const session = loadMorningSession();
  return Boolean(session && session.date === todayDate && session.completed);
}

export function loadFlashcardSrsMap(): Record<string, FlashcardSrsMemory> {
  try {
    const raw = localStorage.getItem(FLASHCARD_SRS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, FlashcardSrsMemory>) : {};
  } catch {
    return {};
  }
}

export function recordFlashcardSrsRating(
  cardId: string,
  confidence: FlashcardConfidence,
  todayDate: string
): FlashcardSrsMemory {
  const map = loadFlashcardSrsMap();
  const prev = map[cardId] ?? {
    ease: 2.5,
    intervalDays: 1,
    nextReviewDate: todayDate,
    lapses: 0,
    lastRatedAt: todayDate,
  };

  let nextEase = prev.ease;
  let nextInterval = prev.intervalDays;
  let nextLapses = prev.lapses;

  if (confidence === 'again') {
    nextEase = Math.max(1.3, prev.ease - 0.2);
    nextInterval = 1;
    nextLapses += 1;
  } else if (confidence === 'good') {
    nextInterval = prev.intervalDays <= 1 ? 2 : Math.min(14, Math.round(prev.intervalDays * nextEase));
  } else {
    nextEase = Math.min(3.0, prev.ease + 0.15);
    nextInterval = Math.min(21, Math.max(3, Math.round(prev.intervalDays * nextEase * 1.3)));
  }

  const nextEntry: FlashcardSrsMemory = {
    ease: Number(nextEase.toFixed(2)),
    intervalDays: nextInterval,
    nextReviewDate: addDays(todayDate, nextInterval),
    lapses: nextLapses,
    lastRatedAt: todayDate,
  };

  map[cardId] = nextEntry;
  try {
    localStorage.setItem(FLASHCARD_SRS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage limits
  }
  return nextEntry;
}

/**
 * Collects previous days' studied/scheduled chapters, video notes, video weaknesses, and wrong questions.
 */
export function buildPreviousDaysContext(params: {
  state: AppState;
  wrongQuestions: WrongQuestionEntry[];
  realTodayDate: string;
}) {
  const { state, wrongQuestions, realTodayDate } = params;
  const pastBlocks = state.schedule
    .filter((b) => b.date < realTodayDate && b.kind !== 'mock')
    .sort((a, b) => b.date.localeCompare(a.date));

  const seenChapIds = new Set<string>();
  const priorChapters: Array<{
    chapterId?: string;
    chapterName: string;
    subjectId: MorningFlashcardItem['subjectId'];
    date: string;
    completed: boolean;
    targetOutput: string;
  }> = [];

  for (const blk of pastBlocks) {
    const key = blk.chapterId ?? blk.chapterName;
    if (seenChapIds.has(key)) continue;
    seenChapIds.add(key);
    priorChapters.push({
      chapterId: blk.chapterId,
      chapterName: blk.chapterName,
      subjectId: blk.subjectId,
      date: blk.date,
      completed: blk.completed,
      targetOutput: blk.targetOutput,
    });
    if (priorChapters.length >= 6) break;
  }

  const aiNotesMap = loadAllAiChapterNotesMap();
  const savedNotesSnippets = Object.values(aiNotesMap)
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
    .slice(0, 5)
    .map((n) => ({
      chapterId: n.chapterId,
      chapterName: CHAPTER_MAP[n.chapterId]?.name ?? n.chapterId,
      subjectId: CHAPTER_MAP[n.chapterId]?.subjectId ?? ('science' as const),
      videoTitle: n.videoTitle,
      snippet: n.notes.replace(/#{1,4}\s+/g, '').slice(0, 420),
    }));

  const videoWeaknesses = loadAllVideoWeaknesses().slice(0, 6);
  const activeWrong = wrongQuestions.filter((w) => !w.mastered).slice(0, 6);

  return {
    priorChapters,
    savedNotesSnippets,
    videoWeaknesses,
    activeWrong,
  };
}

/**
 * Deterministic fallback deck guaranteeing the un-bypassable morning gate NEVER dead-ends
 * even offline or on Day 1 cold start before previous days' logs accumulate.
 */
export function buildLocalFallbackMorningDeck(params: {
  state: AppState;
  wrongQuestions: WrongQuestionEntry[];
  realTodayDate: string;
}): MorningFlashcardItem[] {
  const { priorChapters, savedNotesSnippets, videoWeaknesses, activeWrong } =
    buildPreviousDaysContext(params);

  const cards: MorningFlashcardItem[] = [];
  const usedKeys = new Set<string>();

  for (const w of activeWrong.slice(0, 2)) {
    const key = `wq-${w.chapterId}-${w.id}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    cards.push({
      id: key,
      subjectId: w.subjectId,
      chapterId: w.chapterId,
      chapterName: w.chapterName,
      frontPrompt: w.questionText.slice(0, 170),
      backAnswer: w.correctAnswer,
      examTip: w.explanation.slice(0, 150),
      sourceLabel: 'Previous Mistake Vault',
    });
  }

  for (const vw of videoWeaknesses.slice(0, 2)) {
    const ch = CHAPTER_MAP[vw.chapterId];
    const key = `vw-${vw.chapterId}-${vw.id}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    cards.push({
      id: key,
      subjectId: ch?.subjectId ?? 'science',
      chapterId: vw.chapterId,
      chapterName: ch?.name ?? vw.topicTitle,
      frontPrompt: `[Video Recall · ${vw.topicTitle}] ${vw.questionText}`.slice(0, 170),
      backAnswer: vw.correctAnswer,
      examTip: vw.explanation.slice(0, 150),
      sourceLabel: vw.videoTitle ? `Video: ${vw.videoTitle.slice(0, 34)}` : 'Video Checkpoint',
    });
  }

  for (const sn of savedNotesSnippets) {
    if (cards.length >= 6) break;
    const ch = CHAPTER_MAP[sn.chapterId];
    const key = `note-${sn.chapterId}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    cards.push({
      id: key,
      subjectId: sn.subjectId,
      chapterId: sn.chapterId,
      chapterName: sn.chapterName,
      frontPrompt: `Recall key board formulas, definitions & traps from ${sn.chapterName}${
        sn.videoTitle ? ` (${sn.videoTitle.slice(0, 32)})` : ''
      }.`,
      backAnswer: sn.snippet || ch?.workaround.conceptTip || 'Revise core NCERT statements.',
      examTip: ch?.workaround.ncertFocus ?? 'Check CBSE marking scheme keywords.',
      sourceLabel: sn.videoTitle ? 'AI Video Notes' : 'Saved AI Notes',
    });
  }

  for (const pc of priorChapters) {
    if (cards.length >= 6) break;
    const ch = pc.chapterId ? CHAPTER_MAP[pc.chapterId] : undefined;
    const formula = pc.chapterId
      ? FORMULA_FLASHCARDS.find((f) => f.chapterId === pc.chapterId)
      : undefined;
    const key = `prior-${pc.chapterId || pc.chapterName}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    cards.push({
      id: key,
      subjectId: pc.subjectId,
      chapterId: pc.chapterId,
      chapterName: pc.chapterName,
      frontPrompt: formula
        ? `Write the exact formula & board trap for: ${formula.title} (${pc.chapterName})`
        : `From ${pc.date}: What is the #1 high-yield concept & PYQ rule in "${pc.chapterName}"?`,
      backAnswer: formula
        ? `${formula.formulaLatex.replace(/\$\$/g, '')} — ${formula.variablesNote}`
        : ch?.workaround.conceptTip || pc.targetOutput,
      examTip: formula?.boardTrap || ch?.workaround.recallDrill || 'Review NCERT solved examples.',
      sourceLabel: `Studied ${pc.date}`,
    });
  }

  // Ensure at least 5 crisp cards from active today/high-weightage core chapters
  const seedPool = [
    ...FORMULA_FLASHCARDS.slice(0, 6).map((f) => ({
      id: `srs-f-${f.id}`,
      subjectId: f.subjectId,
      chapterId: f.chapterId,
      chapterName: f.chapterName,
      frontPrompt: `State the formula and variable meaning for "${f.title}" (${f.chapterName}).`,
      backAnswer: `${f.formulaLatex.replace(/\$\$/g, '')}\n${f.variablesNote}`,
      examTip: `Board Trap: ${f.boardTrap}`,
      sourceLabel: `${SUBJECT_MAP[f.subjectId].name} Warm-Up`,
    })),
    ...CHAPTERS.filter((c) => c.isHighWeightage).slice(0, 6).map((c) => ({
      id: `srs-c-${c.id}`,
      subjectId: c.subjectId,
      chapterId: c.id,
      chapterName: c.name,
      frontPrompt: `Quick Recall (${c.name}): What is the core CBSE exam rule & NCERT focus?`,
      backAnswer: `${c.workaround.conceptTip}\n\nNCERT Focus: ${c.workaround.ncertFocus}`,
      examTip: `Drill: ${c.workaround.recallDrill}`,
      sourceLabel: `${SUBJECT_MAP[c.subjectId].name} Foundation`,
    })),
  ];

  for (const item of seedPool) {
    if (cards.length >= 5) break;
    if (!usedKeys.has(item.id)) {
      usedKeys.add(item.id);
      cards.push(item);
    }
  }

  return cards.slice(0, 6);
}

export async function fetchOrBuildMorningDeck(params: {
  state: AppState;
  wrongQuestions: WrongQuestionEntry[];
  realTodayDate: string;
}): Promise<{ cards: MorningFlashcardItem[]; deckTitle: string }> {
  const context = buildPreviousDaysContext(params);
  const hasPriorDays = context.priorChapters.length > 0;
  const deckTitle = hasPriorDays
    ? 'Previous Days AI Active Recall'
    : 'Morning Board Warm-Up Recall';

  try {
    const resp = await fetch('/api/ai/morning-flashcards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        todayDate: params.realTodayDate,
        priorChapters: context.priorChapters,
        savedNotesSnippets: context.savedNotesSnippets,
        videoWeaknesses: context.videoWeaknesses,
        activeWrong: context.activeWrong.map((w) => ({
          subjectId: w.subjectId,
          chapterId: w.chapterId,
          chapterName: w.chapterName,
          questionText: w.questionText,
          correctAnswer: w.correctAnswer,
        })),
      }),
    });

    if (resp.ok) {
      const data = (await resp.json()) as { cards?: MorningFlashcardItem[] };
      if (Array.isArray(data.cards) && data.cards.length >= 3) {
        return {
          cards: data.cards.slice(0, 7),
          deckTitle,
        };
      }
    }
  } catch {
    // Fall back deterministically so morning gate never soft-locks
  }

  return {
    cards: buildLocalFallbackMorningDeck(params),
    deckTitle,
  };
}
