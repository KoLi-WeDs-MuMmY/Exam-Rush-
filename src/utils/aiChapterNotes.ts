import { CHAPTER_MAP } from '../data/curriculum';
import { getBankPyqs } from '../data/questionBank';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import {
  AiModelChoice,
  SubjectId,
  VideoNotesLogEntry,
  VideoTimestampMarker,
} from '../types/study';
import { formatFormulaSymbols } from './mathFormat';

export interface VideoCheckpointQuestion {
  id: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface VideoCheckpoint {
  id: string;
  topicTitle: string;
  triggerPercent: number;
  triggerSeconds?: number;
  questions: VideoCheckpointQuestion[];
}

export interface VideoQuizPayload {
  videoId: string;
  videoTitle: string;
  authorName: string;
  hasYouTubeTopics: boolean;
  checkpoints: VideoCheckpoint[];
  modelUsed?: string;
}

export interface VideoQuizWeakness {
  id: string;
  chapterId: string;
  videoId: string;
  videoTitle?: string;
  topicTitle: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
  explanation: string;
  recordedAt: string;
}

export interface AiChapterNotesPart {
  id: string;
  partNumber: number;
  title: string;
  notes: string;
  aiAdditions?: string;
  generatedAt: string;
  modelUsed: string;
  videoId?: string;
  videoTitle?: string;
  videoAuthor?: string;
  videoTopics?: string[];
  timestampMarkers?: VideoTimestampMarker[];
  sliceLabel?: string;
  sliceStartSec?: number;
  sliceEndSec?: number;
  goalId?: string;
  goalTitle?: string;
  weaknessCount?: number;
}

export interface AiChapterNotesEntry {
  chapterId: string;
  notes: string;
  aiAdditions?: string;
  generatedAt: string;
  modelUsed: string;
  videoId?: string;
  videoTitle?: string;
  videoAuthor?: string;
  videoTopics?: string[];
  timestampMarkers?: VideoTimestampMarker[];
  videoInspected?: boolean;
  weaknessCount: number;
  /** Saved as Part 1, Part 2 ... n in the Mastery Notes Directory. */
  parts?: AiChapterNotesPart[];
}

export interface VideoSeekRequest {
  chapterId?: string;
  videoId?: string;
  seconds: number;
  topic?: string;
}

const NOTES_STORAGE_KEY = 'cbse10_ai_chapter_notes_v1';
const VIDEO_NOTES_LOG_KEY = 'cbse10_video_notes_log_v1';
const WEAKNESS_STORAGE_KEY = 'cbse10_video_weaknesses_v1';
const VIDEO_QUIZ_CACHE_KEY = 'cbse10_video_quiz_cache_v1';
export const AI_NOTES_UPDATED_EVENT = 'cbse10-ai-notes-updated';
export const VIDEO_SEEK_EVENT = 'cbse10-video-seek-request';

function emitNotesUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_NOTES_UPDATED_EVENT));
  }
}

type VideoSeekListener = (req: VideoSeekRequest) => void;
const videoSeekListeners = new Set<VideoSeekListener>();
let pendingVideoSeek: (VideoSeekRequest & { createdAt: number }) | null = null;

export function requestVideoTimestampJump(req: VideoSeekRequest): void {
  pendingVideoSeek = { ...req, createdAt: Date.now() };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<VideoSeekRequest>(VIDEO_SEEK_EVENT, { detail: req }));
  }
  videoSeekListeners.forEach((fn) => fn(req));
}

export function getPendingVideoTimestampJump(maxAgeMs = 10000): VideoSeekRequest | null {
  if (!pendingVideoSeek) return null;
  if (Date.now() - pendingVideoSeek.createdAt > maxAgeMs) {
    pendingVideoSeek = null;
    return null;
  }
  return pendingVideoSeek;
}

export function clearPendingVideoTimestampJump(): void {
  pendingVideoSeek = null;
}

export function subscribeVideoTimestampJump(fn: VideoSeekListener): () => void {
  videoSeekListeners.add(fn);
  return () => {
    videoSeekListeners.delete(fn);
  };
}

function readJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(key: string, data: Record<string, T>) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota warnings
  }
}

export function parseTimestampToSeconds(label: string): number {
  const m = String(label || '').match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  const hasHours = m[1] !== undefined;
  const h = hasHours ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(sec)) return 0;
  return Math.max(0, h * 3600 + min * 60 + sec);
}

export function formatSecondsToTimeLabel(totalSeconds: number): string {
  const clean = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(clean / 3600);
  const m = Math.floor((clean % 3600) / 60);
  const s = clean % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function extractTimestampMarkersFromTopics(
  topics: string[] | undefined
): VideoTimestampMarker[] {
  if (!Array.isArray(topics)) return [];
  const markers: VideoTimestampMarker[] = [];
  for (let i = 0; i < topics.length; i++) {
    const raw = String(topics[i] || '').trim();
    if (!raw) continue;
    const match = raw.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[·\-–|:]?\s*(.*)$/);
    if (!match) continue;
    const timeLabel = match[1];
    const seconds = parseTimestampToSeconds(timeLabel);
    const topic = (match[2] || `Section ${i + 1}`).trim();
    markers.push({
      id: `ts-${seconds}-${i}`,
      seconds,
      timeLabel,
      topic: topic.slice(0, 120),
    });
  }
  return markers.slice(0, 14);
}

export function loadAiChapterNotes(chapterId: string): AiChapterNotesEntry | null {
  const map = readJsonMap<AiChapterNotesEntry>(NOTES_STORAGE_KEY);
  const entry = map[chapterId];
  if (!entry) return null;
  return ensureEntryParts(entry);
}

/** Older single-note entries are upgraded into a one-part list. */
export function ensureEntryParts(entry: AiChapterNotesEntry): AiChapterNotesEntry {
  if (entry.parts && entry.parts.length > 0) {
    return {
      ...entry,
      parts: entry.parts.map((p, idx) => ({ ...p, partNumber: idx + 1 })),
    };
  }
  if (!entry.notes?.trim()) {
    return { ...entry, parts: entry.parts ?? [] };
  }
  const part: AiChapterNotesPart = {
    id: `${entry.chapterId}-part-1`,
    partNumber: 1,
    title: entry.videoTitle ? `Part 1 · ${entry.videoTitle.slice(0, 60)}` : 'Part 1',
    notes: entry.notes,
    aiAdditions: entry.aiAdditions,
    generatedAt: entry.generatedAt,
    modelUsed: entry.modelUsed,
    videoId: entry.videoId,
    videoTitle: entry.videoTitle,
    videoAuthor: entry.videoAuthor,
    videoTopics: entry.videoTopics,
    timestampMarkers: entry.timestampMarkers,
    weaknessCount: entry.weaknessCount,
  };
  return { ...entry, parts: [part] };
}

function rebuildEntryFromParts(
  chapterId: string,
  parts: AiChapterNotesPart[],
  base?: Partial<AiChapterNotesEntry>
): AiChapterNotesEntry {
  const ordered = [...parts]
    .sort((a, b) => a.generatedAt.localeCompare(b.generatedAt))
    .map((p, idx) => ({ ...p, partNumber: idx + 1 }));
  const latest = ordered[ordered.length - 1];
  const combinedNotes = ordered
    .map((p) => {
      const header = `## ${p.title}`;
      return `${header}\n\n${formatFormulaSymbols(p.notes)}`;
    })
    .join('\n\n---\n\n');
  const markersMap = new Map<string, VideoTimestampMarker>();
  for (const p of ordered) {
    for (const m of p.timestampMarkers ?? []) {
      markersMap.set(`${m.seconds}-${m.topic}`, m);
    }
  }
  const markers = Array.from(markersMap.values()).sort((a, b) => a.seconds - b.seconds);
  return {
    chapterId,
    notes: combinedNotes,
    aiAdditions: ordered
      .map((p) => (p.aiAdditions ? `**${p.title}**\n${formatFormulaSymbols(p.aiAdditions)}` : ''))
      .filter(Boolean)
      .join('\n\n'),
    generatedAt: latest.generatedAt,
    modelUsed: latest.modelUsed,
    videoId: latest.videoId,
    videoTitle: latest.videoTitle,
    videoAuthor: latest.videoAuthor,
    videoTopics: latest.videoTopics,
    timestampMarkers: markers,
    videoInspected: base?.videoInspected ?? true,
    weaknessCount: base?.weaknessCount ?? latest.weaknessCount ?? 0,
    parts: ordered,
  };
}

/** Saves an existing entry as-is (parts are preserved). */
export function saveAiChapterNotes(entry: AiChapterNotesEntry): void {
  const normalized = ensureEntryParts({
    ...entry,
    notes: formatFormulaSymbols(entry.notes),
    aiAdditions: entry.aiAdditions ? formatFormulaSymbols(entry.aiAdditions) : undefined,
    parts: entry.parts?.map((p) => ({
      ...p,
      notes: formatFormulaSymbols(p.notes),
      aiAdditions: p.aiAdditions ? formatFormulaSymbols(p.aiAdditions) : undefined,
    })),
  });
  const rebuilt =
    normalized.parts && normalized.parts.length > 1
      ? rebuildEntryFromParts(normalized.chapterId, normalized.parts, normalized)
      : normalized;
  const map = readJsonMap<AiChapterNotesEntry>(NOTES_STORAGE_KEY);
  map[rebuilt.chapterId] = rebuilt;
  writeJsonMap(NOTES_STORAGE_KEY, map);
  const writtenEntry = rebuilt;
  void writtenEntry;

  if (rebuilt.videoId) {
    const logMap = readJsonMap<VideoNotesLogEntry>(VIDEO_NOTES_LOG_KEY);
    logMap[rebuilt.videoId] = {
      videoId: rebuilt.videoId,
      chapterId: rebuilt.chapterId,
      videoTitle: rebuilt.videoTitle || `YouTube Lecture (${rebuilt.videoId})`,
      videoAuthor: rebuilt.videoAuthor,
      generatedAt: rebuilt.generatedAt,
      modelUsed: rebuilt.modelUsed,
      hasTimestampMarkers: Boolean(
        rebuilt.timestampMarkers && rebuilt.timestampMarkers.length > 0
      ),
    };
    writeJsonMap(VIDEO_NOTES_LOG_KEY, logMap);
  }

  emitNotesUpdated();
}

export function loadAllAiChapterNotesMap(): Record<string, AiChapterNotesEntry> {
  const map = readJsonMap<AiChapterNotesEntry>(NOTES_STORAGE_KEY);
  for (const key of Object.keys(map)) {
    map[key] = ensureEntryParts(map[key]);
  }
  return map;
}

/** Checks whether a goal (goalId + watch window) already has its own saved notes part. */
export function hasNotesPartForGoal(
  chapterId: string,
  goalId: string | undefined,
  sliceLabel: string | undefined
): boolean {
  const entry = loadAiChapterNotes(chapterId);
  if (!entry?.parts?.length) return false;
  return entry.parts.some((p) => {
    if (goalId && p.goalId === goalId) return true;
    if (!goalId && sliceLabel && p.sliceLabel === sliceLabel) return true;
    return false;
  });
}

export interface AiNotesSyncPayload {
  notesMap: Record<string, AiChapterNotesEntry>;
  weaknessesMap: Record<string, VideoQuizWeakness[]>;
  quizCache: Record<string, VideoQuizPayload>;
}

/** Full local snapshot of AI notes, weaknesses and timed quizzes for account backup. */
export function exportAiNotesSyncPayload(): AiNotesSyncPayload {
  return {
    notesMap: loadAllAiChapterNotesMap(),
    weaknessesMap: readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY),
    quizCache: readJsonMap<VideoQuizPayload>(VIDEO_QUIZ_CACHE_KEY),
  };
}

/** Merges cloud AI notes with local ones without losing any part. Returns true when local changed. */
export function mergeAiNotesFromCloud(cloud: Partial<AiNotesSyncPayload> | null): boolean {
  if (!cloud) return false;
  let changed = false;

  const localNotes = loadAllAiChapterNotesMap();
  const cloudNotes = cloud.notesMap ?? {};
  const mergedNotes: Record<string, AiChapterNotesEntry> = { ...localNotes };
  for (const [chapterId, cloudEntryRaw] of Object.entries(cloudNotes)) {
    if (!cloudEntryRaw) continue;
    const cloudEntry = ensureEntryParts(cloudEntryRaw);
    const localEntry = localNotes[chapterId];
    if (!localEntry) {
      mergedNotes[chapterId] = cloudEntry;
      changed = true;
      continue;
    }
    const byId = new Map<string, AiChapterNotesPart>();
    for (const p of localEntry.parts ?? []) byId.set(p.id, p);
    for (const p of cloudEntry.parts ?? []) {
      const existing = byId.get(p.id);
      if (!existing || p.generatedAt > existing.generatedAt) {
        byId.set(p.id, p);
        changed = true;
      }
    }
    const tmp: AiChapterNotesEntry = { ...localEntry, parts: Array.from(byId.values()) };
    mergedNotes[chapterId] = rebuildEntryFromParts(chapterId, tmp.parts ?? [], tmp);
  }
  if (changed) {
    writeJsonMap(NOTES_STORAGE_KEY, mergedNotes);
  }

  const localWeak = readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY);
  const mergedWeak: Record<string, VideoQuizWeakness[]> = { ...localWeak };
  for (const [chapterId, list] of Object.entries(cloud.weaknessesMap ?? {})) {
    if (!Array.isArray(list)) continue;
    const current = Array.isArray(mergedWeak[chapterId]) ? mergedWeak[chapterId] : [];
    const seen = new Set(current.map((w) => `${w.id}`));
    const extra = list.filter((w) => w && !seen.has(`${w.id}`));
    if (extra.length > 0) {
      mergedWeak[chapterId] = [...extra, ...current].slice(0, 30);
      changed = true;
    }
  }
  if (changed) writeJsonMap(WEAKNESS_STORAGE_KEY, mergedWeak);

  const localQuiz = readJsonMap<VideoQuizPayload>(VIDEO_QUIZ_CACHE_KEY);
  let quizChanged = false;
  const mergedQuiz: Record<string, VideoQuizPayload> = { ...localQuiz };
  for (const [key, payload] of Object.entries(cloud.quizCache ?? {})) {
    if (payload && !mergedQuiz[key]) {
      mergedQuiz[key] = payload;
      quizChanged = true;
    }
  }
  if (quizChanged) {
    writeJsonMap(VIDEO_QUIZ_CACHE_KEY, mergedQuiz);
    changed = true;
  }

  if (changed) emitNotesUpdated();
  return changed;
}

export function loadVideoNotesLogMap(): Record<string, VideoNotesLogEntry> {
  return readJsonMap<VideoNotesLogEntry>(VIDEO_NOTES_LOG_KEY);
}

export function getLoggedVideoNotes(videoId: string): VideoNotesLogEntry | null {
  if (!videoId) return null;
  const map = readJsonMap<VideoNotesLogEntry>(VIDEO_NOTES_LOG_KEY);
  return map[videoId] ?? null;
}

/**
 * Verifies against the Video Notes Log whether AI notes already exist for this exact videoId + chapter.
 */
export function hasNotesForVideo(videoId: string | null | undefined, chapterId: string): boolean {
  if (!videoId) return false;
  const logEntry = getLoggedVideoNotes(videoId);
  const chapterEntry = loadAiChapterNotes(chapterId);
  if (logEntry && logEntry.chapterId === chapterId && chapterEntry?.notes?.trim()) {
    return true;
  }
  if (chapterEntry?.videoId === videoId && chapterEntry.notes?.trim()) {
    return true;
  }
  return false;
}

/**
 * Formats a concise <= 1900-char digest of AI notes so Firestore chapterProgress.notes syncs safely
 * within Firestore's 2,000-character security boundary while keeping full PDFs & timestamps locally.
 */
export function buildMasterySyncSummary(entry: AiChapterNotesEntry): string {
  const header = entry.videoTitle
    ? `[AI Video Notes · ${entry.videoTitle.slice(0, 70)}]`
    : '[AI Revision Notes]';
  const markers =
    entry.timestampMarkers && entry.timestampMarkers.length > 0
      ? `Timestamps: ${entry.timestampMarkers
          .slice(0, 5)
          .map((m) => `${m.timeLabel} ${m.topic}`)
          .join(' | ')}`
      : '';
  const body = entry.notes
    .replace(/#{1,4}\s+/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const combined = [header, markers, body].filter(Boolean).join('\n\n');
  return combined.slice(0, 1900);
}

export function loadVideoWeaknesses(chapterId: string): VideoQuizWeakness[] {
  const map = readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY);
  return Array.isArray(map[chapterId]) ? map[chapterId] : [];
}

export function loadAllVideoWeaknesses(): VideoQuizWeakness[] {
  const map = readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY);
  const items: VideoQuizWeakness[] = [];
  for (const list of Object.values(map)) {
    if (Array.isArray(list)) {
      items.push(...list);
    }
  }
  return items;
}

export function recordVideoWeakness(entry: VideoQuizWeakness): void {
  const map = readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY);
  const current = Array.isArray(map[entry.chapterId]) ? map[entry.chapterId] : [];
  const filtered = current.filter(
    (w) => w.questionText.trim() !== entry.questionText.trim()
  );
  map[entry.chapterId] = [entry, ...filtered].slice(0, 20);
  writeJsonMap(WEAKNESS_STORAGE_KEY, map);
  emitNotesUpdated();
}

export function clearVideoWeaknesses(chapterId: string): void {
  const map = readJsonMap<VideoQuizWeakness[]>(WEAKNESS_STORAGE_KEY);
  delete map[chapterId];
  writeJsonMap(WEAKNESS_STORAGE_KEY, map);
  emitNotesUpdated();
}

function quizCacheKey(chapterId: string, videoId: string, sliceKey?: string): string {
  return sliceKey ? `${chapterId}::${videoId}::${sliceKey}` : `${chapterId}::${videoId}`;
}

export function loadCachedVideoQuiz(
  chapterId: string,
  videoId: string,
  sliceKey?: string
): VideoQuizPayload | null {
  const map = readJsonMap<VideoQuizPayload>(VIDEO_QUIZ_CACHE_KEY);
  if (sliceKey) {
    const sliced = map[quizCacheKey(chapterId, videoId, sliceKey)];
    if (sliced) return sliced;
  }
  return (
    map[quizCacheKey(chapterId, videoId)] ??
    // Quizzes built by the goal prep pipeline before a video was attached
    map[`${chapterId}::chapter-${chapterId}`] ??
    null
  );
}

export function saveCachedVideoQuiz(
  chapterId: string,
  payload: VideoQuizPayload,
  sliceKey?: string
): void {
  const map = readJsonMap<VideoQuizPayload>(VIDEO_QUIZ_CACHE_KEY);
  const key = quizCacheKey(chapterId, payload.videoId, sliceKey);
  const keys = Object.keys(map);
  if (keys.length > 40) {
    delete map[keys[0]];
  }
  map[key] = payload;
  writeJsonMap(VIDEO_QUIZ_CACHE_KEY, map);
  emitNotesUpdated();
}

export function buildChapterNcertContext(chapterId: string): string {
  const ch = CHAPTER_MAP[chapterId];
  if (!ch) return '';
  const formulas = FORMULA_FLASHCARDS.filter((f) => f.chapterId === chapterId)
    .slice(0, 5)
    .map((f) => `- ${f.title}: ${f.formulaLatex.replace(/\$\$/g, '')} (Trap: ${f.boardTrap})`);
  const pyqs = getBankPyqs(ch.subjectId, chapterId)
    .slice(0, 4)
    .map((p) => `- [${p.yearTag}, ${p.marks}m] ${p.questionText}`);

  return [
    `Unit: ${ch.unitOrBook} | Weightage: ${ch.weightageLabel}`,
    `Core Concept Focus: ${ch.workaround.conceptTip}`,
    `NCERT Focus & Textbook Traps: ${ch.workaround.ncertFocus}`,
    `PYQ Focus: ${ch.workaround.pyqTarget}`,
    `Recall Drill: ${ch.workaround.recallDrill}`,
    formulas.length > 0 ? `Key Formulas:\n${formulas.join('\n')}` : '',
    pyqs.length > 0 ? `Sample Board PYQs:\n${pyqs.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export async function generateChapterNotesFromApi(params: {
  subjectId: SubjectId;
  subjectName: string;
  chapterId: string;
  chapterName: string;
  existingNotes: string;
  videoId?: string | null;
  modelChoice?: AiModelChoice;
  /** Goal watch window. Notes only cover the content inside this window. */
  sliceStartSec?: number;
  sliceEndSec?: number | null;
  sliceLabel?: string;
  goalId?: string;
  goalTitle?: string;
}): Promise<AiChapterNotesEntry> {
  const weaknesses = loadVideoWeaknesses(params.chapterId);
  const cachedVideoQuiz = params.videoId
    ? loadCachedVideoQuiz(params.chapterId, params.videoId)
    : null;
  const previousEntry = loadAiChapterNotes(params.chapterId);
  const nextPartNumber = (previousEntry?.parts?.length ?? 0) + 1;

  const resp = await fetch('/api/ai/chapter-notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subjectId: params.subjectId,
      subjectName: params.subjectName,
      chapterId: params.chapterId,
      chapterName: params.chapterName,
      existingNotes: params.existingNotes,
      videoId: params.videoId || undefined,
      videoTitle: cachedVideoQuiz?.videoTitle ?? '',
      videoTopics: cachedVideoQuiz?.checkpoints.map((c) => c.topicTitle) ?? [],
      videoWeaknesses: weaknesses,
      ncertContext: buildChapterNcertContext(params.chapterId),
      modelChoice: params.modelChoice ?? 'lite',
      sliceStartSec: params.sliceStartSec ?? 0,
      sliceEndSec: params.sliceEndSec ?? 0,
      sliceLabel: params.sliceLabel ?? '',
      partNumber: nextPartNumber,
      goalTitle: params.goalTitle ?? '',
    }),
  });

  const data = (await resp.json()) as {
    notes?: string;
    aiAdditions?: string;
    timestampMarkers?: VideoTimestampMarker[];
    generatedAt?: string;
    modelUsed?: string;
    videoInspected?: boolean;
    videoMeta?: {
      videoId?: string;
      title?: string;
      authorName?: string;
      topics?: string[];
    };
    error?: string;
  };
  if (!resp.ok || !data.notes) {
    throw new Error(data.error || 'Failed to generate AI chapter revision notes.');
  }

  const rawTopics =
    data.videoMeta?.topics && data.videoMeta.topics.length > 0
      ? data.videoMeta.topics
      : cachedVideoQuiz?.checkpoints.map((c) => c.topicTitle) ?? [];

  const derivedMarkers =
    Array.isArray(data.timestampMarkers) && data.timestampMarkers.length > 0
      ? data.timestampMarkers
      : extractTimestampMarkersFromTopics(rawTopics);

  const generatedAt = data.generatedAt || new Date().toISOString();
  const generatedNotes = formatFormulaSymbols(data.notes);
  const generatedAdditions = data.aiAdditions
    ? formatFormulaSymbols(data.aiAdditions)
    : undefined;

  const titleSuffix = params.sliceLabel
    ? ` · ${params.sliceLabel}`
    : data.videoMeta?.title
    ? ` · ${data.videoMeta.title.slice(0, 50)}`
    : '';
  const partTitle = `Part ${nextPartNumber}${titleSuffix}`;

  const part: AiChapterNotesPart = {
    id: `${params.chapterId}-part-${nextPartNumber}-${Date.now()}`,
    partNumber: nextPartNumber,
    title: partTitle,
    notes: generatedNotes,
    aiAdditions: generatedAdditions,
    generatedAt,
    modelUsed: data.modelUsed || 'gemini-3.5-flash-lite',
    videoId: data.videoMeta?.videoId || params.videoId || undefined,
    videoTitle: data.videoMeta?.title || cachedVideoQuiz?.videoTitle || undefined,
    videoAuthor: data.videoMeta?.authorName || cachedVideoQuiz?.authorName || undefined,
    videoTopics: rawTopics,
    timestampMarkers: derivedMarkers,
    sliceLabel: params.sliceLabel || undefined,
    sliceStartSec: params.sliceStartSec,
    sliceEndSec: params.sliceEndSec ?? undefined,
    goalId: params.goalId,
    goalTitle: params.goalTitle,
    weaknessCount: weaknesses.length,
  };

  // Replace an existing part for the same goal, otherwise add the next Part n.
  const existingParts = previousEntry?.parts ?? [];
  const sameGoalIdx = existingParts.findIndex(
    (p) =>
      (params.goalId && p.goalId === params.goalId) ||
      (!params.goalId &&
        params.sliceLabel &&
        p.sliceLabel === params.sliceLabel &&
        (p.videoId ?? '') === (part.videoId ?? ''))
  );
  const nextParts =
    sameGoalIdx >= 0
      ? existingParts.map((p, i) => (i === sameGoalIdx ? { ...part, partNumber: p.partNumber } : p))
      : [...existingParts, part];

  const entry = rebuildEntryFromParts(params.chapterId, nextParts, {
    videoInspected: Boolean(data.videoInspected),
    weaknessCount: weaknesses.length,
  });
  saveAiChapterNotes(entry);
  return entry;
}
