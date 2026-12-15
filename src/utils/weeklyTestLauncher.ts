import { CHAPTERS, CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import {
  AiModelChoice,
  ExamSessionConfig,
  ExamSessionQuestion,
  ScheduleBlock,
  SubjectId,
} from '../types/study';

export async function buildWeeklyCbseExamSession(params: {
  blockId?: string;
  weekNumber: number;
  subjectId: SubjectId;
  title: string;
  testScopeChapterIds?: string[];
  modelChoice?: AiModelChoice;
}): Promise<ExamSessionConfig> {
  const subj = SUBJECT_MAP[params.subjectId] ?? SUBJECT_MAP.maths;
  const resolvedChapters = (params.testScopeChapterIds ?? [])
    .map((id) => CHAPTER_MAP[id])
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const chaptersToSend = (
    resolvedChapters.length > 0
      ? resolvedChapters
      : CHAPTERS.filter((c) => c.subjectId === params.subjectId).slice(0, 3)
  ).map((c) => ({ id: c.id, name: c.name }));

  const resp = await fetch('/api/ai/weekly-cbse-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      weekNumber: params.weekNumber,
      subjectId: params.subjectId,
      subjectName: subj.name,
      subjectCode: subj.code,
      title: params.title,
      chapters: chaptersToSend,
      modelChoice: params.modelChoice ?? 'lite',
    }),
  });

  const data = (await resp.json()) as {
    title?: string;
    totalMarks?: number;
    items?: Array<{
      id: string;
      type: 'mcq' | 'written';
      marks: number;
      chapterId: string;
      chapterName: string;
      questionText: string;
      options?: string[];
      correctIndex?: number;
      hint?: string;
      keyPoints?: string[];
      modelAnswer: string;
      explanation: string;
    }>;
    error?: string;
  };

  if (!resp.ok || !Array.isArray(data.items) || data.items.length === 0) {
    throw new Error(data.error || 'Could not generate CBSE weekly test right now.');
  }

  const sessionItems: ExamSessionQuestion[] = data.items.map((it) => ({
    id: it.id,
    type: it.type,
    marks: it.marks,
    subjectId: params.subjectId,
    chapterId: it.chapterId,
    chapterName: it.chapterName,
    yearTag: `Week ${params.weekNumber} CBSE`,
    sourceRef: '40m Compulsory CBSE Pattern',
    questionText: it.questionText,
    options: it.options,
    correctIndex: it.correctIndex,
    hint: it.hint,
    keyPoints: it.keyPoints,
    modelAnswer: it.modelAnswer,
    explanation: it.explanation,
  }));

  const chapterSummary = chaptersToSend.map((c) => c.name).join(' · ');

  return {
    id: `weekly-cbse-${params.weekNumber}-${Date.now()}`,
    title: data.title || params.title,
    subtitle: `${subj.name} · ${data.totalMarks ?? 40} Marks CBSE Pattern · ${chapterSummary}`,
    source: 'custom',
    subjectId: params.subjectId,
    difficultyTier: '40m Compulsory CBSE Mini-Paper',
    items: sessionItems,
    onCompleteCallbackId: params.blockId ? `complete-block:${params.blockId}` : undefined,
  };
}

export function getWeekNumberForScheduleBlock(
  schedule: ScheduleBlock[],
  dateStr: string
): number {
  const firstDate = schedule[0]?.date ?? '2026-12-14';
  const [y1, m1, d1] = firstDate.split('-').map(Number);
  const [y2, m2, d2] = dateStr.split('-').map(Number);
  const diffDays = Math.max(
    0,
    Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
  );
  return Math.floor(diffDays / 7) + 1;
}
