import { CHAPTERS, CHAPTER_MAP, STAGE_SHORT_LABELS, SUBJECT_MAP } from '../data/curriculum';
import {
  ChapterDifficulty,
  ScheduleBlock,
  StudyPhase,
  SubjectId,
  WorkaroundStage,
} from '../types/study';

export const ROADMAP_START_DATE = '2026-12-14';
export const PHASE1_END_DATE = '2026-12-25';
export const PHASE2_START_DATE = '2026-12-26';
export const PHASE2_END_DATE = '2027-01-31';
export const ROADMAP_END_DATE = '2027-01-31';
export const SCHEDULE_SCHEMA_VERSION = 3;

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getAllRoadmapDates(): string[] {
  const dates: string[] = [];
  let curr = ROADMAP_START_DATE;
  while (curr <= ROADMAP_END_DATE) {
    dates.push(curr);
    curr = addDays(curr, 1);
  }
  return dates;
}

export function isSundayDate(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay() === 0;
}

export function isSaturdayDate(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay() === 6;
}

export function getPhaseForDate(dateStr: string): StudyPhase {
  if (dateStr <= PHASE1_END_DATE) return 'phase1';
  return 'phase2';
}

export function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getDaysRemaining(dateStr: string): number {
  const [y1, m1, d1] = dateStr.split('-').map(Number);
  const [y2, m2, d2] = ROADMAP_END_DATE.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

function formatVideoTimestamp(totalMinutes: number): string {
  const clean = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(clean / 60);
  const m = clean % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:00`;
  }
  return `${m}:00`;
}

interface StageTaskSpec {
  subjectId: SubjectId;
  chapterId: string;
  chapterName: string;
  stage: WorkaroundStage;
  stageLabel: string;
  targetOutput: string;
  difficulty: ChapterDifficulty;
  recommendedTeacher: string;
  videoSliceLabel?: string;
  isRevisionPass?: boolean;
}

function buildChapterQueueSpecs(subjectId: SubjectId): StageTaskSpec[] {
  const chapters = CHAPTERS.filter((c) => c.subjectId === subjectId);
  // Prioritize high-weightage chapters early while keeping subject flow coherent
  const ordered = [...chapters].sort(
    (a, b) => Number(b.isHighWeightage) - Number(a.isHighWeightage)
  );

  const specs: StageTaskSpec[] = [];
  for (const ch of ordered) {
    const totalMins = ch.targetVideoMinutes;
    const teacher = ch.recommendedTeacher;
    const diff = ch.difficulty;

    if (subjectId === 'kannada') {
      if (diff === 'hard') {
        const mid = Math.round(totalMins * 0.52);
        const slice1 = `0:00 – ${formatVideoTimestamp(mid)}`;
        const slice2 = `${formatVideoTimestamp(mid)} – ${formatVideoTimestamp(totalMins)}`;
        specs.push(
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'concept',
            stageLabel: 'Self-Learn + AI Part 1',
            targetOutput: `Self-Learn + AI Tutor (${slice1} video/summary): ${ch.workaround.conceptTip}`,
            difficulty: diff,
            recommendedTeacher: teacher,
            videoSliceLabel: slice1,
          },
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'pyq',
            stageLabel: 'Self-Learn + AI Part 2',
            targetOutput: `Complete ${slice2} summary + ${ch.workaround.pyqTarget}`,
            difficulty: diff,
            recommendedTeacher: teacher,
            videoSliceLabel: slice2,
          },
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'writtenRecall',
            stageLabel: 'Written Recall & Sandarbha',
            targetOutput: `${ch.workaround.recallDrill}`,
            difficulty: diff,
            recommendedTeacher: teacher,
          }
        );
      } else {
        const slice = `0:00 – ${formatVideoTimestamp(totalMins)}`;
        specs.push(
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'concept',
            stageLabel: 'Self-Learn + AI Tutor',
            targetOutput: `Self-Learn + AI Tutor (${slice} study): ${ch.workaround.conceptTip}`,
            difficulty: diff,
            recommendedTeacher: teacher,
            videoSliceLabel: slice,
          },
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'writtenRecall',
            stageLabel: 'PYQs & Kannada Recall',
            targetOutput: `${ch.workaround.pyqTarget} + ${ch.workaround.recallDrill}`,
            difficulty: diff,
            recommendedTeacher: teacher,
          }
        );
      }
      continue;
    }

    if (diff === 'hard') {
      const t1 = Math.round(totalMins * 0.34);
      const t2 = Math.round(totalMins * 0.68);
      const s1 = `0:00 – ${formatVideoTimestamp(t1)}`;
      const s2 = `${formatVideoTimestamp(t1)} – ${formatVideoTimestamp(t2)}`;
      const s3 = `${formatVideoTimestamp(t2)} – ${formatVideoTimestamp(totalMins)}`;
      specs.push(
        {
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'concept',
          stageLabel: 'One-Shot Part 1/3',
          targetOutput: `Watch ${teacher} One-Shot from ${s1} · make short formula/concept sheet`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: s1,
        },
        {
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'ncertScan',
          stageLabel: 'One-Shot Part 2/3',
          targetOutput: `Watch ${teacher} One-Shot from ${s2} · ${ch.workaround.ncertFocus}`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: s2,
        },
        {
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'writtenRecall',
          stageLabel: 'Part 3/3 + PYQ Recall',
          targetOutput: `Finish video ${s3} + ${ch.workaround.pyqTarget}`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: s3,
        }
      );
    } else if (diff === 'medium') {
      const mid = Math.round(totalMins * 0.5);
      const s1 = `0:00 – ${formatVideoTimestamp(mid)}`;
      const s2 = `${formatVideoTimestamp(mid)} – ${formatVideoTimestamp(totalMins)}`;
      specs.push(
        {
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'concept',
          stageLabel: 'One-Shot Part 1/2',
          targetOutput: `Watch ${teacher} One-Shot from ${s1} · ${ch.workaround.conceptTip}`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: s1,
        },
        {
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'pyq',
          stageLabel: 'Part 2/2 + PYQs',
          targetOutput: `Finish video ${s2} + ${ch.workaround.pyqTarget}`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: s2,
        }
      );
    } else {
      // Easy chapter (<= 3 hr / 3h10m max)
      const fullSlice = `0:00 – ${formatVideoTimestamp(totalMins)}`;
      const singleSlotFastEasy =
        (subjectId === 'english' ||
          ch.id === 'sst-his-global' ||
          ch.id === 'sst-geo-forest' ||
          ch.id === 'sst-geo-lifelines' ||
          ch.id === 'sst-eco-global') &&
        totalMins <= 125;

      if (singleSlotFastEasy) {
        specs.push({
          subjectId,
          chapterId: ch.id,
          chapterName: ch.name,
          stage: 'concept',
          stageLabel: 'Full One-Shot + Recall',
          targetOutput: `Complete ${teacher} One-Shot (${fullSlice}) + ${ch.workaround.recallDrill}`,
          difficulty: diff,
          recommendedTeacher: teacher,
          videoSliceLabel: fullSlice,
        });
      } else {
        specs.push(
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'concept',
            stageLabel: 'Full One-Shot Video',
            targetOutput: `Complete ${teacher} One-Shot (${fullSlice}) · ${ch.workaround.conceptTip}`,
            difficulty: diff,
            recommendedTeacher: teacher,
            videoSliceLabel: fullSlice,
          },
          {
            subjectId,
            chapterId: ch.id,
            chapterName: ch.name,
            stage: 'pyq',
            stageLabel: 'PYQs & Recall Check',
            targetOutput: `${ch.workaround.pyqTarget} · ${ch.workaround.recallDrill}`,
            difficulty: diff,
            recommendedTeacher: teacher,
          }
        );
      }
    }
  }

  return specs;
}

export function generateInitialSchedule(): ScheduleBlock[] {
  const blocks: ScheduleBlock[] = [];
  let seq = 1;

  const nonComputerSubjects: SubjectId[] = ['maths', 'science', 'sst', 'english', 'kannada'];
  const stageQueues: Record<SubjectId, StageTaskSpec[]> = {
    maths: buildChapterQueueSpecs('maths'),
    science: buildChapterQueueSpecs('science'),
    sst: buildChapterQueueSpecs('sst'),
    english: buildChapterQueueSpecs('english'),
    kannada: buildChapterQueueSpecs('kannada'),
    computer: buildChapterQueueSpecs('computer'),
  };

  const cursors: Record<SubjectId, number> = {
    maths: 0,
    science: 0,
    sst: 0,
    english: 0,
    kannada: 0,
    computer: 0,
  };

  // Revision pool strictly targeting Important (High Weightage) & Lengthy (Hard/Medium) chapters before Jan 31
  const revisionPool = CHAPTERS.filter(
    (c) =>
      c.subjectId !== 'computer' &&
      (c.isHighWeightage || c.difficulty === 'hard' || c.difficulty === 'medium')
  ).sort((a, b) => {
    const scoreA = (a.difficulty === 'hard' ? 2 : 1) + (a.isHighWeightage ? 2 : 0);
    const scoreB = (b.difficulty === 'hard' ? 2 : 1) + (b.isHighWeightage ? 2 : 0);
    return scoreB - scoreA;
  });
  let revCursor = 0;

  const pullRevisionTask = (preferred: SubjectId[]): StageTaskSpec => {
    const subjMatch = revisionPool.find((c, idx) => idx >= revCursor && preferred.includes(c.subjectId));
    const ch =
      subjMatch ??
      revisionPool[revCursor % revisionPool.length] ??
      CHAPTERS[0];
    revCursor++;
    return {
      subjectId: ch.subjectId,
      chapterId: ch.id,
      chapterName: `${ch.name} (Important Revision)`,
      stage: 'writtenRecall',
      stageLabel: 'Lengthy/Important Revision',
      targetOutput: `Deep Revision Pass (${ch.recommendedTeacher}): Re-watch weak timestamps + solve 12 high-weightage PYQs & closed-book recall`,
      difficulty: ch.difficulty,
      recommendedTeacher: ch.recommendedTeacher,
      isRevisionPass: true,
    };
  };

  const pullTask = (preferred: SubjectId[], fallbackPool: SubjectId[]): StageTaskSpec => {
    for (const subj of preferred) {
      if (cursors[subj] < stageQueues[subj].length) {
        return stageQueues[subj][cursors[subj]++];
      }
    }
    for (const subj of fallbackPool) {
      if (cursors[subj] < stageQueues[subj].length) {
        return stageQueues[subj][cursors[subj]++];
      }
    }
    return pullRevisionTask(preferred);
  };

  const allDates = getAllRoadmapDates();

  const englishMicroTopics = [
    '15m Daily Drill: Rewrite 5 past-tense sentences cleanly + 1 unseen paragraph summary',
    '15m Daily Drill: 8 Tenses & Modals gap-fill PYQs + spelling check',
    '15m Daily Drill: Reported Speech conversion (5 dialogues) + error log update',
    '15m Daily Drill: Letter to Editor opening/closing format write-up (80 words)',
    '15m Daily Drill: Analytical Paragraph trend connectors (5 crisp data sentences)',
    '15m Daily Drill: Determiners & Subject-Verb agreement (10 quick MCQs)',
  ];

  const sundayEnglishTopics = [
    'Sunday +1h English Repair: 1 full Discursive Passage (4-step method) + 1 Letter to the Editor (110 words) + Mistake Notebook review',
    'Sunday +1h English Repair: 1 Case-Based Passage + 1 Enquiry/Order Letter + 10 Grammar Error-Correction PYQs',
    'Sunday +1h English Repair: 1 Analytical Paragraph + 1 Unseen Passage + rewrite 8 weak sentences cleanly',
  ];

  let dayIdx = 0;
  let weekChapterIds: string[] = [];

  const recordWeekChapter = (chapterId?: string) => {
    if (chapterId && !weekChapterIds.includes(chapterId)) {
      weekChapterIds.push(chapterId);
    }
  };

  const buildWeeklyTestScope = (preferredSubjects: SubjectId[]): {
    subjectId: SubjectId;
    chapterIds: string[];
    chapterNamesText: string;
  } => {
    const scopeChapters = weekChapterIds
      .map((id) => CHAPTER_MAP[id])
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const matching = scopeChapters.filter((c) => preferredSubjects.includes(c.subjectId));
    const chosen = matching.length > 0 ? matching : scopeChapters;

    if (chosen.length === 0) {
      const fallbackSubj = preferredSubjects[0] ?? 'maths';
      const fallbackChs = CHAPTERS.filter((c) => c.subjectId === fallbackSubj).slice(0, 2);
      return {
        subjectId: fallbackSubj,
        chapterIds: fallbackChs.map((c) => c.id),
        chapterNamesText: fallbackChs.map((c) => c.name).join(', '),
      };
    }

    const primarySubject = chosen[0].subjectId;
    const sameSubject = chosen.filter((c) => c.subjectId === primarySubject).slice(0, 4);
    return {
      subjectId: primarySubject,
      chapterIds: sameSubject.map((c) => c.id),
      chapterNamesText: sameSubject.map((c) => c.name).join(', '),
    };
  };

  for (const dateStr of allDates) {
    const phase = getPhaseForDate(dateStr);
    const saturday = isSaturdayDate(dateStr);
    const sunday = isSundayDate(dateStr);
    const weekNumber = Math.floor(dayIdx / 7) + 1;

    if (phase === 'phase1') {
      // Phase 1 (Dec 14 – Dec 25): 4.5–5h Focused Evenings (18:00 – 23:00)
      if (saturday) {
        const s1 = pullTask(['maths', 'science'], nonComputerSubjects);
        const s2 = pullTask(['science', 'maths'], nonComputerSubjects);
        const s3 = pullTask(['sst', 'kannada', 'english'], nonComputerSubjects);
        recordWeekChapter(s1.chapterId);
        recordWeekChapter(s2.chapterId);
        recordWeekChapter(s3.chapterId);
        const satScope = buildWeeklyTestScope(['maths', 'science']);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '18:00 – 19:20',
            durationMinutes: 80,
            subjectId: s1.subjectId,
            chapterId: s1.chapterId,
            chapterName: s1.chapterName,
            kind: s1.stage,
            stageLabel: s1.stageLabel,
            targetOutput: s1.targetOutput,
            completed: false,
            difficulty: s1.difficulty,
            recommendedTeacher: s1.recommendedTeacher,
            videoSliceLabel: s1.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '19:25 – 20:35',
            durationMinutes: 70,
            subjectId: s2.subjectId,
            chapterId: s2.chapterId,
            chapterName: s2.chapterName,
            kind: s2.stage,
            stageLabel: s2.stageLabel,
            targetOutput: s2.targetOutput,
            completed: false,
            difficulty: s2.difficulty,
            recommendedTeacher: s2.recommendedTeacher,
            videoSliceLabel: s2.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '20:40 – 21:35',
            durationMinutes: 55,
            subjectId: s3.subjectId,
            chapterId: s3.chapterId,
            chapterName: s3.chapterName,
            kind: s3.stage,
            stageLabel: s3.stageLabel,
            targetOutput: s3.targetOutput,
            completed: false,
            difficulty: s3.difficulty,
            recommendedTeacher: s3.recommendedTeacher,
            videoSliceLabel: s3.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '21:40 – 22:45',
            durationMinutes: 65,
            subjectId: satScope.subjectId,
            chapterId: satScope.chapterIds[0],
            chapterName: `Saturday Compulsory AI Test · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test on this week's syllabus: ${satScope.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 1,
            testScopeChapterIds: satScope.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '22:45 – 23:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
      } else if (sunday) {
        const sunScope1 = buildWeeklyTestScope(['science', 'maths']);
        const sunScope2 = buildWeeklyTestScope(['sst', 'english', 'kannada']);
        const revTask = pullRevisionTask(['maths', 'science', 'sst']);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '16:30 – 17:40',
            durationMinutes: 70,
            subjectId: sunScope1.subjectId,
            chapterId: sunScope1.chapterIds[0],
            chapterName: `Sunday Compulsory AI Test #1 · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test (#1 of 2): ${sunScope1.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 1,
            testScopeChapterIds: sunScope1.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '17:50 – 18:50',
            durationMinutes: 60,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Sunday +1h English Repair Session',
            kind: 'sundayEnglish',
            stageLabel: 'Sunday +1h English',
            targetOutput: sundayEnglishTopics[dayIdx % sundayEnglishTopics.length],
            completed: false,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '19:15 – 20:25',
            durationMinutes: 70,
            subjectId: sunScope2.subjectId,
            chapterId: sunScope2.chapterIds[0],
            chapterName: `Sunday Compulsory AI Test #2 · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test (#2 of 2): ${sunScope2.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 2,
            testScopeChapterIds: sunScope2.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '20:45 – 22:40',
            durationMinutes: 115,
            subjectId: revTask.subjectId,
            chapterId: revTask.chapterId,
            chapterName: revTask.chapterName,
            kind: revTask.stage,
            stageLabel: revTask.stageLabel,
            targetOutput: revTask.targetOutput,
            completed: false,
            difficulty: revTask.difficulty,
            recommendedTeacher: revTask.recommendedTeacher,
            isRevisionPass: true,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '22:45 – 23:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
        weekChapterIds = [];
      } else {
        // Phase 1 Regular Weekday (4.5–5h Evenings: 18:00 – 23:00)
        const slot1 = pullTask(
          dayIdx % 2 === 0 ? ['maths', 'science'] : ['science', 'maths'],
          nonComputerSubjects
        );
        const slot2 = pullTask(
          dayIdx % 2 === 0 ? ['science', 'maths'] : ['maths', 'science'],
          nonComputerSubjects
        );
        const slot3 = pullTask(
          dayIdx % 3 === 0
            ? ['sst', 'kannada']
            : dayIdx % 3 === 1
            ? ['kannada', 'english']
            : ['english', 'sst'],
          nonComputerSubjects
        );
        const slot4 = pullTask(
          dayIdx % 2 === 0 ? ['kannada', 'sst', 'english'] : ['sst', 'english', 'kannada'],
          nonComputerSubjects
        );
        recordWeekChapter(slot1.chapterId);
        recordWeekChapter(slot2.chapterId);
        recordWeekChapter(slot3.chapterId);
        recordWeekChapter(slot4.chapterId);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '18:00 – 19:20',
            durationMinutes: 80,
            subjectId: slot1.subjectId,
            chapterId: slot1.chapterId,
            chapterName: slot1.chapterName,
            kind: slot1.stage,
            stageLabel: slot1.stageLabel,
            targetOutput: slot1.targetOutput,
            completed: false,
            difficulty: slot1.difficulty,
            recommendedTeacher: slot1.recommendedTeacher,
            videoSliceLabel: slot1.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '19:30 – 20:50',
            durationMinutes: 80,
            subjectId: slot2.subjectId,
            chapterId: slot2.chapterId,
            chapterName: slot2.chapterName,
            kind: slot2.stage,
            stageLabel: slot2.stageLabel,
            targetOutput: slot2.targetOutput,
            completed: false,
            difficulty: slot2.difficulty,
            recommendedTeacher: slot2.recommendedTeacher,
            videoSliceLabel: slot2.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '21:00 – 22:00',
            durationMinutes: 60,
            subjectId: slot3.subjectId,
            chapterId: slot3.chapterId,
            chapterName: slot3.chapterName,
            kind: slot3.stage,
            stageLabel: slot3.stageLabel,
            targetOutput: slot3.targetOutput,
            completed: false,
            difficulty: slot3.difficulty,
            recommendedTeacher: slot3.recommendedTeacher,
            videoSliceLabel: slot3.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '22:05 – 22:45',
            durationMinutes: 40,
            subjectId: slot4.subjectId,
            chapterId: slot4.chapterId,
            chapterName: slot4.chapterName,
            kind: slot4.stage,
            stageLabel: slot4.stageLabel,
            targetOutput: slot4.targetOutput,
            completed: false,
            difficulty: slot4.difficulty,
            recommendedTeacher: slot4.recommendedTeacher,
            videoSliceLabel: slot4.videoSliceLabel,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '22:45 – 23:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
      }
    } else {
      // Phase 2 (Dec 26 – Jan 31): Home 24/7 -> 8–9 focused hours/day (480–520 mins)
      if (saturday) {
        const m1 = pullTask(['maths', 'science'], nonComputerSubjects);
        const m2 = pullTask(['science', 'maths'], nonComputerSubjects);
        const a1 = pullTask(['sst', 'kannada'], nonComputerSubjects);
        const a2 = pullTask(['kannada', 'english', 'sst'], nonComputerSubjects);
        recordWeekChapter(m1.chapterId);
        recordWeekChapter(m2.chapterId);
        recordWeekChapter(a1.chapterId);
        recordWeekChapter(a2.chapterId);
        const satScope = buildWeeklyTestScope(['maths', 'science']);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '08:00 – 09:45',
            durationMinutes: 105,
            subjectId: m1.subjectId,
            chapterId: m1.chapterId,
            chapterName: m1.chapterName,
            kind: m1.stage,
            stageLabel: m1.stageLabel,
            targetOutput: m1.targetOutput,
            completed: false,
            difficulty: m1.difficulty,
            recommendedTeacher: m1.recommendedTeacher,
            videoSliceLabel: m1.videoSliceLabel,
            isRevisionPass: m1.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '10:00 – 11:45',
            durationMinutes: 105,
            subjectId: m2.subjectId,
            chapterId: m2.chapterId,
            chapterName: m2.chapterName,
            kind: m2.stage,
            stageLabel: m2.stageLabel,
            targetOutput: m2.targetOutput,
            completed: false,
            difficulty: m2.difficulty,
            recommendedTeacher: m2.recommendedTeacher,
            videoSliceLabel: m2.videoSliceLabel,
            isRevisionPass: m2.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '12:00 – 13:20',
            durationMinutes: 80,
            subjectId: a1.subjectId,
            chapterId: a1.chapterId,
            chapterName: a1.chapterName,
            kind: a1.stage,
            stageLabel: a1.stageLabel,
            targetOutput: a1.targetOutput,
            completed: false,
            difficulty: a1.difficulty,
            recommendedTeacher: a1.recommendedTeacher,
            videoSliceLabel: a1.videoSliceLabel,
            isRevisionPass: a1.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '15:00 – 16:45',
            durationMinutes: 105,
            subjectId: a2.subjectId,
            chapterId: a2.chapterId,
            chapterName: a2.chapterName,
            kind: a2.stage,
            stageLabel: a2.stageLabel,
            targetOutput: a2.targetOutput,
            completed: false,
            difficulty: a2.difficulty,
            recommendedTeacher: a2.recommendedTeacher,
            videoSliceLabel: a2.videoSliceLabel,
            isRevisionPass: a2.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '17:30 – 18:45',
            durationMinutes: 75,
            subjectId: satScope.subjectId,
            chapterId: satScope.chapterIds[0],
            chapterName: `Saturday Compulsory AI Test · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test on this week's syllabus: ${satScope.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 1,
            testScopeChapterIds: satScope.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '20:45 – 21:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
      } else if (sunday) {
        const sunScope1 = buildWeeklyTestScope(['maths', 'science']);
        const sunScope2 = buildWeeklyTestScope(['sst', 'english', 'kannada']);
        const revA = pullTask(['maths', 'science'], nonComputerSubjects);
        const revB = pullTask(['sst', 'kannada', 'english'], nonComputerSubjects);
        const revC = pullRevisionTask(['maths', 'science', 'sst']);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '08:30 – 09:45',
            durationMinutes: 75,
            subjectId: sunScope1.subjectId,
            chapterId: sunScope1.chapterIds[0],
            chapterName: `Sunday Compulsory AI Test #1 · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test (#1 of 2): ${sunScope1.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 1,
            testScopeChapterIds: sunScope1.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '10:00 – 11:35',
            durationMinutes: 95,
            subjectId: revA.subjectId,
            chapterId: revA.chapterId,
            chapterName: revA.chapterName,
            kind: revA.stage,
            stageLabel: revA.stageLabel,
            targetOutput: revA.targetOutput,
            completed: false,
            difficulty: revA.difficulty,
            recommendedTeacher: revA.recommendedTeacher,
            videoSliceLabel: revA.videoSliceLabel,
            isRevisionPass: revA.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '11:45 – 13:15',
            durationMinutes: 90,
            subjectId: revB.subjectId,
            chapterId: revB.chapterId,
            chapterName: revB.chapterName,
            kind: revB.stage,
            stageLabel: revB.stageLabel,
            targetOutput: revB.targetOutput,
            completed: false,
            difficulty: revB.difficulty,
            recommendedTeacher: revB.recommendedTeacher,
            videoSliceLabel: revB.videoSliceLabel,
            isRevisionPass: revB.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '15:00 – 16:15',
            durationMinutes: 75,
            subjectId: sunScope2.subjectId,
            chapterId: sunScope2.chapterIds[0],
            chapterName: `Sunday Compulsory AI Test #2 · Week ${weekNumber}`,
            kind: 'mock',
            stageLabel: '40m CBSE Mini-Paper',
            targetOutput: `Live AI 40-mark CBSE pattern test (#2 of 2): ${sunScope2.chapterNamesText}`,
            completed: false,
            weeklyTestNumber: 2,
            testScopeChapterIds: sunScope2.chapterIds,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '16:30 – 17:30',
            durationMinutes: 60,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Sunday +1h English Repair Session',
            kind: 'sundayEnglish',
            stageLabel: 'Sunday +1h English',
            targetOutput: sundayEnglishTopics[dayIdx % sundayEnglishTopics.length],
            completed: false,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '18:00 – 19:30',
            durationMinutes: 90,
            subjectId: revC.subjectId,
            chapterId: revC.chapterId,
            chapterName: revC.chapterName,
            kind: revC.stage,
            stageLabel: revC.stageLabel,
            targetOutput: revC.targetOutput,
            completed: false,
            difficulty: revC.difficulty,
            recommendedTeacher: revC.recommendedTeacher,
            isRevisionPass: true,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '20:45 – 21:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
        weekChapterIds = [];
      } else {
        // Phase 2 Weekday Home Schedule (8h 15m – 8h 45m focused = 495m)
        const morningA = pullTask(['maths', 'science'], nonComputerSubjects);
        const morningB = pullTask(['science', 'maths'], nonComputerSubjects);
        const noonC = pullTask(
          dayIdx % 2 === 0 ? ['sst', 'english'] : ['english', 'sst'],
          nonComputerSubjects
        );
        const afternoonD = pullTask(
          dayIdx % 2 === 0 ? ['kannada', 'sst'] : ['sst', 'kannada'],
          nonComputerSubjects
        );
        const eveningE = pullTask(
          dayIdx % 3 === 0
            ? ['maths', 'science']
            : dayIdx % 3 === 1
            ? ['science', 'sst']
            : ['english', 'kannada', 'maths'],
          nonComputerSubjects
        );
        recordWeekChapter(morningA.chapterId);
        recordWeekChapter(morningB.chapterId);
        recordWeekChapter(noonC.chapterId);
        recordWeekChapter(afternoonD.chapterId);
        recordWeekChapter(eveningE.chapterId);

        blocks.push(
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '08:00 – 09:45',
            durationMinutes: 105,
            subjectId: morningA.subjectId,
            chapterId: morningA.chapterId,
            chapterName: morningA.chapterName,
            kind: morningA.stage,
            stageLabel: morningA.stageLabel,
            targetOutput: morningA.targetOutput,
            completed: false,
            difficulty: morningA.difficulty,
            recommendedTeacher: morningA.recommendedTeacher,
            videoSliceLabel: morningA.videoSliceLabel,
            isRevisionPass: morningA.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '10:00 – 11:45',
            durationMinutes: 105,
            subjectId: morningB.subjectId,
            chapterId: morningB.chapterId,
            chapterName: morningB.chapterName,
            kind: morningB.stage,
            stageLabel: morningB.stageLabel,
            targetOutput: morningB.targetOutput,
            completed: false,
            difficulty: morningB.difficulty,
            recommendedTeacher: morningB.recommendedTeacher,
            videoSliceLabel: morningB.videoSliceLabel,
            isRevisionPass: morningB.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '12:00 – 13:15',
            durationMinutes: 75,
            subjectId: noonC.subjectId,
            chapterId: noonC.chapterId,
            chapterName: noonC.chapterName,
            kind: noonC.stage,
            stageLabel: noonC.stageLabel,
            targetOutput: noonC.targetOutput,
            completed: false,
            difficulty: noonC.difficulty,
            recommendedTeacher: noonC.recommendedTeacher,
            videoSliceLabel: noonC.videoSliceLabel,
            isRevisionPass: noonC.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '15:00 – 16:45',
            durationMinutes: 105,
            subjectId: afternoonD.subjectId,
            chapterId: afternoonD.chapterId,
            chapterName: afternoonD.chapterName,
            kind: afternoonD.stage,
            stageLabel: afternoonD.stageLabel,
            targetOutput: afternoonD.targetOutput,
            completed: false,
            difficulty: afternoonD.difficulty,
            recommendedTeacher: afternoonD.recommendedTeacher,
            videoSliceLabel: afternoonD.videoSliceLabel,
            isRevisionPass: afternoonD.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '17:30 – 19:00',
            durationMinutes: 90,
            subjectId: eveningE.subjectId,
            chapterId: eveningE.chapterId,
            chapterName: eveningE.chapterName,
            kind: eveningE.stage,
            stageLabel: eveningE.stageLabel,
            targetOutput: eveningE.targetOutput,
            completed: false,
            difficulty: eveningE.difficulty,
            recommendedTeacher: eveningE.recommendedTeacher,
            videoSliceLabel: eveningE.videoSliceLabel,
            isRevisionPass: eveningE.isRevisionPass,
          },
          {
            id: `v3-blk-${seq++}`,
            date: dateStr,
            timeSlot: '20:45 – 21:00',
            durationMinutes: 15,
            subjectId: 'english',
            chapterId: 'eng-reading-writing',
            chapterName: 'Daily English Micro-Practice',
            kind: 'englishMicro',
            stageLabel: '15m English Drill',
            targetOutput: englishMicroTopics[dayIdx % englishMicroTopics.length],
            completed: false,
          }
        );
      }
    }

    dayIdx++;
  }

  return blocks;
}

/**
 * Shifts unfinished non-recurring tasks up to `pivotDate` forward into upcoming days
 * within the 7-week Jan 31 roadmap while preserving Sunday +1h English & Daily 15m English drills.
 */
export function rebalanceScheduleForward(
  schedule: ScheduleBlock[],
  pivotDate: string
): { updated: ScheduleBlock[]; shiftedCount: number; targetWindow: string } {
  const toShift: ScheduleBlock[] = [];
  const kept: ScheduleBlock[] = [];

  for (const blk of schedule) {
    const isRecurringEnglish = blk.kind === 'englishMicro' || blk.kind === 'sundayEnglish';
    if (!blk.completed && blk.date <= pivotDate && !isRecurringEnglish) {
      toShift.push(blk);
    } else {
      kept.push(blk);
    }
  }

  if (toShift.length === 0) {
    return { updated: schedule, shiftedCount: 0, targetWindow: pivotDate };
  }

  const allDates = getAllRoadmapDates().filter((d) => d > pivotDate && d <= ROADMAP_END_DATE);
  if (allDates.length === 0) {
    return { updated: schedule, shiftedCount: 0, targetWindow: pivotDate };
  }

  let targetIdx = 0;
  let lastTarget = pivotDate;
  const windowSize = Math.min(7, allDates.length);

  const shiftedBlocks = toShift.map((blk) => {
    const destDate = allDates[targetIdx % windowSize];
    targetIdx++;
    if (destDate > lastTarget) lastTarget = destDate;

    return {
      ...blk,
      date: destDate,
      timeSlot: 'Extra Study Clock',
      shiftedFrom: blk.shiftedFrom ?? blk.date,
    };
  });

  const merged = [...kept, ...shiftedBlocks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.timeSlot.localeCompare(b.timeSlot);
  });

  return {
    updated: merged,
    shiftedCount: shiftedBlocks.length,
    targetWindow: lastTarget,
  };
}
