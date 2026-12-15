import { CHAPTER_MAP } from './curriculum';
import { ChapterDifficulty, SubjectId } from '../types/study';
import { findBestMatchingChapter } from '../utils/chapterMatcher';

export interface ResolvedOneShotVideo {
  videoId: string;
  videoUrl: string;
  title: string;
  channelName: string;
  durationSeconds: number;
  durationLabel: string;
  source: string;
}

export const DIFFICULTY_LIMITS: Record<
  ChapterDifficulty,
  { label: string; minMinutes: number; maxMinutes: number; ruleText: string }
> = {
  easy: {
    label: 'Easy',
    minMinutes: 30,
    maxMinutes: 190,
    ruleText: '≤ 3 hr (3h 10m max)',
  },
  medium: {
    label: 'Medium',
    minMinutes: 165,
    maxMinutes: 245,
    ruleText: '3–4 hr one-shot',
  },
  hard: {
    label: 'Hard',
    minMinutes: 210,
    maxMinutes: 330,
    ruleText: '4–5.5 hr max',
  },
};

export const SEEDED_TEACHER_VIDEOS: Record<
  string,
  { videoUrl: string; title: string; channelName: string; durationLabel: string }
> = {
  'sci-life-processes': {
    videoUrl: 'https://www.youtube.com/watch?v=2anxgj0TUgQ',
    title: 'Life Processes Complete Chapter | Class 10 Science One Shot',
    channelName: 'Exphub 9th & 10th (Prashant Kirad)',
    durationLabel: '1:55:00',
  },
  'sci-light': {
    videoUrl: 'https://www.youtube.com/watch?v=8Rwv2hvdZFo',
    title: 'Light Reflection & Refraction Complete Chapter | Class 10 Science',
    channelName: 'Exphub 9th & 10th (Prashant Kirad)',
    durationLabel: '2:10:00',
  },
};

export function getPreferredTeacherForSubject(subjectId: SubjectId): string {
  switch (subjectId) {
    case 'maths':
      return 'Ritik Mishra Sir (PW)';
    case 'science':
      return "Prashant Kirad / Samriddhi Ma'am";
    case 'sst':
      return 'Sunlike Study / PW';
    case 'english':
      return 'Animated One-Shot / Dear Sir';
    case 'kannada':
      return 'Self-Learn + AI Tutor';
    case 'computer':
      return 'CBSE Code 165 One-Shot';
  }
}

export async function resolveTeacherVideoForChapter(
  chapterId: string
): Promise<ResolvedOneShotVideo> {
  const ch = CHAPTER_MAP[chapterId];
  if (!ch) {
    throw new Error('Chapter not found.');
  }

  const limits = DIFFICULTY_LIMITS[ch.difficulty];
  const resp = await fetch('/api/youtube/find-oneshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subjectId: ch.subjectId,
      chapterId: ch.id,
      chapterName: ch.name,
      preferredTeacher: ch.recommendedTeacher,
      difficulty: ch.difficulty,
      minMinutes: limits.minMinutes,
      maxMinutes: limits.maxMinutes,
    }),
  });

  const data = (await resp.json()) as ResolvedOneShotVideo & {
    error?: string;
    searchUrl?: string;
  };

  if (!resp.ok || !data.videoId) {
    const seeded = SEEDED_TEACHER_VIDEOS[chapterId];
    if (seeded) {
      return {
        videoId: seeded.videoUrl.split('v=')[1] ?? '',
        videoUrl: seeded.videoUrl,
        title: seeded.title,
        channelName: seeded.channelName,
        durationSeconds: 7200,
        durationLabel: seeded.durationLabel,
        source: 'curated-fallback',
      };
    }
    throw new Error(
      data.error ||
        `No one-shot found within ${limits.ruleText}. Paste any ${ch.recommendedTeacher} link manually.`
    );
  }

  return data;
}

export async function resolveTopicVideo(params: {
  subjectId: SubjectId;
  chapterId?: string;
  topicName: string;
  preferredTeacher?: string;
}): Promise<{ video: ResolvedOneShotVideo; matchedChapterId?: string }> {
  const matched = findBestMatchingChapter(
    params.chapterId || params.topicName,
    params.subjectId
  );
  if (matched) {
    const video = await resolveTeacherVideoForChapter(matched.id);
    return { video, matchedChapterId: matched.id };
  }

  const cleanTopic = params.topicName.trim() || 'Class 10 Complete Revision';
  const fallbackTeacher =
    params.preferredTeacher || getPreferredTeacherForSubject(params.subjectId);

  const resp = await fetch('/api/youtube/find-oneshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subjectId: params.subjectId,
      chapterId: params.chapterId,
      chapterName: cleanTopic,
      preferredTeacher: fallbackTeacher,
      difficulty: 'medium',
      minMinutes: 12,
      maxMinutes: 260,
    }),
  });

  const data = (await resp.json()) as ResolvedOneShotVideo & {
    error?: string;
    searchUrl?: string;
  };

  if (!resp.ok || !data.videoId) {
    throw new Error(
      data.error ||
        `Could not auto-fetch a YouTube lecture for "${cleanTopic}". Paste any YouTube link manually.`
    );
  }

  return { video: data };
}

const ENGLISH_VIDEOS_STORAGE_KEY = 'cbse10_english_videos_v1';

export function loadEnglishVideoMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(ENGLISH_VIDEOS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveEnglishVideoLink(lessonKey: string, videoUrl: string): Record<string, string> {
  const prev = loadEnglishVideoMap();
  const next = { ...prev };
  if (videoUrl.trim()) {
    next[lessonKey] = videoUrl.trim();
  } else {
    delete next[lessonKey];
  }
  try {
    localStorage.setItem(ENGLISH_VIDEOS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export async function resolveEnglishLessonVideo(params: {
  lessonKey: string;
  topicTitle: string;
  preferredTeacher?: string;
}): Promise<ResolvedOneShotVideo> {
  const resp = await fetch('/api/youtube/find-oneshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subjectId: 'english',
      chapterId: params.lessonKey,
      chapterName: params.topicTitle,
      preferredTeacher: params.preferredTeacher || 'Dear Sir Magnet Brains',
      difficulty: 'easy',
      minMinutes: 4,
      maxMinutes: 180,
    }),
  });

  const data = (await resp.json()) as ResolvedOneShotVideo & {
    error?: string;
    searchUrl?: string;
  };

  if (!resp.ok || !data.videoId) {
    throw new Error(
      data.error ||
        `No YouTube video matched "${params.topicTitle}" right now. Paste any Class 10 English YouTube link manually.`
    );
  }

  return data;
}

