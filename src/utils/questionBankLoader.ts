import { CHAPTERS } from '../data/curriculum';
import { getBankMcqs, getBankPyqs } from '../data/questionBank';
import {
  BankMcqQuestion,
  BankPyqQuestion,
  DifficultyRank,
  SubjectId,
} from '../types/study';

export interface ChapterShard {
  chapterId: string;
  mcqs: BankMcqQuestion[];
  pyqs: BankPyqQuestion[];
}

export interface MathsManifest {
  totalMcqs: number;
  totalPyqs: number;
  chapters: Record<string, { mcqs: number; pyqs: number; total: number }>;
}

const MAX_CACHED_SHARDS = 2;
const shardCache = new Map<string, ChapterShard>();

let manifestPromise: Promise<MathsManifest | null> | null = null;

function putInLru(key: string, shard: ChapterShard) {
  if (shardCache.has(key)) {
    shardCache.delete(key);
  }
  shardCache.set(key, shard);
  while (shardCache.size > MAX_CACHED_SHARDS) {
    const oldestKey = shardCache.keys().next().value;
    if (oldestKey) {
      shardCache.delete(oldestKey);
    } else {
      break;
    }
  }
}

export function getMathsManifest(): Promise<MathsManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch('/banks/maths/manifest.json?v=2.1.0')
      .then((res) => (res.ok ? (res.json() as Promise<MathsManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export async function loadChapterBank(
  subjectId: SubjectId,
  chapterId: string
): Promise<ChapterShard> {
  if (subjectId === 'maths' && chapterId !== 'all') {
    const cached = shardCache.get(chapterId);
    if (cached) {
      putInLru(chapterId, cached);
      return cached;
    }
    try {
      const res = await fetch(`/banks/maths/${chapterId}.json?v=2.1.0`);
      if (res.ok) {
        const data = (await res.json()) as ChapterShard;
        putInLru(chapterId, data);
        return data;
      }
    } catch {}
  }

  return {
    chapterId,
    mcqs: getBankMcqs(subjectId, chapterId),
    pyqs: getBankPyqs(subjectId, chapterId),
  };
}

function normalizeStem(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/[$`]/g, '')
    .replace(/[^a-z0-9\u0c80-\u0cff]+/g, ' ')
    .trim();
}

const SEEN_QUESTIONS_KEY = 'cbse_seen_question_ids_v1';

function getSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_QUESTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {}
  return new Set();
}

export function markQuestionsSeen(ids: string[]) {
  try {
    const seen = getSeenIds();
    for (const id of ids) seen.add(id);
    const arr = Array.from(seen).slice(-1000);
    localStorage.setItem(SEEN_QUESTIONS_KEY, JSON.stringify(arr));
  } catch {}
}

function deduplicateAndPrioritizeUnseen<T extends { id: string; questionText: string }>(
  items: T[],
  count: number
): T[] {
  const seenIds = getSeenIds();
  const seenStems = new Set<string>();
  const unseenList: T[] = [];
  const seenList: T[] = [];

  for (const item of items) {
    const stem = normalizeStem(item.questionText);
    if (!stem || seenStems.has(stem)) continue;
    seenStems.add(stem);

    if (seenIds.has(item.id)) {
      seenList.push(item);
    } else {
      unseenList.push(item);
    }
  }

  const shuffledUnseen = shuffle(unseenList);
  const shuffledSeen = shuffle(seenList);

  return [...shuffledUnseen, ...shuffledSeen].slice(0, count);
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function sampleBankMcqs(options: {
  subjectId: SubjectId;
  chapterId: string;
  count: number;
  difficulty?: 'all' | 'board' | 'hots';
}): Promise<BankMcqQuestion[]> {
  const { subjectId, chapterId, count, difficulty = 'all' } = options;
  let pool: BankMcqQuestion[] = [];

  if (subjectId === 'maths' && chapterId === 'all') {
    const mathChapters = CHAPTERS.filter((c) => c.subjectId === 'maths');
    const pickedChapters = shuffle(mathChapters).slice(0, 4);
    const perChap = Math.max(3, Math.ceil(count / pickedChapters.length));
    for (const ch of pickedChapters) {
      const shard = await loadChapterBank('maths', ch.id);
      const filtered = filterMcqDifficulty(shard.mcqs, difficulty);
      pool.push(...filtered);
    }
  } else {
    const shard = await loadChapterBank(subjectId, chapterId);
    pool = filterMcqDifficulty(shard.mcqs, difficulty);
  }

  const selected = deduplicateAndPrioritizeUnseen(pool, count);
  markQuestionsSeen(selected.map((q) => q.id));
  return selected;
}

export async function sampleBankPyqs(options: {
  subjectId: SubjectId;
  chapterId: string;
  count: number;
  marksFilter?: 'all' | 1 | 2 | 3 | 5;
  difficulty?: 'all' | 'board' | 'hots';
}): Promise<BankPyqQuestion[]> {
  const {
    subjectId,
    chapterId,
    count,
    marksFilter = 'all',
    difficulty = 'all',
  } = options;
  let pool: BankPyqQuestion[] = [];

  if (subjectId === 'maths' && chapterId === 'all') {
    const mathChapters = CHAPTERS.filter((c) => c.subjectId === 'maths');
    const pickedChapters = shuffle(mathChapters).slice(0, 3);
    for (const ch of pickedChapters) {
      const shard = await loadChapterBank('maths', ch.id);
      const filtered = filterPyq(shard.pyqs, marksFilter, difficulty);
      pool.push(...filtered);
    }
  } else {
    const shard = await loadChapterBank(subjectId, chapterId);
    pool = filterPyq(shard.pyqs, marksFilter, difficulty);
  }

  const selected = deduplicateAndPrioritizeUnseen(pool, count);
  markQuestionsSeen(selected.map((q) => q.id));
  return selected;
}

function filterMcqDifficulty(
  list: BankMcqQuestion[],
  difficulty: 'all' | 'board' | 'hots'
): BankMcqQuestion[] {
  if (difficulty === 'all') return list;
  if (difficulty === 'hots') {
    const hots = list.filter(
      (q) => q.difficultyRank === 'hots' || q.difficultyRank === 'exemplar'
    );
    return hots.length > 0 ? hots : list;
  }
  const board = list.filter((q) => !q.difficultyRank || q.difficultyRank === 'board');
  return board.length > 0 ? board : list;
}

function filterPyq(
  list: BankPyqQuestion[],
  marksFilter: 'all' | 1 | 2 | 3 | 5,
  difficulty: 'all' | 'board' | 'hots'
): BankPyqQuestion[] {
  let out =
    marksFilter === 'all' ? list : list.filter((q) => q.marks === marksFilter);
  if (out.length === 0) out = list;
  if (difficulty === 'hots') {
    const h = out.filter(
      (q) => q.difficultyRank === 'hots' || q.difficultyRank === 'exemplar'
    );
    if (h.length > 0) return h;
  }
  return out;
}

export function clearBankRamCache() {
  shardCache.clear();
}

export function formatDifficultyLabel(rank?: DifficultyRank): string {
  if (rank === 'hots') return 'Board-Plus HOTS';
  if (rank === 'exemplar') return 'Exemplar';
  return 'CBSE Board';
}
