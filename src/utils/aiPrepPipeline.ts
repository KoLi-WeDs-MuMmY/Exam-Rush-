import { SUBJECT_MAP } from '../data/curriculum';
import { SubjectId } from '../types/study';
import { extractYouTubeVideoId } from './youtube';
import { parseGoalVideoSlice } from './mathFormat';
import {
  generateChapterNotesFromApi,
  loadAiChapterNotes,
  loadCachedVideoQuiz,
  saveCachedVideoQuiz,
  VideoQuizPayload,
} from './aiChapterNotes';

/**
 * Goal prep pipeline.
 *
 * Order is fixed on purpose: AI notes first, then the lecture timeline, then the
 * timed checkpoint quizzes. Nothing is generated in parallel, so a quiz always
 * follows the notes it belongs to.
 */

export type PrepStage =
  | 'queued'
  | 'notes'
  | 'timeline'
  | 'quiz'
  | 'done'
  | 'failed'
  | 'skipped';

export interface PrepEntry {
  chapterId: string;
  chapterName: string;
  subjectId: SubjectId;
  stage: PrepStage;
  message?: string;
  updatedAt: number;
}

export interface PrepTarget {
  chapterId: string;
  chapterName: string;
  subjectId: SubjectId;
  videoId?: string | null;
  goalId?: string;
  goalTitle?: string;
  sliceLabel?: string;
  sliceStartSec?: number;
  sliceEndSec?: number | null;
}

const STORAGE_KEY = 'cbse10_goal_prep_v1';
export const AI_PREP_EVENT = 'cbse10-goal-prep-updated';

type Listener = (entries: Record<string, PrepEntry>) => void;

const listeners = new Set<Listener>();
const queue: PrepTarget[] = [];
let running = false;

function readMap(): Record<string, PrepEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, PrepEntry>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  listeners.forEach((fn) => fn(map));
}

export function subscribeAiPrep(fn: Listener): () => void {
  listeners.add(fn);
  fn(readMap());
  return () => {
    listeners.delete(fn);
  };
}

export function getPrepEntries(): Record<string, PrepEntry> {
  return readMap();
}

function setStage(target: PrepTarget, stage: PrepStage, message?: string) {
  const map = readMap();
  map[target.chapterId] = {
    chapterId: target.chapterId,
    chapterName: target.chapterName,
    subjectId: target.subjectId,
    stage,
    message,
    updatedAt: Date.now(),
  };
  writeMap(map);
}

export function isChapterPrepped(chapterId: string, videoId?: string | null): boolean {
  const notes = loadAiChapterNotes(chapterId);
  if (!notes?.notes?.trim()) return false;
  if (videoId) {
    const quiz = loadCachedVideoQuiz(chapterId, videoId);
    if (!quiz?.checkpoints?.length) return false;
  }
  return true;
}

async function runNotesStage(target: PrepTarget): Promise<string[]> {
  setStage(target, 'notes');
  const existing = loadAiChapterNotes(target.chapterId);
  const entry = await generateChapterNotesFromApi({
    subjectId: target.subjectId,
    subjectName: SUBJECT_MAP[target.subjectId]?.name ?? 'CBSE Class 10',
    chapterId: target.chapterId,
    chapterName: target.chapterName,
    existingNotes: existing?.notes ?? '',
    videoId: target.videoId ?? null,
    modelChoice: 'flash',
    goalId: target.goalId,
    goalTitle: target.goalTitle,
    sliceLabel: target.sliceLabel,
    sliceStartSec: target.sliceStartSec,
    sliceEndSec: target.sliceEndSec,
  });

  setStage(target, 'timeline');
  return (entry.timestampMarkers ?? []).map(
    (m) => `${m.timeLabel} ${m.topic}`.trim()
  );
}

async function runQuizStage(target: PrepTarget, timeline: string[]): Promise<void> {
  setStage(target, 'quiz');
  const notes = loadAiChapterNotes(target.chapterId);
  const resp = await fetch('/api/ai/video-quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subjectId: target.subjectId,
      subjectName: SUBJECT_MAP[target.subjectId]?.name ?? 'CBSE Class 10',
      chapterId: target.chapterId,
      chapterName: target.chapterName,
      videoId: target.videoId ?? '',
      durationSeconds: 0,
      modelChoice: 'flash',
      timeline,
      sliceLabel: target.sliceLabel,
      sliceStartSec: target.sliceStartSec,
      sliceEndSec: target.sliceEndSec,
      notesDigest: (notes?.notes ?? '').slice(0, 4000),
    }),
  });
  const data = (await resp.json()) as {
    videoTitle?: string;
    authorName?: string;
    hasYouTubeTopics?: boolean;
    checkpoints?: VideoQuizPayload['checkpoints'];
    modelUsed?: string;
    error?: string;
  };
  if (!resp.ok || !Array.isArray(data.checkpoints) || data.checkpoints.length === 0) {
    throw new Error(data.error || 'Could not build timed lecture quizzes.');
  }
  saveCachedVideoQuiz(target.chapterId, {
    videoId: target.videoId || `chapter-${target.chapterId}`,
    videoTitle: data.videoTitle ?? target.chapterName,
    authorName: data.authorName ?? '',
    hasYouTubeTopics: Boolean(data.hasYouTubeTopics),
    checkpoints: data.checkpoints,
    modelUsed: data.modelUsed,
  });
}

async function drainQueue() {
  if (running) return;
  running = true;
  try {
    while (queue.length > 0) {
      const target = queue.shift()!;
      if (!target.chapterId) continue;
      if (isChapterPrepped(target.chapterId, target.videoId)) {
        setStage(target, 'skipped', 'Notes and quizzes already saved.');
        continue;
      }
      try {
        const timeline = await runNotesStage(target);
        await runQuizStage(target, timeline);
        setStage(target, 'done', 'Notes, timeline and timed quizzes ready.');
      } catch (err) {
        setStage(
          target,
          'failed',
          err instanceof Error ? err.message : 'Goal prep stopped. Try again later.'
        );
      }
    }
  } finally {
    running = false;
  }
}

export function queueChapterPrep(target: PrepTarget): void {
  if (!target.chapterId) return;
  if (queue.some((q) => q.chapterId === target.chapterId)) return;
  queue.push(target);
  setStage(target, 'queued', 'Waiting for the AI.');
  void drainQueue();
}

/** Extracts a usable video id for a chapter from the saved chapter video URL. */
export function resolveTargetsFromBlocks(
  blocks: Array<{
    id?: string;
    chapterId?: string;
    chapterName?: string;
    title?: string;
    subjectId: SubjectId;
    videoSliceLabel?: string;
    targetOutput?: string;
  }>,
  videoUrlForChapter: (chapterId: string) => string | undefined
): PrepTarget[] {
  const seen = new Set<string>();
  const targets: PrepTarget[] = [];
  for (const blk of blocks) {
    const chapterId = blk.chapterId;
    if (!chapterId) continue;
    const slice = parseGoalVideoSlice(blk.videoSliceLabel, blk.targetOutput);
    const dedupeKey = `${chapterId}::${slice?.label ?? 'full'}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const url = videoUrlForChapter(chapterId);
    targets.push({
      chapterId,
      chapterName: blk.chapterName || blk.title || chapterId,
      subjectId: blk.subjectId,
      videoId: url ? extractYouTubeVideoId(url) : null,
      goalId: blk.id,
      goalTitle: blk.chapterName || blk.title,
      sliceLabel: slice?.label,
      sliceStartSec: slice?.startSec,
      sliceEndSec: slice?.endSec,
    });
  }
  return targets;
}

export function queueTargets(targets: PrepTarget[]): void {
  targets.forEach(queueChapterPrep);
}
