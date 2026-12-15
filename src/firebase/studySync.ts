import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CHAPTERS, SUBJECTS } from '../data/curriculum';
import { WRITING_TEMPLATES } from '../data/seedData';
import {
  AppState,
  ChapterProgress,
  EnglishMistakeEntry,
  MockTestEntry,
  ScheduleBlock,
  SubjectId,
  WorkaroundStage,
} from '../types/study';
import { generateInitialSchedule, ROADMAP_END_DATE, ROADMAP_START_DATE } from '../utils/scheduleGenerator';
import { db } from './config';
import { handleFirestoreError, OperationType } from './firestoreErrors';

interface ShiftedBlockDelta {
  date: string;
  timeSlot: string;
  shiftedFrom: string;
}

export interface CloudStudyStateDoc {
  uid: string;
  theme: 'dark' | 'light' | 'obsidian' | 'emerald' | 'amber';
  activeDate: string;
  rebalanceCount: number;
  lastRebalanceSummary: string;
  chapterProgress: Record<string, ChapterProgress>;
  completedBlockIds: Record<string, boolean>;
  shiftedBlocks: Record<string, ShiftedBlockDelta>;
  completedDates: Record<string, boolean>;
  focusMinutesByDate: Record<string, number>;
  englishPassage: {
    passageSteps: boolean[];
    passageTopic: string;
    passageSummaryLines: string;
    passageAnswersDraft: string;
  };
  writingDrafts: {
    editor: string;
    enquiry: string;
    analytical: string;
  };
  createdAt?: unknown;
  updatedAt?: unknown;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

export function buildStudyStateFields(uid: string, state: AppState) {
  // Store modified chapters + subject mock video links (staying <= 80 keys per Firestore rules)
  const chapterKeys = [
    ...CHAPTERS.map((c) => c.id),
    ...SUBJECTS.map((s) => `mock-video-${s.id}`),
  ];
  const compactChapters: Record<string, ChapterProgress> = {};
  for (const key of chapterKeys) {
    const p = state.chapterProgress[key];
    if (!p) continue;
    const hasStage =
      p.stages.concept || p.stages.pyq || p.stages.ncertScan || p.stages.writtenRecall;
    const cleanNotes = clampStr(p.notes, 2000);
    const cleanVideo = clampStr(p.videoUrl ?? '', 300);
    if (hasStage || cleanNotes.trim().length > 0 || cleanVideo.trim().length > 0) {
      compactChapters[key] = {
        stages: {
          concept: Boolean(p.stages.concept),
          pyq: Boolean(p.stages.pyq),
          ncertScan: Boolean(p.stages.ncertScan),
          writtenRecall: Boolean(p.stages.writtenRecall),
        },
        notes: cleanNotes,
        ...(cleanVideo ? { videoUrl: cleanVideo } : {}),
      };
    }
  }

  const completedBlockIds: Record<string, boolean> = {};
  const shiftedBlocks: Record<string, ShiftedBlockDelta> = {};
  for (const blk of state.schedule) {
    if (blk.completed) completedBlockIds[blk.id] = true;
    if (blk.shiftedFrom) {
      shiftedBlocks[blk.id] = {
        date: blk.date,
        timeSlot: blk.timeSlot,
        shiftedFrom: blk.shiftedFrom,
      };
    }
  }

  const completedDates: Record<string, boolean> = {};
  for (const d of state.completedDates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) completedDates[d] = true;
  }

  const focusMinutesByDate: Record<string, number> = {};
  for (const [d, mins] of Object.entries(state.focusMinutesByDate)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && typeof mins === 'number' && mins >= 0) {
      focusMinutesByDate[d] = Math.round(mins);
    }
  }

  const steps = [0, 1, 2, 3].map((i) => Boolean(state.englishLab.passageSteps[i]));

  return {
    uid,
    theme: state.theme === 'light' ? 'light' : 'dark',
    activeDate: /^\d{4}-\d{2}-\d{2}$/.test(state.activeDate)
      ? state.activeDate
      : '2026-12-14',
    rebalanceCount: Math.max(0, Math.min(10000, Math.round(state.rebalanceCount || 0))),
    lastRebalanceSummary: clampStr(state.lastRebalanceSummary ?? '', 240),
    chapterProgress: compactChapters,
    completedBlockIds,
    shiftedBlocks,
    completedDates,
    focusMinutesByDate,
    englishPassage: {
      passageSteps: steps,
      passageTopic: clampStr(state.englishLab.passageTopic, 200),
      passageSummaryLines: clampStr(state.englishLab.passageSummaryLines, 4000),
      passageAnswersDraft: clampStr(state.englishLab.passageAnswersDraft, 6000),
    },
    writingDrafts: {
      editor: clampStr(
        state.englishLab.writingDrafts.editor ?? WRITING_TEMPLATES.editor.starterTemplate,
        5000
      ),
      enquiry: clampStr(
        state.englishLab.writingDrafts.enquiry ?? WRITING_TEMPLATES.enquiry.starterTemplate,
        5000
      ),
      analytical: clampStr(
        state.englishLab.writingDrafts.analytical ??
          WRITING_TEMPLATES.analytical.starterTemplate,
        5000
      ),
    },
  };
}

export function hasMeaningfulLocalWork(state: AppState): boolean {
  const anyStage = Object.values(state.chapterProgress).some(
    (p) =>
      p.stages.concept ||
      p.stages.pyq ||
      p.stages.ncertScan ||
      p.stages.writtenRecall ||
      p.notes.trim().length > 0 ||
      Boolean(p.videoUrl && p.videoUrl.trim().length > 0)
  );
  if (anyStage) return true;
  if (state.schedule.some((b) => b.completed || b.shiftedFrom)) return true;
  if (Object.values(state.focusMinutesByDate).some((m) => m > 0)) return true;
  if (state.englishLab.passageSteps.some(Boolean)) return true;
  if (state.englishLab.passageSummaryLines.trim().length > 0) return true;
  if (state.englishLab.passageAnswersDraft.trim().length > 0) return true;
  return false;
}

export function hydrateAppStateFromCloud(
  baseLocal: AppState,
  cloudDoc: CloudStudyStateDoc,
  cloudMistakes: EnglishMistakeEntry[],
  cloudMocks: MockTestEntry[],
  mergeUnsyncedLocal: boolean
): AppState {
  const freshSchedule = generateInitialSchedule();

  const mergedChapters: Record<string, ChapterProgress> = {};
  const allChapterKeys = [
    ...CHAPTERS.map((c) => c.id),
    ...SUBJECTS.map((s) => `mock-video-${s.id}`),
  ];
  for (const key of allChapterKeys) {
    const cloudCh = cloudDoc.chapterProgress?.[key];
    const localCh = baseLocal.chapterProgress[key];
    const stages: Record<WorkaroundStage, boolean> = {
      concept: Boolean(cloudCh?.stages?.concept) || (mergeUnsyncedLocal && Boolean(localCh?.stages?.concept)),
      pyq: Boolean(cloudCh?.stages?.pyq) || (mergeUnsyncedLocal && Boolean(localCh?.stages?.pyq)),
      ncertScan:
        Boolean(cloudCh?.stages?.ncertScan) ||
        (mergeUnsyncedLocal && Boolean(localCh?.stages?.ncertScan)),
      writtenRecall:
        Boolean(cloudCh?.stages?.writtenRecall) ||
        (mergeUnsyncedLocal && Boolean(localCh?.stages?.writtenRecall)),
    };

    const cloudNote = cloudCh?.notes ?? '';
    const localNote = mergeUnsyncedLocal ? localCh?.notes ?? '' : '';
    let notes = cloudNote;
    if (localNote && !cloudNote) {
      notes = localNote;
    } else if (localNote && cloudNote && localNote !== cloudNote) {
      notes = `${cloudNote}\n\n[Local note]: ${localNote}`.slice(0, 2000);
    }

    const cloudVideo = cloudCh?.videoUrl ?? '';
    const localVideo = mergeUnsyncedLocal ? localCh?.videoUrl ?? '' : '';
    const videoUrl = localVideo || cloudVideo || '';

    if (key.startsWith('mock-video-') && !videoUrl && !notes) {
      continue;
    }

    mergedChapters[key] = {
      stages,
      notes,
      ...(videoUrl ? { videoUrl } : {}),
    };
  }

  const localCompletedSet = new Set(
    mergeUnsyncedLocal
      ? baseLocal.schedule.filter((b) => b.completed).map((b) => b.id)
      : []
  );
  const localShiftedMap = new Map<string, ScheduleBlock>();
  if (mergeUnsyncedLocal) {
    for (const blk of baseLocal.schedule) {
      if (blk.shiftedFrom) localShiftedMap.set(blk.id, blk);
    }
  }

  const mergedSchedule = freshSchedule
    .map((blk) => {
      const stageCompleted =
        Boolean(
          blk.chapterId &&
            !blk.isRevisionPass &&
            (blk.kind === 'concept' ||
              blk.kind === 'ncertScan' ||
              blk.kind === 'pyq' ||
              blk.kind === 'writtenRecall') &&
            mergedChapters[blk.chapterId]?.stages?.[blk.kind]
        );
      const completed =
        Boolean(cloudDoc.completedBlockIds?.[blk.id]) ||
        localCompletedSet.has(blk.id) ||
        stageCompleted;
      const cloudShift = cloudDoc.shiftedBlocks?.[blk.id];
      const localShift = localShiftedMap.get(blk.id);
      if (cloudShift) {
        return {
          ...blk,
          completed,
          date: cloudShift.date,
          timeSlot: cloudShift.timeSlot,
          shiftedFrom: cloudShift.shiftedFrom,
        };
      }
      if (localShift) {
        return {
          ...blk,
          completed,
          date: localShift.date,
          timeSlot: localShift.timeSlot,
          shiftedFrom: localShift.shiftedFrom,
        };
      }
      return { ...blk, completed };
    })
    .sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : a.timeSlot.localeCompare(b.timeSlot)
    );

  const dateSet = new Set<string>(Object.keys(cloudDoc.completedDates ?? {}));
  if (mergeUnsyncedLocal) {
    for (const d of baseLocal.completedDates) dateSet.add(d);
  }

  const mergedFocus: Record<string, number> = { ...(cloudDoc.focusMinutesByDate ?? {}) };
  if (mergeUnsyncedLocal) {
    for (const [d, mins] of Object.entries(baseLocal.focusMinutesByDate)) {
      mergedFocus[d] = Math.max(mergedFocus[d] ?? 0, mins);
    }
  }

  // Combine mistakes & mockTests cleanly without dropping local-only additions
  const mistakeMap = new Map<string, EnglishMistakeEntry>();
  for (const m of cloudMistakes) mistakeMap.set(m.id, m);
  if (mergeUnsyncedLocal) {
    for (const m of baseLocal.englishLab.mistakes) {
      if (!mistakeMap.has(m.id)) mistakeMap.set(m.id, m);
    }
  }

  const mockMap = new Map<string, MockTestEntry>();
  for (const mk of cloudMocks) mockMap.set(mk.id, mk);
  if (mergeUnsyncedLocal) {
    for (const mk of baseLocal.mockTests) {
      if (!mockMap.has(mk.id)) mockMap.set(mk.id, mk);
    }
  }

  return {
    ...baseLocal,
    theme: cloudDoc.theme ?? baseLocal.theme,
    activeDate: (() => {
      const candidate = cloudDoc.activeDate ?? baseLocal.activeDate;
      if (candidate < ROADMAP_START_DATE) return ROADMAP_START_DATE;
      if (candidate > ROADMAP_END_DATE) return ROADMAP_END_DATE;
      return candidate;
    })(),
    rebalanceCount: Math.max(
      cloudDoc.rebalanceCount ?? 0,
      mergeUnsyncedLocal ? baseLocal.rebalanceCount : 0
    ),
    lastRebalanceSummary:
      cloudDoc.lastRebalanceSummary || baseLocal.lastRebalanceSummary || null,
    chapterProgress: mergedChapters,
    schedule: mergedSchedule,
    completedDates: Array.from(dateSet).sort(),
    focusMinutesByDate: mergedFocus,
    englishLab: {
      passageSteps: cloudDoc.englishPassage?.passageSteps ?? baseLocal.englishLab.passageSteps,
      passageTopic:
        cloudDoc.englishPassage?.passageTopic ?? baseLocal.englishLab.passageTopic,
      passageSummaryLines:
        (mergeUnsyncedLocal && baseLocal.englishLab.passageSummaryLines) ||
        cloudDoc.englishPassage?.passageSummaryLines ||
        '',
      passageAnswersDraft:
        (mergeUnsyncedLocal && baseLocal.englishLab.passageAnswersDraft) ||
        cloudDoc.englishPassage?.passageAnswersDraft ||
        '',
      writingDrafts: {
        editor:
          cloudDoc.writingDrafts?.editor ?? baseLocal.englishLab.writingDrafts.editor,
        enquiry:
          cloudDoc.writingDrafts?.enquiry ?? baseLocal.englishLab.writingDrafts.enquiry,
        analytical:
          cloudDoc.writingDrafts?.analytical ??
          baseLocal.englishLab.writingDrafts.analytical,
      },
      mistakes: Array.from(mistakeMap.values()),
    },
    mockTests: Array.from(mockMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    ),
  };
}

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(ref);
    const payload = {
      uid: user.uid,
      email: clampStr(user.email ?? 'student@example.com', 320),
      displayName: clampStr(user.displayName ?? 'CBSE Class 10 Student', 120),
      photoURL: clampStr(user.photoURL ?? '', 500),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserCloudData(uid: string): Promise<{
  studyState: CloudStudyStateDoc | null;
  mistakes: EnglishMistakeEntry[];
  mockTests: MockTestEntry[];
}> {
  const statePath = `users/${uid}/studyState/main`;
  let studyState: CloudStudyStateDoc | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'studyState', 'main'));
    if (snap.exists()) {
      studyState = snap.data() as CloudStudyStateDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, statePath);
  }

  const mistakesPath = `users/${uid}/mistakes`;
  const mistakes: EnglishMistakeEntry[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'mistakes'),
      where('uid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      mistakes.push({
        id: d.id,
        category: data.category,
        wrongSentence: data.wrongSentence,
        cleanSentence: data.cleanSentence,
        ruleNote: data.ruleNote,
        createdAt: data.createdDate,
      });
    });
    mistakes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, mistakesPath);
  }

  const mocksPath = `users/${uid}/mockTests`;
  const mockTests: MockTestEntry[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'mockTests'),
      where('uid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      mockTests.push({
        id: d.id,
        subjectId: data.subjectId as SubjectId,
        paperTitle: data.paperTitle,
        date: data.date,
        score: data.score,
        maxMarks: data.maxMarks,
        lostMarks: Array.isArray(data.lostMarks) ? data.lostMarks : [],
      });
    });
    mockTests.sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, mocksPath);
  }

  return { studyState, mistakes, mockTests };
}

export async function saveStudyStateToCloud(
  uid: string,
  state: AppState,
  cloudDocExists: boolean
): Promise<void> {
  const path = `users/${uid}/studyState/main`;
  const ref = doc(db, 'users', uid, 'studyState', 'main');
  const fields = buildStudyStateFields(uid, state);
  try {
    if (!cloudDocExists) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { uid: _omitUid, ...updatableFields } = fields;
      void _omitUid;
      await updateDoc(ref, {
        ...updatableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedInitialSubcollectionsInCloud(
  uid: string,
  mistakes: EnglishMistakeEntry[],
  mockTests: MockTestEntry[]
): Promise<void> {
  const batch = writeBatch(db);
  for (const m of mistakes.slice(0, 20)) {
    const id = sanitizeId(m.id);
    const ref = doc(db, 'users', uid, 'mistakes', id);
    batch.set(ref, {
      uid,
      category: m.category,
      wrongSentence: clampStr(m.wrongSentence, 600, 'Sentence'),
      cleanSentence: clampStr(m.cleanSentence, 600, 'Clean sentence'),
      ruleNote: clampStr(m.ruleNote, 400),
      createdDate: /^\d{4}-\d{2}-\d{2}$/.test(m.createdAt) ? m.createdAt : '2026-12-13',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  for (const mk of mockTests.slice(0, 20)) {
    const id = sanitizeId(mk.id);
    const ref = doc(db, 'users', uid, 'mockTests', id);
    batch.set(ref, {
      uid,
      subjectId: mk.subjectId,
      paperTitle: clampStr(mk.paperTitle, 180, 'Sample Paper'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(mk.date) ? mk.date : '2026-12-13',
      score: Math.max(0, Math.min(mk.maxMarks, Number(mk.score) || 0)),
      maxMarks: mk.maxMarks === 50 ? 50 : 80,
      lostMarks: mk.lostMarks.slice(0, 30).map((lm) => ({
        id: sanitizeId(lm.id),
        chapterId: clampStr(lm.chapterId, 64),
        marksLost: Math.max(0, Math.min(80, Number(lm.marksLost) || 0)),
        reason: lm.reason,
        note: clampStr(lm.note, 300),
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/batchSeed`);
  }
}

export async function createMistakeInCloud(
  uid: string,
  entry: EnglishMistakeEntry
): Promise<void> {
  const id = sanitizeId(entry.id);
  const path = `users/${uid}/mistakes/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'mistakes', id), {
      uid,
      category: entry.category,
      wrongSentence: clampStr(entry.wrongSentence, 600, 'Sentence'),
      cleanSentence: clampStr(entry.cleanSentence, 600, 'Clean sentence'),
      ruleNote: clampStr(entry.ruleNote, 400),
      createdDate: /^\d{4}-\d{2}-\d{2}$/.test(entry.createdAt)
        ? entry.createdAt
        : '2026-12-13',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMistakeInCloud(uid: string, id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `users/${uid}/mistakes/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mistakes', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createMockInCloud(
  uid: string,
  entry: MockTestEntry
): Promise<void> {
  const id = sanitizeId(entry.id);
  const path = `users/${uid}/mockTests/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'mockTests', id), {
      uid,
      subjectId: entry.subjectId,
      paperTitle: clampStr(entry.paperTitle, 180, 'Sample Paper'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : '2026-12-13',
      score: Math.max(0, Math.min(entry.maxMarks, Number(entry.score) || 0)),
      maxMarks: entry.maxMarks === 50 ? 50 : 80,
      lostMarks: entry.lostMarks.slice(0, 30).map((lm) => ({
        id: sanitizeId(lm.id),
        chapterId: clampStr(lm.chapterId, 64),
        marksLost: Math.max(0, Math.min(80, Number(lm.marksLost) || 0)),
        reason: lm.reason,
        note: clampStr(lm.note, 300),
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMockInCloud(uid: string, id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `users/${uid}/mockTests/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mockTests', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
