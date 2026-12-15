import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { CHAPTERS, CHAPTER_MAP, STAGE_ORDER, SUBJECT_MAP } from '../data/curriculum';
import {
  INITIAL_MISTAKES,
  INITIAL_MOCK_TESTS,
  WRITING_TEMPLATES,
} from '../data/seedData';
import { auth, googleProvider } from '../firebase/config';
import {
  createMistakeInCloud,
  createMockInCloud,
  deleteMistakeInCloud,
  deleteMockInCloud,
  fetchUserCloudData,
  hasMeaningfulLocalWork,
  hydrateAppStateFromCloud,
  saveStudyStateToCloud,
  seedInitialSubcollectionsInCloud,
  upsertUserProfile,
} from '../firebase/studySync';
import { fetchAiNotesFromCloud, saveAiNotesToCloud } from '../firebase/aiNotesSync';
import {
  AI_NOTES_UPDATED_EVENT,
  exportAiNotesSyncPayload,
} from '../utils/aiChapterNotes';
import {
  AppState,
  AuraPresetId,
  ChapterProgress,
  EffectLevel,
  EnglishCustomLesson,
  EnglishGrammarPillar,
  EnglishMistakeEntry,
  EnglishStudyProfile,
  ExamSessionConfig,
  MentorPlannedBlock,
  MockTestEntry,
  PomodoroPhase,
  PomodoroSettings,
  ScheduleBlock,
  ScheduleUndoSnapshot,
  SmartRepairItem,
  SoundPackId,
  SubjectId,
  ThemeId,
  TimerClockType,
  WorkaroundStage,
  WritingTemplateKey,
  WrongQuestionEntry,
} from '../types/study';
import { findBestMatchingChapter } from '../utils/chapterMatcher';
import {
  addDays,
  generateInitialSchedule,
  PHASE1_END_DATE,
  rebalanceScheduleForward,
  ROADMAP_END_DATE,
  ROADMAP_START_DATE,
} from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import {
  isLightTheme,
  normalizeThemeId,
  resolveEffectiveAura,
} from '../utils/themePresets';

const STORAGE_KEY = 'cbse10_command_center_v1';
const PENDING_SYNC_KEY = 'cbse10_pending_sync_v1';
const POMODORO_SETTINGS_KEY = 'cbse10_pomodoro_settings_v1';
const WRONG_VAULT_KEY = 'cbse10_wrong_vault_v1';
const ENGLISH_PROFILE_KEY = 'cbse10_english_profile_v1';
const BROWSER_ALERTS_KEY = 'cbse10_browser_alerts_v1';
const DISMISSED_REPAIRS_KEY = 'cbse10_dismissed_repairs_v1';
const THEME_STORAGE_KEY = 'cbse10_theme_v1';
const AURA_STORAGE_KEY = 'cbse10_aura_preset_v1';
const EFFECT_STORAGE_KEY = 'cbse10_effect_level_v1';
const MENTOR_GOALS_STORAGE_KEY = 'cbse10_mentor_goals_v1';

const VALID_THEMES: ThemeId[] = ['grok', 'claude', 'gemini', 'liquid'];
const VALID_AURAS: AuraPresetId[] = ['none', 'sapphire', 'teal', 'amber', 'violet', 'subject'];
const VALID_EFFECTS: EffectLevel[] = ['luminous', 'balanced', 'minimal'];

function loadSavedTheme(fallback?: unknown): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    const normalized = normalizeThemeId(stored);
    if (normalized) return normalized;
  } catch {
    // Ignore storage read issues
  }
  return normalizeThemeId(fallback) ?? 'grok';
}

function loadSavedAuraPreset(): AuraPresetId {
  try {
    const stored = localStorage.getItem(AURA_STORAGE_KEY);
    if (stored && VALID_AURAS.includes(stored as AuraPresetId)) {
      return stored as AuraPresetId;
    }
  } catch {
    // Ignore storage read issues
  }
  return 'none';
}

function loadSavedEffectLevel(): EffectLevel {
  try {
    const stored = localStorage.getItem(EFFECT_STORAGE_KEY);
    if (stored && VALID_EFFECTS.includes(stored as EffectLevel)) {
      return stored as EffectLevel;
    }
  } catch {
    // Ignore storage read issues
  }
  return 'luminous';
}

const DEFAULT_ENGLISH_PROFILE: EnglishStudyProfile = {
  diagnosticTakenAt: null,
  diagnosticScore: null,
  diagnosticMax: null,
  pillarScores: {
    tenses: { correct: 0, total: 0 },
    modals: { correct: 0, total: 0 },
    determiners: { correct: 0, total: 0 },
    concord: { correct: 0, total: 0 },
    reported: { correct: 0, total: 0 },
  },
  completedLessonIds: [],
  customLessons: [],
};

function loadWrongVault(): WrongQuestionEntry[] {
  try {
    const raw = localStorage.getItem(WRONG_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 120) : [];
  } catch {
    return [];
  }
}

function loadEnglishProfile(): EnglishStudyProfile {
  try {
    const raw = localStorage.getItem(ENGLISH_PROFILE_KEY);
    if (!raw) return DEFAULT_ENGLISH_PROFILE;
    const parsed = JSON.parse(raw) as Partial<EnglishStudyProfile>;
    return {
      ...DEFAULT_ENGLISH_PROFILE,
      ...parsed,
      pillarScores: {
        ...DEFAULT_ENGLISH_PROFILE.pillarScores,
        ...(parsed.pillarScores ?? {}),
      },
      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? parsed.completedLessonIds
        : [],
      customLessons: Array.isArray(parsed.customLessons)
        ? parsed.customLessons
        : [],
    };
  } catch {
    return DEFAULT_ENGLISH_PROFILE;
  }
}

function loadBrowserAlertsEnabled(): boolean {
  try {
    return localStorage.getItem(BROWSER_ALERTS_KEY) === '1';
  } catch {
    return false;
  }
}

function loadDismissedRepairs(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_REPAIRS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadPomodoroSettings(): PomodoroSettings {
  try {
    const raw = localStorage.getItem(POMODORO_SETTINGS_KEY);
    if (!raw) return { focusMinutes: 25, breakMinutes: 5 };
    const parsed = JSON.parse(raw);
    const focus = Math.max(10, Math.min(90, Number(parsed?.focusMinutes) || 25));
    const brk = Math.max(3, Math.min(30, Number(parsed?.breakMinutes) || 5));
    return { focusMinutes: focus, breakMinutes: brk };
  } catch {
    return { focusMinutes: 25, breakMinutes: 5 };
  }
}

export type CloudSyncStatus =
  | 'local'
  | 'hydrating'
  | 'saving'
  | 'synced'
  | 'error';

export function getInitialActiveDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  if (today >= ROADMAP_START_DATE && today <= ROADMAP_END_DATE) {
    return today;
  }
  return ROADMAP_START_DATE;
}

function buildInitialChapterProgress(): Record<string, ChapterProgress> {
  const map: Record<string, ChapterProgress> = {};
  for (const ch of CHAPTERS) {
    map[ch.id] = {
      stages: {
        concept: false,
        pyq: false,
        ncertScan: false,
        writtenRecall: false,
      },
      notes: '',
    };
  }
  return map;
}

export function createInitialState(): AppState {
  return {
    version: 1,
    theme: 'grok',
    activeDate: getInitialActiveDate(),
    chapterProgress: buildInitialChapterProgress(),
    schedule: generateInitialSchedule(),
    rebalanceCount: 0,
    lastRebalanceSummary: null,
    completedDates: [],
    focusMinutesByDate: {},
    englishLab: {
      passageSteps: [false, false, false, false],
      passageTopic: 'Discursive Passage Practice (4-Step Method)',
      passageSummaryLines: '',
      passageAnswersDraft: '',
      writingDrafts: {
        editor: WRITING_TEMPLATES.editor.starterTemplate,
        enquiry: WRITING_TEMPLATES.enquiry.starterTemplate,
        analytical: WRITING_TEMPLATES.analytical.starterTemplate,
      },
      mistakes: INITIAL_MISTAKES,
    },
    mockTests: INITIAL_MOCK_TESTS,
  };
}

function upgradeScheduleIfNeeded(
  existingSchedule: ScheduleBlock[] | undefined,
  freshSchedule: ScheduleBlock[],
  chapterProgress: Record<string, ChapterProgress>
): ScheduleBlock[] {
  if (
    Array.isArray(existingSchedule) &&
    existingSchedule.length > 0 &&
    String(existingSchedule[0]?.id || '').startsWith('v3-blk-')
  ) {
    return existingSchedule;
  }

  const prevCompletedKeys = new Set<string>();
  if (Array.isArray(existingSchedule)) {
    for (const oldBlk of existingSchedule) {
      if (oldBlk.completed && oldBlk.chapterId) {
        prevCompletedKeys.add(`${oldBlk.chapterId}:${oldBlk.kind}:${Boolean(oldBlk.isRevisionPass)}`);
      }
    }
  }

  return freshSchedule.map((blk) => {
    if (!blk.chapterId) return blk;
    const key = `${blk.chapterId}:${blk.kind}:${Boolean(blk.isRevisionPass)}`;
    if (prevCompletedKeys.has(key)) {
      return { ...blk, completed: true };
    }
    const prog = chapterProgress[blk.chapterId];
    if (!prog) return blk;
    const isStageCompleted =
      (blk.kind === 'concept' ||
        blk.kind === 'ncertScan' ||
        blk.kind === 'pyq' ||
        blk.kind === 'writtenRecall') &&
      !blk.isRevisionPass &&
      Boolean(prog.stages?.[blk.kind]);
    const allStagesDone = STAGE_ORDER.every((st) => Boolean(prog.stages?.[st]));
    return isStageCompleted || allStagesDone ? { ...blk, completed: true } : blk;
  });
}

function loadCustomMentorGoals(): ScheduleBlock[] {
  try {
    const raw = localStorage.getItem(MENTOR_GOALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ScheduleBlock[]).map((b) => {
      const matched = findBestMatchingChapter(
        b.chapterId || b.chapterName || b.targetOutput,
        b.subjectId
      );
      const isBadTitle = !b.chapterName || /^apply mentor fix$/i.test(b.chapterName.trim());
      const cleanName = isBadTitle
        ? matched?.name || `${SUBJECT_MAP[b.subjectId]?.name ?? 'CBSE'} Focused Sprint`
        : b.chapterName;
      const cleanTarget =
        !b.targetOutput || /^apply mentor fix$/i.test(b.targetOutput.trim())
          ? cleanName
          : b.targetOutput;
      return {
        ...b,
        subjectId: matched?.subjectId ?? b.subjectId,
        chapterId: b.chapterId ?? matched?.id,
        chapterName: cleanName,
        targetOutput: cleanTarget,
        recommendedTeacher: b.recommendedTeacher ?? matched?.recommendedTeacher,
        difficulty: b.difficulty ?? matched?.difficulty,
      };
    });
  } catch {
    return [];
  }
}

function saveCustomMentorGoals(schedule: ScheduleBlock[]) {
  try {
    const customOnly = schedule.filter((b) => b.id.startsWith('mentor-goal-')).slice(0, 80);
    localStorage.setItem(MENTOR_GOALS_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore storage issues
  }
}

function mergeCustomMentorGoals(schedule: ScheduleBlock[]): ScheduleBlock[] {
  const savedCustom = loadCustomMentorGoals();
  if (savedCustom.length === 0) return schedule;
  const existingIds = new Set(schedule.map((b) => b.id));
  const missing = savedCustom.filter((b) => !existingIds.has(b.id));
  return missing.length > 0 ? [...schedule, ...missing] : schedule;
}

function loadSavedState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialState();
      return { ...fresh, schedule: mergeCustomMentorGoals(fresh.schedule) };
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const fresh = createInitialState();
    const mergedProgress: Record<string, ChapterProgress> = {
      ...fresh.chapterProgress,
      ...(parsed.chapterProgress ?? {}),
    };
    const upgraded = upgradeScheduleIfNeeded(parsed.schedule, fresh.schedule, mergedProgress);
    return {
      ...fresh,
      ...parsed,
      version: 2,
      theme: loadSavedTheme(parsed.theme ?? fresh.theme),
      // Always boot onto real current calendar date (clamped to roadmap)
      activeDate: fresh.activeDate,
      chapterProgress: mergedProgress,
      englishLab: {
        ...fresh.englishLab,
        ...(parsed.englishLab ?? {}),
        writingDrafts: {
          ...fresh.englishLab.writingDrafts,
          ...(parsed.englishLab?.writingDrafts ?? {}),
        },
      },
      schedule: mergeCustomMentorGoals(upgraded),
      mockTests: Array.isArray(parsed.mockTests)
        ? parsed.mockTests
        : fresh.mockTests,
    };
  } catch {
    return createInitialState();
  }
}

function markPendingLocalSync(pending: boolean) {
  try {
    if (pending) {
      localStorage.setItem(PENDING_SYNC_KEY, '1');
    } else {
      localStorage.removeItem(PENDING_SYNC_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export interface WeakChapterSummary {
  chapterId: string;
  chapterName: string;
  subjectId: SubjectId;
  totalMarksLost: number;
  conceptGapMarks: number;
  sillyMistakeMarks: number;
  englishFramingMarks: number;
  primaryReason: 'Concept Gap' | 'Silly Mistake' | 'English Framing';
  latestNote: string;
}

interface StudyContextValue {
  state: AppState;
  authReady: boolean;
  user: User | null;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  lastSyncedTime: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  syncNow: () => Promise<void>;
  setTheme: (theme: ThemeId) => void;
  toggleTheme: () => void;
  auraPreset: AuraPresetId;
  setAuraPreset: (preset: AuraPresetId) => void;
  effectLevel: EffectLevel;
  setEffectLevel: (level: EffectLevel) => void;
  soundPack: SoundPackId;
  setSoundPack: (pack: SoundPackId) => void;
  activeAuraSubject: SubjectId | null;
  setActiveAuraSubject: (subj: SubjectId | null) => void;
  soundMuted: boolean;
  toggleSoundMute: () => void;
  browserAlertsEnabled: boolean;
  toggleBrowserAlerts: () => Promise<boolean>;
  realTodayDate: string;
  isDateSyncedToToday: boolean;
  syncDateToToday: () => void;
  setActiveDate: (dateStr: string) => void;
  toggleScheduleBlock: (blockId: string, syncChapterStage?: boolean) => void;
  toggleChapterStage: (chapterId: string, stage: WorkaroundStage) => void;
  updateChapterNotes: (chapterId: string, notes: string) => void;
  updateChapterVideoUrl: (chapterId: string, videoUrl: string) => void;
  timer: {
    clockType: TimerClockType;
    pomodoroPhase: PomodoroPhase;
    pomodoroSettings: PomodoroSettings;
    secondsLeft: number;
    totalSeconds: number;
    elapsedSeconds: number;
    sessionActive: boolean;
    isRunning: boolean;
    linkedTaskId: string | null;
    notice: string | null;
  };
  selectTimerClockType: (clockType: TimerClockType) => void;
  updatePomodoroSettings: (next: PomodoroSettings) => void;
  switchPomodoroPhase: (phase: PomodoroPhase) => void;
  linkTaskToTimer: (task: ScheduleBlock | null, autoStart?: boolean) => void;
  toggleTimerRun: () => void;
  resetTimerSession: () => void;
  completeTimerSession: () => void;
  isAttemptingTest: boolean;
  setAttemptingTest: (val: boolean) => void;
  activeExamSession: ExamSessionConfig | null;
  startExamSession: (config: ExamSessionConfig) => void;
  exitExamSession: () => void;
  isPlayingVideo: boolean;
  setPlayingVideo: (val: boolean) => void;
  timerCardInView: boolean;
  setTimerCardInView: (val: boolean) => void;
  rebalancePlan: (dateStr?: string) => {
    shiftedCount: number;
    targetWindow: string;
  };
  rebuildRoadmapSchedule: () => void;
  addCustomGoalBlock: (params: {
    subjectId: SubjectId;
    chapterId?: string;
    title: string;
    durationMinutes: number;
    timeSlot: string;
    date?: string;
    stageLabel?: string;
    targetOutput?: string;
    videoSliceLabel?: string;
    breakAfterMinutes?: number;
  }) => ScheduleBlock;
  applyBalancedMentorBlocks: (
    blocks: MentorPlannedBlock[],
    defaultDate?: string
  ) => ScheduleBlock[];
  replaceMultiDaySchedule: (
    blocks: MentorPlannedBlock[],
    params?: {
      targetDates?: string[];
      dateRangeStart?: string;
      dateRangeEnd?: string;
      defaultDate?: string;
      label?: string;
    }
  ) => ScheduleBlock[];
  deleteScheduleBlocks: (blockIds: string[], label?: string) => number;
  deleteScheduleByDates: (params: {
    targetDates?: string[];
    dateRangeStart?: string;
    dateRangeEnd?: string;
    label?: string;
  }) => number;
  lastScheduleUndo: ScheduleUndoSnapshot | null;
  undoLastScheduleChange: () => boolean;
  clearScheduleUndo: () => void;
  moveScheduleBlock: (blockId: string, targetDate: string, timeSlot?: string) => boolean;
  updateScheduleBlockDuration: (blockId: string, durationMinutes: number) => boolean;
  removeScheduleBlock: (blockId: string) => void;
  logFocusMinutes: (minutes: number, dateStr?: string) => void;
  togglePassageStep: (idx: number) => void;
  resetPassageSteps: () => void;
  updatePassageField: (
    field: 'passageTopic' | 'passageSummaryLines' | 'passageAnswersDraft',
    value: string
  ) => void;
  updateWritingDraft: (key: WritingTemplateKey, value: string) => void;
  resetWritingDraft: (key: WritingTemplateKey) => void;
  addMistakeEntry: (
    entry: Omit<EnglishMistakeEntry, 'id' | 'createdAt'>
  ) => void;
  deleteMistakeEntry: (id: string) => void;
  addMockTest: (entry: Omit<MockTestEntry, 'id'>) => void;
  deleteMockTest: (id: string) => void;
  wrongQuestions: WrongQuestionEntry[];
  recordWrongQuestions: (
    entries: Omit<WrongQuestionEntry, 'createdAt' | 'wrongCount' | 'mastered'>[]
  ) => void;
  markWrongQuestionMastered: (id: string) => void;
  removeWrongQuestion: (id: string) => void;
  englishProfile: EnglishStudyProfile;
  saveEnglishDiagnosticResult: (
    score: number,
    max: number,
    pillarScores: Record<EnglishGrammarPillar, { correct: number; total: number }>
  ) => void;
  toggleEnglishLessonComplete: (lessonId: string) => void;
  addEnglishCustomLesson: (
    lesson: Omit<EnglishCustomLesson, 'id' | 'createdAt'>
  ) => EnglishCustomLesson;
  deleteEnglishCustomLesson: (id: string) => void;
  markCustomLessonCompleted: (id: string) => void;
  smartRepairQueue: SmartRepairItem[];
  dismissSmartRepair: (chapterId: string) => void;
  exportBackupJson: () => string;
  importBackupJson: (rawJson: string) => { ok: boolean; error?: string };
  resetAllData: () => void;
  metrics: {
    overallMasteryPct: number;
    completedStages: number;
    totalStages: number;
    subjectMastery: Record<
      SubjectId,
      { pct: number; completedStages: number; totalStages: number }
    >;
    streakDays: number;
    latestMockPct: number | null;
    readinessPct: number;
    weakChapters: WeakChapterSummary[];
  };
}

const StudyContext = createContext<StudyContextValue | null>(null);

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, setState] = useState<AppState>(() => loadSavedState());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Pomodoro (default 25m/5m) + Stopwatch with strict active-session type lock
  const [pomodoroSettings, setPomodoroSettings] = useState<PomodoroSettings>(() =>
    loadPomodoroSettings()
  );
  const [timerClockType, setTimerClockType] = useState<TimerClockType>('pomodoro');
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>('focus');
  const [timerTotalSeconds, setTimerTotalSeconds] = useState<number>(
    () => loadPomodoroSettings().focusMinutes * 60
  );
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(
    () => loadPomodoroSettings().focusMinutes * 60
  );
  const [timerElapsedSeconds, setTimerElapsedSeconds] = useState<number>(0);
  const [timerSessionActive, setTimerSessionActive] = useState<boolean>(false);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [timerNotice, setTimerNotice] = useState<string | null>(null);

  // Global overlay visibility flags (tests hide main timer & island; videos hide island)
  const [isAttemptingTestState, setAttemptingTest] = useState<boolean>(false);
  const [activeExamSession, setActiveExamSession] =
    useState<ExamSessionConfig | null>(null);
  const [isPlayingVideo, setPlayingVideo] = useState<boolean>(false);
  const [timerCardInView, setTimerCardInView] = useState<boolean>(false);

  // Wrong-Question Vault, English Profile, Browser Alerts & Dismissed Smart Repairs
  const [wrongQuestions, setWrongQuestions] = useState<WrongQuestionEntry[]>(() =>
    loadWrongVault()
  );
  const [englishProfile, setEnglishProfile] = useState<EnglishStudyProfile>(() =>
    loadEnglishProfile()
  );
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(() =>
    loadBrowserAlertsEnabled()
  );
  const [dismissedRepairIds, setDismissedRepairIds] = useState<string[]>(() =>
    loadDismissedRepairs()
  );
  const [lastScheduleUndo, setLastScheduleUndo] =
    useState<ScheduleUndoSnapshot | null>(null);
  const [auraPreset, setAuraPresetState] = useState<AuraPresetId>(() =>
    loadSavedAuraPreset()
  );
  const [effectLevel, setEffectLevelState] = useState<EffectLevel>(() =>
    loadSavedEffectLevel()
  );
  const [soundPack, setSoundPackState] = useState<SoundPackId>(() =>
    soundEngine.getSoundPack()
  );
  const [activeAuraSubject, setActiveAuraSubject] = useState<SubjectId | null>(null);

  const isAttemptingTest = isAttemptingTestState || Boolean(activeExamSession);

  useEffect(() => {
    try {
      localStorage.setItem(WRONG_VAULT_KEY, JSON.stringify(wrongQuestions));
    } catch {
      // Ignore storage quota warnings silently
    }
  }, [wrongQuestions]);

  useEffect(() => {
    try {
      localStorage.setItem(ENGLISH_PROFILE_KEY, JSON.stringify(englishProfile));
    } catch {
      // Ignore storage quota warnings silently
    }
  }, [englishProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(
        DISMISSED_REPAIRS_KEY,
        JSON.stringify(dismissedRepairIds)
      );
    } catch {
      // Ignore storage quota warnings silently
    }
  }, [dismissedRepairIds]);

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const aiNotesCloudExistsRef = useRef(false);

  const [realTodayDate, setRealTodayDate] = useState<string>(() =>
    getInitialActiveDate()
  );
  const manualDateOverrideRef = useRef<boolean>(false);

  // Gate preventing initial/default state from overwriting existing Firestore state
  const hasHydratedCloudRef = useRef(false);
  const cloudDocExistsRef = useRef(false);
  const skipNextDebounceRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const hasDirtyMainStateRef = useRef(false);

  // Persist synchronously to localStorage on every state update
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota warnings silently
    }
  }, [state]);

  // Apply theme class, data-theme and data-fx. Flashcard auras are applied by
  // the flashcard components only, so they never repaint the workspace.
  useEffect(() => {
    const root = document.documentElement;
    const resolvedAura = resolveEffectiveAura(auraPreset, activeAuraSubject);
    root.setAttribute('data-theme', state.theme);
    root.setAttribute('data-fx', effectLevel);
    root.removeAttribute('data-aura');
    if (isLightTheme(state.theme)) {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    soundEngine.setThemeContext(state.theme, resolvedAura);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, state.theme);
      localStorage.setItem(AURA_STORAGE_KEY, auraPreset);
      localStorage.setItem(EFFECT_STORAGE_KEY, effectLevel);
    } catch {
      // Ignore storage errors
    }
  }, [state.theme, auraPreset, effectLevel, activeAuraSubject]);

  // Real-time date ticker: automatically rolls over activeDate at midnight or window focus
  useEffect(() => {
    const checkRealDate = () => {
      const nextToday = getInitialActiveDate();
      setRealTodayDate(nextToday);
      if (!manualDateOverrideRef.current && stateRef.current.activeDate !== nextToday) {
        setState((prev) =>
          prev.activeDate === nextToday ? prev : { ...prev, activeDate: nextToday }
        );
      }
    };
    const intervalId = window.setInterval(checkRealDate, 10000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkRealDate();
      }
    };
    window.addEventListener('focus', checkRealDate);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkRealDate);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  // AI Missed Goal Recovery & Schedule Rebalancer
  useEffect(() => {
    const today = state.activeDate;
    const missedPastBlocks = state.schedule.filter(
      (b) => !b.completed && b.date < today
    );
    if (
      missedPastBlocks.length > 0 &&
      !state.lastRebalanceSummary?.includes('Missed goals')
    ) {
      const { updated, shiftedCount } = rebalanceScheduleForward(state.schedule, today);
      if (shiftedCount > 0) {
        setState((prev) => ({
          ...prev,
          schedule: updated,
          rebalanceCount: prev.rebalanceCount + 1,
          lastRebalanceSummary: `AI Goal Rebalancer: ${missedPastBlocks.length} missed goals from past days detected. Schedule remade for today with +45m catch-up study hours.`,
        }));
      }
    }
  }, [state.activeDate]);

  const stampSynced = useCallback(() => {
    setSyncStatus('synced');
    setSyncError(null);
    setLastSyncedTime(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    );
  }, []);

  const flushCloudState = useCallback(async () => {
    const activeUser = userRef.current;
    if (!activeUser || !hasHydratedCloudRef.current) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    hasDirtyMainStateRef.current = false;
    setSyncStatus('saving');
    try {
      await saveStudyStateToCloud(
        activeUser.uid,
        stateRef.current,
        cloudDocExistsRef.current
      );
      cloudDocExistsRef.current = true;
      markPendingLocalSync(false);
      stampSynced();
    } catch (err) {
      markPendingLocalSync(true);
      setSyncStatus('error');
      setSyncError(
        err instanceof Error ? err.message : 'Failed to save progress to cloud.'
      );
    }
  }, [stampSynced]);

  const flushAiNotesCloud = useCallback(async (uid?: string) => {
    const targetUid = uid ?? userRef.current?.uid;
    if (!targetUid) return;
    try {
      const payloadString = JSON.stringify(exportAiNotesSyncPayload());
      await saveAiNotesToCloud(targetUid, payloadString, aiNotesCloudExistsRef.current);
      aiNotesCloudExistsRef.current = true;
    } catch {
      // Local AI notes stay safe even if the cloud write fails.
    }
  }, []);

  // Save AI notes parts, weaknesses and quiz cache to the signed-in account.
  useEffect(() => {
    if (!authReady || !user) return;
    if (!aiNotesCloudExistsRef.current) {
      aiNotesCloudExistsRef.current = false;
    }
    let timer: number | null = null;
    const onNotesUpdated = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void flushAiNotesCloud(user.uid);
      }, 1200);
    };
    window.addEventListener(AI_NOTES_UPDATED_EVENT, onNotesUpdated);
    return () => {
      window.removeEventListener(AI_NOTES_UPDATED_EVENT, onNotesUpdated);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [authReady, user, flushAiNotesCloud]);

  // Subscribe to Firebase Auth & execute zero-data-loss hydration on sign-in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        hasHydratedCloudRef.current = false;
        cloudDocExistsRef.current = false;
        setSyncStatus('local');
        setSyncError(null);
        return;
      }

      hasHydratedCloudRef.current = false;
      setSyncStatus('hydrating');
      setSyncError(null);

      try {
        await upsertUserProfile(nextUser);
        // Pull saved AI notes (Part 1, 2...), weaknesses and quizzes for this account first.
        aiNotesCloudExistsRef.current = await fetchAiNotesFromCloud(nextUser.uid);
        const cloud = await fetchUserCloudData(nextUser.uid);

        if (!cloud.studyState) {
          // Case A: First-time cloud user — upload local state & starter collections safely
          await saveStudyStateToCloud(nextUser.uid, stateRef.current, false);
          cloudDocExistsRef.current = true;

          await seedInitialSubcollectionsInCloud(
            nextUser.uid,
            stateRef.current.englishLab.mistakes,
            stateRef.current.mockTests
          );

          markPendingLocalSync(false);
          hasHydratedCloudRef.current = true;
          stampSynced();
          void flushAiNotesCloud(nextUser.uid);
        } else {
          // Case B: Returning cloud user — load cloud & non-destructively merge unsynced local work
          cloudDocExistsRef.current = true;
          let hasUnsyncedLocal = false;
          try {
            hasUnsyncedLocal =
              localStorage.getItem(PENDING_SYNC_KEY) === '1' &&
              hasMeaningfulLocalWork(stateRef.current);
          } catch {
            hasUnsyncedLocal = false;
          }

          const rawMerged = hydrateAppStateFromCloud(
            stateRef.current,
            cloud.studyState,
            cloud.mistakes,
            cloud.mockTests,
            hasUnsyncedLocal
          );
          const mergedRaw: AppState = {
            ...rawMerged,
            theme: normalizeThemeId(rawMerged.theme) ?? rawMerged.theme,
          };

          const liveToday = getInitialActiveDate();
          const preservedTheme: AppState['theme'] = mergedRaw.theme;

          const merged: AppState = {
            ...mergedRaw,
            theme: preservedTheme,
            activeDate: manualDateOverrideRef.current
              ? stateRef.current.activeDate
              : liveToday,
          };

          skipNextDebounceRef.current = true;
          setState(merged);
          stateRef.current = merged;

          if (hasUnsyncedLocal) {
            await saveStudyStateToCloud(nextUser.uid, merged, true);
            // Push any local-only mistakes/mocks created while offline
            const cloudMistakeIds = new Set(cloud.mistakes.map((m) => m.id));
            for (const m of merged.englishLab.mistakes) {
              if (!cloudMistakeIds.has(m.id)) {
                await createMistakeInCloud(nextUser.uid, m);
              }
            }
            const cloudMockIds = new Set(cloud.mockTests.map((mk) => mk.id));
            for (const mk of merged.mockTests) {
              if (!cloudMockIds.has(mk.id)) {
                await createMockInCloud(nextUser.uid, mk);
              }
            }
          }

          markPendingLocalSync(false);
          hasHydratedCloudRef.current = true;
          stampSynced();
          // Upload merged AI notes so this account always has every part.
          void flushAiNotesCloud(nextUser.uid);
        }
      } catch (err) {
        hasHydratedCloudRef.current = false;
        setSyncStatus('error');
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Unable to sync with Firestore. Local progress remains safe.'
        );
      }
    });

    return unsubscribe;
  }, [stampSynced]);

  // Debounced cloud auto-save (>= 1s) whenever state mutates after hydration
  useEffect(() => {
    if (!authReady || !user || !hasHydratedCloudRef.current) {
      return;
    }

    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }

    hasDirtyMainStateRef.current = true;
    markPendingLocalSync(true);
    setSyncStatus('saving');

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      void flushCloudState();
    }, 1000);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [state, authReady, user, flushCloudState]);

  // Flush pending cloud writes immediately if student switches tabs or closes page
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && hasDirtyMainStateRef.current) {
        void flushCloudState();
      }
    };
    const handlePageHide = () => {
      if (hasDirtyMainStateRef.current) {
        void flushCloudState();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushCloudState]);

  const markOfflineChange = () => {
    if (!userRef.current || !hasHydratedCloudRef.current) {
      markPendingLocalSync(true);
    }
  };

  const signInWithGoogle = async () => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.';
      setSyncStatus('error');
      setSyncError(msg);
    }
  };

  const signOutUser = async () => {
    if (hasDirtyMainStateRef.current) {
      await flushCloudState();
    }
    await signOut(auth);
  };

  const syncNow = async () => {
    await flushCloudState();
  };

  const setTheme = (theme: ThemeId) => {
    markOfflineChange();
    const resolvedAura = resolveEffectiveAura(auraPreset, activeAuraSubject);
    soundEngine.setThemeContext(theme, resolvedAura);
    soundEngine.play('themeSwitch');
    setState((prev) => ({ ...prev, theme }));
  };

  const toggleTheme = () => {
    markOfflineChange();
    setState((prev) => {
      const themes: ThemeId[] = ['grok', 'claude', 'gemini', 'liquid'];
      const nextTheme = themes[(themes.indexOf(prev.theme) + 1) % themes.length];
      const resolvedAura = resolveEffectiveAura(auraPreset, activeAuraSubject);
      soundEngine.setThemeContext(nextTheme, resolvedAura);
      soundEngine.play('themeSwitch');
      return { ...prev, theme: nextTheme };
    });
  };

  const setAuraPreset = (preset: AuraPresetId) => {
    const resolved = resolveEffectiveAura(preset, activeAuraSubject);
    soundEngine.setThemeContext(stateRef.current.theme, resolved);
    soundEngine.play('themeSwitch');
    setAuraPresetState(preset);
  };

  const setEffectLevel = (level: EffectLevel) => {
    soundEngine.play('tap');
    setEffectLevelState(level);
  };

  const setSoundPack = (pack: SoundPackId) => {
    soundEngine.setSoundPack(pack);
    setSoundPackState(pack);
    soundEngine.play('themeSwitch');
  };

  const toggleSoundMute = () => {
    const nextMuted = soundEngine.toggleMute();
    setSoundMuted(nextMuted);
  };

  const toggleBrowserAlerts = async (): Promise<boolean> => {
    soundEngine.play('tap');
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      try {
        localStorage.setItem(BROWSER_ALERTS_KEY, '0');
      } catch {
        // Ignore storage error
      }
      return false;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') {
        try {
          perm = await Notification.requestPermission();
        } catch {
          perm = 'denied';
        }
      }
      if (perm !== 'granted') {
        setBrowserAlertsEnabled(false);
        try {
          localStorage.setItem(BROWSER_ALERTS_KEY, '0');
        } catch {
          // Ignore storage error
        }
        return false;
      }
    }

    setBrowserAlertsEnabled(true);
    try {
      localStorage.setItem(BROWSER_ALERTS_KEY, '1');
    } catch {
      // Ignore storage error
    }
    return true;
  };

  const startExamSession = (config: ExamSessionConfig) => {
    soundEngine.play('tap');
    setActiveExamSession(config);
    setAttemptingTest(true);
  };

  const exitExamSession = () => {
    setActiveExamSession(null);
    setAttemptingTest(false);
  };

  const recordWrongQuestions = (
    entries: Omit<WrongQuestionEntry, 'createdAt' | 'wrongCount' | 'mastered'>[]
  ) => {
    if (!entries.length) return;
    const today = stateRef.current.activeDate;
    setWrongQuestions((prev) => {
      const next = [...prev];
      for (const item of entries) {
        const idx = next.findIndex(
          (w) =>
            w.id === item.id ||
            (w.questionText.trim() === item.questionText.trim() &&
              w.chapterId === item.chapterId)
        );
        if (idx >= 0) {
          const existing = next[idx];
          next[idx] = {
            ...existing,
            ...item,
            wrongCount: existing.wrongCount + 1,
            mastered: false,
            lastPracticedAt: today,
          };
        } else {
          next.unshift({
            ...item,
            createdAt: today,
            lastPracticedAt: today,
            wrongCount: 1,
            mastered: false,
          });
        }
      }
      return next.slice(0, 120);
    });
  };

  const markWrongQuestionMastered = (id: string) => {
    soundEngine.play('progress');
    const today = stateRef.current.activeDate;
    setWrongQuestions((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, mastered: true, lastPracticedAt: today } : w
      )
    );
  };

  const removeWrongQuestion = (id: string) => {
    soundEngine.play('tap');
    setWrongQuestions((prev) => prev.filter((w) => w.id !== id));
  };

  const saveEnglishDiagnosticResult = (
    score: number,
    max: number,
    pillarScores: Record<EnglishGrammarPillar, { correct: number; total: number }>
  ) => {
    soundEngine.play('progress');
    setEnglishProfile((prev) => ({
      ...prev,
      diagnosticTakenAt: stateRef.current.activeDate,
      diagnosticScore: score,
      diagnosticMax: max,
      pillarScores,
    }));
  };

  const toggleEnglishLessonComplete = (lessonId: string) => {
    soundEngine.play('progress');
    setEnglishProfile((prev) => {
      const exists = prev.completedLessonIds.includes(lessonId);
      return {
        ...prev,
        completedLessonIds: exists
          ? prev.completedLessonIds.filter((id) => id !== lessonId)
          : [...prev.completedLessonIds, lessonId],
      };
    });
  };

  const addEnglishCustomLesson = (
    lesson: Omit<EnglishCustomLesson, 'id' | 'createdAt'>
  ): EnglishCustomLesson => {
    soundEngine.play('progress');
    const created: EnglishCustomLesson = {
      ...lesson,
      id: `eng-custom-${Date.now()}`,
      createdAt: stateRef.current.activeDate,
    };
    setEnglishProfile((prev) => ({
      ...prev,
      customLessons: [created, ...prev.customLessons].slice(0, 20),
    }));
    return created;
  };

  const deleteEnglishCustomLesson = (id: string) => {
    soundEngine.play('tap');
    setEnglishProfile((prev) => ({
      ...prev,
      customLessons: prev.customLessons.filter((l) => l.id !== id),
    }));
  };

  const markCustomLessonCompleted = (id: string) => {
    soundEngine.play('progress');
    setEnglishProfile((prev) => ({
      ...prev,
      customLessons: prev.customLessons.map((l) =>
        l.id === id ? { ...l, completed: true } : l
      ),
    }));
  };

  const dismissSmartRepair = (chapterId: string) => {
    soundEngine.play('tap');
    setDismissedRepairIds((prev) =>
      prev.includes(chapterId) ? prev : [...prev, chapterId]
    );
  };

  const setActiveDate = (dateStr: string) => {
    if (dateStr < ROADMAP_START_DATE || dateStr > ROADMAP_END_DATE) return;
    soundEngine.play('tap');
    const liveToday = getInitialActiveDate();
    manualDateOverrideRef.current = dateStr !== liveToday;
    markOfflineChange();
    setState((prev) => ({ ...prev, activeDate: dateStr }));
  };

  const syncDateToToday = () => {
    const liveToday = getInitialActiveDate();
    manualDateOverrideRef.current = false;
    setRealTodayDate(liveToday);
    soundEngine.play('progress');
    markOfflineChange();
    setState((prev) => ({ ...prev, activeDate: liveToday }));
  };

  const toggleScheduleBlock = (blockId: string, syncChapterStage = true) => {
    const currentBlk = stateRef.current.schedule.find((b) => b.id === blockId);
    if (currentBlk && !currentBlk.completed) {
      soundEngine.play('progress');
    } else {
      soundEngine.play('tap');
    }
    markOfflineChange();
    setState((prev) => {
      let targetBlock: ScheduleBlock | undefined;
      const updatedSchedule = prev.schedule.map((blk) => {
        if (blk.id !== blockId) return blk;
        const nextCompleted = !blk.completed;
        targetBlock = { ...blk, completed: nextCompleted };
        return targetBlock;
      });

      if (!targetBlock) return prev;

      const updatedProgress = { ...prev.chapterProgress };
      if (
        syncChapterStage &&
        targetBlock.chapterId &&
        updatedProgress[targetBlock.chapterId] &&
        (targetBlock.kind === 'concept' ||
          targetBlock.kind === 'pyq' ||
          targetBlock.kind === 'ncertScan' ||
          targetBlock.kind === 'writtenRecall')
      ) {
        const currentCh = updatedProgress[targetBlock.chapterId];
        updatedProgress[targetBlock.chapterId] = {
          ...currentCh,
          stages: {
            ...currentCh.stages,
            [targetBlock.kind]: targetBlock.completed,
          },
        };
      }

      const dayHasDone = updatedSchedule.some(
        (b) => b.date === targetBlock!.date && b.completed
      );
      const nextCompletedDates = dayHasDone
        ? Array.from(new Set([...prev.completedDates, targetBlock.date])).sort()
        : prev.completedDates.filter((d) => d !== targetBlock!.date);

      return {
        ...prev,
        schedule: updatedSchedule,
        chapterProgress: updatedProgress,
        completedDates: nextCompletedDates,
      };
    });
  };

  const toggleChapterStage = (chapterId: string, stage: WorkaroundStage) => {
    const curStageDone = stateRef.current.chapterProgress[chapterId]?.stages[stage];
    soundEngine.play(curStageDone ? 'tap' : 'progress');
    markOfflineChange();
    setState((prev) => {
      const current = prev.chapterProgress[chapterId] ?? {
        stages: {
          concept: false,
          pyq: false,
          ncertScan: false,
          writtenRecall: false,
        },
        notes: '',
      };
      return {
        ...prev,
        chapterProgress: {
          ...prev.chapterProgress,
          [chapterId]: {
            ...current,
            stages: {
              ...current.stages,
              [stage]: !current.stages[stage],
            },
          },
        },
      };
    });
  };

  const updateChapterNotes = (chapterId: string, notes: string) => {
    markOfflineChange();
    const boundedNotes = notes.slice(0, 2000);
    setState((prev) => {
      const current = prev.chapterProgress[chapterId] ?? {
        stages: {
          concept: false,
          pyq: false,
          ncertScan: false,
          writtenRecall: false,
        },
        notes: '',
      };
      return {
        ...prev,
        chapterProgress: {
          ...prev.chapterProgress,
          [chapterId]: {
            ...current,
            notes: boundedNotes,
          },
        },
      };
    });
  };

  const updateChapterVideoUrl = (chapterId: string, videoUrl: string) => {
    markOfflineChange();
    const boundedUrl = videoUrl.trim().slice(0, 300);
    setState((prev) => {
      const current = prev.chapterProgress[chapterId] ?? {
        stages: {
          concept: false,
          pyq: false,
          ncertScan: false,
          writtenRecall: false,
        },
        notes: '',
      };
      return {
        ...prev,
        chapterProgress: {
          ...prev.chapterProgress,
          [chapterId]: {
            ...current,
            videoUrl: boundedUrl,
          },
        },
      };
    });
  };

  const selectTimerClockType = (nextType: TimerClockType) => {
    // Strictly prohibited once timer session has started
    if (timerSessionActive) {
      soundEngine.play('error');
      return;
    }
    soundEngine.play('tap');
    setTimerClockType(nextType);
    setTimerElapsedSeconds(0);
    setTimerNotice(null);
    if (nextType === 'pomodoro') {
      const secs =
        (pomodoroPhase === 'focus'
          ? pomodoroSettings.focusMinutes
          : pomodoroSettings.breakMinutes) * 60;
      setTimerTotalSeconds(secs);
      setTimerSecondsLeft(secs);
    }
  };

  const updatePomodoroSettings = (next: PomodoroSettings) => {
    if (timerSessionActive) {
      soundEngine.play('error');
      return;
    }
    const clean: PomodoroSettings = {
      focusMinutes: Math.max(10, Math.min(90, Math.round(next.focusMinutes))),
      breakMinutes: Math.max(3, Math.min(30, Math.round(next.breakMinutes))),
    };
    setPomodoroSettings(clean);
    try {
      localStorage.setItem(POMODORO_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage errors
    }
    if (timerClockType === 'pomodoro') {
      const secs =
        (pomodoroPhase === 'focus' ? clean.focusMinutes : clean.breakMinutes) *
        60;
      setTimerTotalSeconds(secs);
      setTimerSecondsLeft(secs);
    }
  };

  const switchPomodoroPhase = (nextPhase: PomodoroPhase) => {
    if (timerSessionActive || timerClockType !== 'pomodoro') {
      soundEngine.play('error');
      return;
    }
    soundEngine.play('tap');
    setPomodoroPhase(nextPhase);
    const secs =
      (nextPhase === 'focus'
        ? pomodoroSettings.focusMinutes
        : pomodoroSettings.breakMinutes) * 60;
    setTimerTotalSeconds(secs);
    setTimerSecondsLeft(secs);
    setTimerNotice(null);
  };

  const linkTaskToTimer = (task: ScheduleBlock | null, autoStart = false) => {
    if (timerSessionActive) {
      soundEngine.play('error');
      return;
    }
    soundEngine.play('tap');
    if (!task) {
      setLinkedTaskId(null);
      return;
    }
    setLinkedTaskId(task.id);
    if (timerClockType === 'pomodoro') {
      setPomodoroPhase('focus');
      const secs = pomodoroSettings.focusMinutes * 60;
      setTimerTotalSeconds(secs);
      setTimerSecondsLeft(secs);
    } else {
      setTimerElapsedSeconds(0);
    }
    setTimerNotice(null);
    if (autoStart) {
      setTimerSessionActive(true);
      setTimerRunning(true);
    }
  };

  const toggleTimerRun = () => {
    soundEngine.play('tap');
    setTimerNotice(null);
    if (!timerSessionActive) {
      setTimerSessionActive(true);
      setTimerRunning(true);
    } else {
      setTimerRunning((r) => !r);
    }
  };

  const resetTimerSession = () => {
    soundEngine.play('tap');
    setTimerRunning(false);
    setTimerSessionActive(false);
    setTimerElapsedSeconds(0);
    setTimerNotice(null);
    const secs =
      (pomodoroPhase === 'focus'
        ? pomodoroSettings.focusMinutes
        : pomodoroSettings.breakMinutes) * 60;
    setTimerTotalSeconds(secs);
    setTimerSecondsLeft(secs);
  };

  const completeTimerSession = useCallback(() => {
    soundEngine.play('timerAlert');
    const isBreak = timerClockType === 'pomodoro' && pomodoroPhase === 'break';
    const rawElapsedSecs =
      timerClockType === 'stopwatch'
        ? timerElapsedSeconds
        : Math.max(0, timerTotalSeconds - timerSecondsLeft);
    const elapsedMins = isBreak
      ? 0
      : Math.max(1, Math.round((rawElapsedSecs || timerTotalSeconds) / 60));

    if (
      browserAlertsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(
          isBreak ? 'Break Finished' : 'Focus Sprint Complete',
          {
            body: isBreak
              ? 'Time to jump back into your next focus sprint.'
              : `Logged ${elapsedMins}m focus session. Keep the momentum going!`,
            icon: '/pwa-192x192.png',
          }
        );
      } catch {
        // Ignore browser notification errors silently
      }
    }

    if (elapsedMins > 0) {
      const targetDate = stateRef.current.activeDate;
      markOfflineChange();
      setState((prev) => ({
        ...prev,
        focusMinutesByDate: {
          ...prev.focusMinutesByDate,
          [targetDate]: (prev.focusMinutesByDate[targetDate] ?? 0) + elapsedMins,
        },
        completedDates: Array.from(new Set([...prev.completedDates, targetDate])).sort(),
      }));
    }

    if (linkedTaskId && !isBreak) {
      const linked = stateRef.current.schedule.find((b) => b.id === linkedTaskId);
      if (linked && !linked.completed) {
        toggleScheduleBlock(linkedTaskId, true);
      }
      setTimerNotice(
        linked
          ? `Session completed · "${linked.chapterName}" marked done (${elapsedMins}m logged).`
          : `Session completed · ${elapsedMins}m logged.`
      );
    } else if (timerClockType === 'pomodoro') {
      const nextPhase: PomodoroPhase = pomodoroPhase === 'focus' ? 'break' : 'focus';
      setPomodoroPhase(nextPhase);
      const nextSecs =
        (nextPhase === 'focus'
          ? pomodoroSettings.focusMinutes
          : pomodoroSettings.breakMinutes) * 60;
      setTimerTotalSeconds(nextSecs);
      setTimerSecondsLeft(nextSecs);
      setTimerNotice(
        isBreak
          ? 'Break finished. Ready for your next focus sprint.'
          : `Focus sprint complete (${elapsedMins}m logged). Switched to ${pomodoroSettings.breakMinutes}m Break.`
      );
      setTimerRunning(false);
      setTimerSessionActive(false);
      setTimerElapsedSeconds(0);
      return;
    } else {
      setTimerNotice(`Stopwatch session saved · ${elapsedMins}m logged.`);
    }

    setTimerRunning(false);
    setTimerSessionActive(false);
    setTimerElapsedSeconds(0);
    const resetSecs =
      (pomodoroPhase === 'focus'
        ? pomodoroSettings.focusMinutes
        : pomodoroSettings.breakMinutes) * 60;
    setTimerTotalSeconds(resetSecs);
    setTimerSecondsLeft(resetSecs);
  }, [
    timerClockType,
    pomodoroPhase,
    pomodoroSettings,
    timerElapsedSeconds,
    timerTotalSeconds,
    timerSecondsLeft,
    linkedTaskId,
    browserAlertsEnabled,
  ]);

  // Timestamp-anchored background ticking so test/video hiding never pauses or drifts
  const lastTickRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!timerRunning) return;
    lastTickRef.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(1, Math.floor((now - lastTickRef.current) / 1000));
      lastTickRef.current += delta * 1000;

      if (timerClockType === 'stopwatch') {
        setTimerElapsedSeconds((prev) => prev + delta);
      } else {
        setTimerElapsedSeconds((prev) => prev + delta);
        setTimerSecondsLeft((prev) => {
          if (prev <= delta) {
            return 0;
          }
          return prev - delta;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerClockType]);

  useEffect(() => {
    if (
      timerClockType === 'pomodoro' &&
      timerSessionActive &&
      timerRunning &&
      timerSecondsLeft === 0
    ) {
      completeTimerSession();
    }
  }, [
    timerClockType,
    timerSessionActive,
    timerRunning,
    timerSecondsLeft,
    completeTimerSession,
  ]);

  const rebalancePlan = (dateStr?: string) => {
    markOfflineChange();
    const pivot = dateStr ?? state.activeDate;
    const { updated, shiftedCount, targetWindow } = rebalanceScheduleForward(
      state.schedule,
      pivot
    );
    if (shiftedCount > 0) {
      setState((prev) => ({
        ...prev,
        schedule: updated,
        rebalanceCount: prev.rebalanceCount + 1,
        lastRebalanceSummary: `Shifted ${shiftedCount} unfinished ${
          shiftedCount === 1 ? 'block' : 'blocks'
        } forward up to ${targetWindow}.`,
      }));
    } else {
      setState((prev) => ({
        ...prev,
        lastRebalanceSummary: 'No unfinished study blocks needed shifting.',
      }));
    }
    return { shiftedCount, targetWindow };
  };

  const rebuildRoadmapSchedule = () => {
    soundEngine.play('progress');
    markOfflineChange();
    const rebuilt = generateInitialSchedule();
    setState((prev) => ({
      ...prev,
      version: 2,
      schedule: mergeCustomMentorGoals(
        upgradeScheduleIfNeeded(undefined, rebuilt, prev.chapterProgress)
      ),
      lastRebalanceSummary:
        'Roadmap rebuilt: 7-week Jan 31 syllabus + revision (4.5–5h Now, 8–9h from Dec 26), Sat 1x / Sun 2x AI tests.',
    }));
  };

  const sanitizeMentorGoalTitle = (
    rawTitle: string | undefined,
    matchedChapterName: string | undefined,
    subjectId: SubjectId
  ): string => {
    const trimmed = (rawTitle ?? '').trim().slice(0, 120);
    if (
      trimmed &&
      !/^apply mentor fix$/i.test(trimmed) &&
      !/^mentor focused sprint$/i.test(trimmed)
    ) {
      return trimmed;
    }
    if (matchedChapterName) return matchedChapterName;
    return `${SUBJECT_MAP[subjectId]?.name ?? 'CBSE'} Focused Sprint`;
  };

  const parseSlotMinutes = (slot: string): [number, number] | null => {
    const m = slot.match(/(\d{1,2}):(\d{2})\s*[–\-]\s*(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const start = Number(m[1]) * 60 + Number(m[2]);
    const end = Number(m[3]) * 60 + Number(m[4]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    return [start, end];
  };

  const formatSlotRange = (startMin: number, durationMinutes: number): string => {
    const endMin = Math.min(23 * 60 + 50, startMin + durationMinutes);
    const fmt = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    return `${fmt(startMin)} – ${fmt(endMin)}`;
  };

  const pickNonOverlappingSlot = (
    occupiedSlots: string[],
    dateStr: string,
    durationMinutes: number,
    requestedSlot?: string
  ): string => {
    const occupied = occupiedSlots
      .map(parseSlotMinutes)
      .filter((x): x is [number, number] => x !== null)
      .sort((a, b) => a[0] - b[0]);

    const overlapsWithBreak = (s: number, e: number, breakPad = 15) =>
      occupied.some(([os, oe]) => s < oe + breakPad && e + breakPad > os);
    const overlapsStrict = (s: number, e: number) =>
      occupied.some(([os, oe]) => s < oe && e > os);

    const parsedRequested = requestedSlot ? parseSlotMinutes(requestedSlot) : null;
    if (
      parsedRequested &&
      Math.abs(parsedRequested[1] - parsedRequested[0] - durationMinutes) <= 20 &&
      !overlapsWithBreak(parsedRequested[0], parsedRequested[0] + durationMinutes, 10)
    ) {
      return formatSlotRange(parsedRequested[0], durationMinutes);
    }

    const isPhase1 = dateStr <= PHASE1_END_DATE;
    const windowStart = isPhase1 ? 18 * 60 : 8 * 60;
    const windowEnd = isPhase1 ? 23 * 60 + 15 : 22 * 60 + 15;

    for (let cursor = windowStart; cursor + durationMinutes <= windowEnd; cursor += 15) {
      if (!overlapsWithBreak(cursor, cursor + durationMinutes, 15)) {
        return formatSlotRange(cursor, durationMinutes);
      }
    }

    for (let cursor = windowStart; cursor + durationMinutes <= windowEnd; cursor += 15) {
      if (!overlapsStrict(cursor, cursor + durationMinutes)) {
        return formatSlotRange(cursor, durationMinutes);
      }
    }

    // Also try early morning slot on Phase 1 before appending late
    if (isPhase1) {
      for (let cursor = 6 * 60; cursor + durationMinutes <= 8 * 60; cursor += 15) {
        if (!overlapsWithBreak(cursor, cursor + durationMinutes, 10)) {
          return formatSlotRange(cursor, durationMinutes);
        }
      }
    }

    const latestEnd = occupied.length > 0 ? occupied[occupied.length - 1][1] + 15 : windowStart;
    const fallbackStart = Math.min(23 * 60 + 45 - durationMinutes, Math.max(windowStart, latestEnd));
    return formatSlotRange(Math.max(6 * 60, fallbackStart), durationMinutes);
  };

  const buildDetailedBlockMeta = (
    item: Partial<MentorPlannedBlock> & { title: string; durationMinutes: number },
    ch: (typeof CHAPTERS)[number] | undefined,
    safeSubject: SubjectId
  ) => {
    const cleanTitle = sanitizeMentorGoalTitle(item.title, ch?.name, safeSubject);
    const dur = Math.max(15, Math.min(180, Math.round(item.durationMinutes || 45)));
    const watchMins = Math.max(15, Math.round(dur * 0.65));
    const practiceMins = Math.max(10, dur - watchMins);
    const stageLabel =
      (item.stageLabel || '').trim().slice(0, 60) ||
      (safeSubject === 'english' && dur <= 20 ? 'Daily Micro-Drill' : 'Concept + PYQ Block');
    const videoSliceLabel =
      (item.videoSliceLabel || '').trim().slice(0, 90) ||
      `Watch ${watchMins}m lecture + ${practiceMins}m NCERT/PYQ practice`;
    const targetOutput =
      (item.targetOutput || '').trim().slice(0, 220) ||
      `${cleanTitle}: Watch ${watchMins}m focused lecture, solve ${practiceMins}m NCERT & PYQ problems, then take a 15m break.`;
    const breakAfterMinutes = Math.max(
      10,
      Math.min(20, Math.round(item.breakAfterMinutes ?? 15))
    );
    return {
      cleanTitle,
      dur,
      stageLabel,
      videoSliceLabel,
      targetOutput,
      breakAfterMinutes,
    };
  };

  const addCustomGoalBlock = (params: {
    subjectId: SubjectId;
    chapterId?: string;
    title: string;
    durationMinutes: number;
    timeSlot: string;
    date?: string;
    stageLabel?: string;
    targetOutput?: string;
    videoSliceLabel?: string;
    breakAfterMinutes?: number;
  }): ScheduleBlock => {
    soundEngine.play('progress');
    markOfflineChange();
    const matched = findBestMatchingChapter(
      params.chapterId || params.title,
      params.subjectId
    );
    const ch =
      (params.chapterId && CHAPTER_MAP[params.chapterId]
        ? CHAPTER_MAP[params.chapterId]
        : undefined) ?? matched;
    const safeSubject = ch?.subjectId ?? params.subjectId;
    const meta = buildDetailedBlockMeta(
      {
        title: params.title,
        durationMinutes: params.durationMinutes,
        stageLabel: params.stageLabel,
        targetOutput: params.targetOutput,
        videoSliceLabel: params.videoSliceLabel,
        breakAfterMinutes: params.breakAfterMinutes,
      },
      ch,
      safeSubject
    );
    const rawDate =
      params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
        ? params.date
        : stateRef.current.activeDate;
    const targetDate =
      rawDate < ROADMAP_START_DATE
        ? ROADMAP_START_DATE
        : rawDate > ROADMAP_END_DATE
        ? ROADMAP_END_DATE
        : rawDate;
    const occupiedOnDate = stateRef.current.schedule
      .filter((b) => b.date === targetDate)
      .map((b) => b.timeSlot);
    const chosenSlot = pickNonOverlappingSlot(
      occupiedOnDate,
      targetDate,
      meta.dur,
      params.timeSlot
    );

    const newBlock: ScheduleBlock = {
      id: `mentor-goal-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date: targetDate,
      timeSlot: chosenSlot,
      durationMinutes: meta.dur,
      subjectId: safeSubject,
      chapterId: ch?.id,
      chapterName: ch?.name ?? meta.cleanTitle.slice(0, 90),
      kind: safeSubject === 'english' && meta.dur <= 20 ? 'englishMicro' : 'concept',
      stageLabel: meta.stageLabel,
      targetOutput: meta.targetOutput,
      videoSliceLabel: meta.videoSliceLabel,
      breakAfterMinutes: meta.breakAfterMinutes,
      completed: false,
      recommendedTeacher: ch?.recommendedTeacher,
      difficulty: ch?.difficulty,
    };

    setState((prev) => {
      const nextSchedule = [...prev.schedule, newBlock];
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
      };
    });
    return newBlock;
  };

  const applyBalancedMentorBlocks = (
    blocks: MentorPlannedBlock[],
    defaultDate?: string
  ): ScheduleBlock[] => {
    if (!Array.isArray(blocks) || blocks.length === 0) return [];
    soundEngine.play('progress');
    markOfflineChange();

    const baseDate =
      defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultDate)
        ? defaultDate
        : stateRef.current.activeDate;
    const clampDate = (d: string) =>
      d < ROADMAP_START_DATE ? ROADMAP_START_DATE : d > ROADMAP_END_DATE ? ROADMAP_END_DATE : d;

    const currentSchedule = stateRef.current.schedule;
    const slotsByDate = new Map<string, string[]>();
    const activeKeysByDate = new Set<string>();

    for (const b of currentSchedule) {
      const list = slotsByDate.get(b.date) ?? [];
      list.push(b.timeSlot);
      slotsByDate.set(b.date, list);
      if (!b.completed) {
        if (b.chapterId) activeKeysByDate.add(`${b.date}::id::${b.chapterId}`);
        activeKeysByDate.add(`${b.date}::name::${b.chapterName.toLowerCase().trim()}`);
      }
    }

    const created: ScheduleBlock[] = [];
    const stamp = Date.now();

    blocks.slice(0, 14).forEach((item, idx) => {
      const rawDate =
        item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : baseDate;
      const targetDate = clampDate(rawDate);
      const ch = findBestMatchingChapter(
        item.chapterId || item.title,
        item.subjectId
      );
      const safeSubject: SubjectId = ch?.subjectId ?? item.subjectId ?? 'maths';
      const meta = buildDetailedBlockMeta(item, ch, safeSubject);
      const chapterName = ch?.name ?? meta.cleanTitle.slice(0, 90);

      const dupKeyId = ch?.id ? `${targetDate}::id::${ch.id}` : null;
      const dupKeyName = `${targetDate}::name::${chapterName.toLowerCase().trim()}`;
      if ((dupKeyId && activeKeysByDate.has(dupKeyId)) || activeKeysByDate.has(dupKeyName)) {
        return;
      }

      const occupied = slotsByDate.get(targetDate) ?? [];
      const chosenSlot = pickNonOverlappingSlot(occupied, targetDate, meta.dur, item.timeSlot);
      occupied.push(chosenSlot);
      slotsByDate.set(targetDate, occupied);

      if (dupKeyId) activeKeysByDate.add(dupKeyId);
      activeKeysByDate.add(dupKeyName);

      const fallbackKind =
        safeSubject === 'english' && meta.dur <= 20 ? 'englishMicro' : 'concept';

      created.push({
        id: `mentor-goal-${stamp}-${idx}-${Math.floor(Math.random() * 1000)}`,
        date: targetDate,
        timeSlot: chosenSlot,
        durationMinutes: meta.dur,
        subjectId: safeSubject,
        chapterId: ch?.id,
        chapterName,
        kind: item.kind ?? fallbackKind,
        stageLabel: meta.stageLabel,
        targetOutput: meta.targetOutput,
        videoSliceLabel: meta.videoSliceLabel,
        breakAfterMinutes: meta.breakAfterMinutes,
        completed: false,
        recommendedTeacher: ch?.recommendedTeacher,
        difficulty: ch?.difficulty,
      });
    });

    if (created.length === 0) {
      return [];
    }

    setState((prev) => {
      const nextSchedule = [...prev.schedule, ...created];
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
        lastRebalanceSummary: `Scheduled ${created.length} balanced study ${
          created.length === 1 ? 'block' : 'blocks'
        } with 15m break spacing via Coach Arjun.`,
      };
    });

    return created;
  };

  const resolveDatesFilterSet = (params: {
    targetDates?: string[];
    dateRangeStart?: string;
    dateRangeEnd?: string;
  }): ((d: string) => boolean) => {
    const explicitSet = new Set(
      (params.targetDates ?? []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    );
    const hasRange =
      params.dateRangeStart &&
      params.dateRangeEnd &&
      /^\d{4}-\d{2}-\d{2}$/.test(params.dateRangeStart) &&
      /^\d{4}-\d{2}-\d{2}$/.test(params.dateRangeEnd);
    return (d: string) => {
      if (explicitSet.size > 0 && explicitSet.has(d)) return true;
      if (hasRange && d >= params.dateRangeStart! && d <= params.dateRangeEnd!) {
        return true;
      }
      return false;
    };
  };

  const deleteScheduleBlocks = (blockIds: string[], label?: string): number => {
    const idSet = new Set(blockIds);
    if (idSet.size === 0) return 0;
    const prevSchedule = stateRef.current.schedule;
    const removedCount = prevSchedule.filter((b) => idSet.has(b.id)).length;
    if (removedCount === 0) return 0;

    soundEngine.play('tap');
    markOfflineChange();
    setLastScheduleUndo({
      id: `undo-${Date.now()}`,
      label: label || `Deleted ${removedCount} study ${removedCount === 1 ? 'block' : 'blocks'}`,
      createdAt: new Date().toISOString(),
      schedule: prevSchedule,
    });

    setState((prev) => {
      const nextSchedule = prev.schedule.filter((b) => !idSet.has(b.id));
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
        lastRebalanceSummary: `Removed ${removedCount} study ${
          removedCount === 1 ? 'block' : 'blocks'
        } via Coach Arjun.`,
      };
    });
    return removedCount;
  };

  const deleteScheduleByDates = (params: {
    targetDates?: string[];
    dateRangeStart?: string;
    dateRangeEnd?: string;
    label?: string;
  }): number => {
    const matcher = resolveDatesFilterSet(params);
    const prevSchedule = stateRef.current.schedule;
    const removedCount = prevSchedule.filter((b) => matcher(b.date)).length;
    if (removedCount === 0) return 0;

    soundEngine.play('tap');
    markOfflineChange();
    setLastScheduleUndo({
      id: `undo-${Date.now()}`,
      label: params.label || `Cleared ${removedCount} scheduled blocks`,
      createdAt: new Date().toISOString(),
      schedule: prevSchedule,
    });

    setState((prev) => {
      const nextSchedule = prev.schedule.filter((b) => !matcher(b.date));
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
        lastRebalanceSummary: `Cleared ${removedCount} blocks on requested dates.`,
      };
    });
    return removedCount;
  };

  const replaceMultiDaySchedule = (
    blocks: MentorPlannedBlock[],
    params?: {
      targetDates?: string[];
      dateRangeStart?: string;
      dateRangeEnd?: string;
      defaultDate?: string;
      label?: string;
    }
  ): ScheduleBlock[] => {
    if (!Array.isArray(blocks) || blocks.length === 0) return [];
    const baseDate =
      params?.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(params.defaultDate)
        ? params.defaultDate
        : stateRef.current.activeDate;
    const clampDate = (d: string) =>
      d < ROADMAP_START_DATE ? ROADMAP_START_DATE : d > ROADMAP_END_DATE ? ROADMAP_END_DATE : d;

    const inferredDates = Array.from(
      new Set([
        ...(params?.targetDates ?? []),
        ...blocks.map((b) =>
          b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? clampDate(b.date) : baseDate
        ),
      ])
    );

    const matcher = resolveDatesFilterSet({
      targetDates: inferredDates,
      dateRangeStart: params?.dateRangeStart,
      dateRangeEnd: params?.dateRangeEnd,
    });

    const prevSchedule = stateRef.current.schedule;
    const keptSchedule = prevSchedule.filter((b) => !matcher(b.date));
    const slotsByDate = new Map<string, string[]>();
    for (const b of keptSchedule) {
      const list = slotsByDate.get(b.date) ?? [];
      list.push(b.timeSlot);
      slotsByDate.set(b.date, list);
    }

    const created: ScheduleBlock[] = [];
    const stamp = Date.now();

    blocks.slice(0, 16).forEach((item, idx) => {
      const targetDate = clampDate(
        item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : baseDate
      );
      const ch = findBestMatchingChapter(
        item.chapterId || item.title,
        item.subjectId
      );
      const safeSubject: SubjectId = ch?.subjectId ?? item.subjectId ?? 'maths';
      const meta = buildDetailedBlockMeta(item, ch, safeSubject);
      const occupied = slotsByDate.get(targetDate) ?? [];
      const chosenSlot = pickNonOverlappingSlot(occupied, targetDate, meta.dur, item.timeSlot);
      occupied.push(chosenSlot);
      slotsByDate.set(targetDate, occupied);

      created.push({
        id: `mentor-goal-${stamp}-${idx}-${Math.floor(Math.random() * 1000)}`,
        date: targetDate,
        timeSlot: chosenSlot,
        durationMinutes: meta.dur,
        subjectId: safeSubject,
        chapterId: ch?.id,
        chapterName: ch?.name ?? meta.cleanTitle.slice(0, 90),
        kind: item.kind ?? (safeSubject === 'english' && meta.dur <= 20 ? 'englishMicro' : 'concept'),
        stageLabel: meta.stageLabel,
        targetOutput: meta.targetOutput,
        videoSliceLabel: meta.videoSliceLabel,
        breakAfterMinutes: meta.breakAfterMinutes,
        completed: false,
        recommendedTeacher: ch?.recommendedTeacher,
        difficulty: ch?.difficulty,
      });
    });

    if (created.length === 0) return [];

    soundEngine.play('progress');
    markOfflineChange();
    setLastScheduleUndo({
      id: `undo-${stamp}`,
      label: params?.label || `Updated ${inferredDates.length} day schedule (${created.length} blocks)`,
      createdAt: new Date().toISOString(),
      schedule: prevSchedule,
    });

    setState((prev) => {
      const nextSchedule = [...keptSchedule, ...created];
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
        lastRebalanceSummary: `Replaced schedule across ${inferredDates.length} day(s) with ${created.length} detailed study blocks & breaks.`,
      };
    });

    return created;
  };

  const undoLastScheduleChange = (): boolean => {
    if (!lastScheduleUndo) return false;
    const restored = lastScheduleUndo.schedule;
    soundEngine.play('progress');
    markOfflineChange();
    setState((prev) => {
      saveCustomMentorGoals(restored);
      return {
        ...prev,
        schedule: restored,
        lastRebalanceSummary: `Undid: ${lastScheduleUndo.label}`,
      };
    });
    setLastScheduleUndo(null);
    return true;
  };

  const clearScheduleUndo = () => {
    setLastScheduleUndo(null);
  };

  const moveScheduleBlock = (
    blockId: string,
    targetDate: string,
    timeSlot?: string
  ): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return false;
    let found = false;
    markOfflineChange();
    setState((prev) => {
      const nextSchedule = prev.schedule.map((b) => {
        if (b.id !== blockId) return b;
        found = true;
        return {
          ...b,
          date: targetDate,
          timeSlot: timeSlot?.trim() || b.timeSlot,
          shiftedFrom: b.shiftedFrom ?? b.date,
        };
      });
      saveCustomMentorGoals(nextSchedule);
      return {
        ...prev,
        schedule: nextSchedule,
        lastRebalanceSummary: found
          ? `Moved study block to ${targetDate}${timeSlot ? ` (${timeSlot})` : ''}.`
          : prev.lastRebalanceSummary,
      };
    });
    soundEngine.play('progress');
    return true;
  };

  const updateScheduleBlockDuration = (
    blockId: string,
    durationMinutes: number
  ): boolean => {
    const safeMin = Math.max(15, Math.min(180, Math.round(durationMinutes)));
    markOfflineChange();
    setState((prev) => {
      const nextSchedule = prev.schedule.map((b) =>
        b.id === blockId ? { ...b, durationMinutes: safeMin } : b
      );
      saveCustomMentorGoals(nextSchedule);
      return { ...prev, schedule: nextSchedule };
    });
    soundEngine.play('tap');
    return true;
  };

  const removeScheduleBlock = (blockId: string) => {
    markOfflineChange();
    setState((prev) => {
      const nextSchedule = prev.schedule.filter((b) => b.id !== blockId);
      saveCustomMentorGoals(nextSchedule);
      return { ...prev, schedule: nextSchedule };
    });
    soundEngine.play('tap');
  };

  const logFocusMinutes = (minutes: number, dateStr?: string) => {
    markOfflineChange();
    const targetDate = dateStr ?? state.activeDate;
    setState((prev) => ({
      ...prev,
      focusMinutesByDate: {
        ...prev.focusMinutesByDate,
        [targetDate]: (prev.focusMinutesByDate[targetDate] ?? 0) + minutes,
      },
      completedDates: Array.from(
        new Set([...prev.completedDates, targetDate])
      ).sort(),
    }));
  };

  const togglePassageStep = (idx: number) => {
    markOfflineChange();
    setState((prev) => {
      const nextSteps = [...prev.englishLab.passageSteps];
      nextSteps[idx] = !nextSteps[idx];
      return {
        ...prev,
        englishLab: {
          ...prev.englishLab,
          passageSteps: nextSteps,
        },
      };
    });
  };

  const resetPassageSteps = () => {
    markOfflineChange();
    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        passageSteps: [false, false, false, false],
      },
    }));
  };

  const updatePassageField = (
    field: 'passageTopic' | 'passageSummaryLines' | 'passageAnswersDraft',
    value: string
  ) => {
    markOfflineChange();
    const maxLen =
      field === 'passageTopic'
        ? 200
        : field === 'passageSummaryLines'
        ? 4000
        : 6000;
    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        [field]: value.slice(0, maxLen),
      },
    }));
  };

  const updateWritingDraft = (key: WritingTemplateKey, value: string) => {
    markOfflineChange();
    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        writingDrafts: {
          ...prev.englishLab.writingDrafts,
          [key]: value.slice(0, 5000),
        },
      },
    }));
  };

  const resetWritingDraft = (key: WritingTemplateKey) => {
    markOfflineChange();
    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        writingDrafts: {
          ...prev.englishLab.writingDrafts,
          [key]: WRITING_TEMPLATES[key].starterTemplate,
        },
      },
    }));
  };

  const addMistakeEntry = (
    entry: Omit<EnglishMistakeEntry, 'id' | 'createdAt'>
  ) => {
    markOfflineChange();
    const newEntry: EnglishMistakeEntry = {
      ...entry,
      wrongSentence: entry.wrongSentence.slice(0, 600),
      cleanSentence: entry.cleanSentence.slice(0, 600),
      ruleNote: entry.ruleNote.slice(0, 400),
      id: `err-${Date.now()}`,
      createdAt: stateRef.current.activeDate,
    };

    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        mistakes: [newEntry, ...prev.englishLab.mistakes],
      },
    }));

    if (userRef.current && hasHydratedCloudRef.current) {
      setSyncStatus('saving');
      void createMistakeInCloud(userRef.current.uid, newEntry)
        .then(() => stampSynced())
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error ? err.message : 'Failed to save mistake to cloud.'
          );
        });
    }
  };

  const deleteMistakeEntry = (id: string) => {
    markOfflineChange();
    setState((prev) => ({
      ...prev,
      englishLab: {
        ...prev.englishLab,
        mistakes: prev.englishLab.mistakes.filter((m) => m.id !== id),
      },
    }));

    if (userRef.current && hasHydratedCloudRef.current) {
      setSyncStatus('saving');
      void deleteMistakeInCloud(userRef.current.uid, id)
        .then(() => stampSynced())
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error ? err.message : 'Failed to delete mistake in cloud.'
          );
        });
    }
  };

  const addMockTest = (entry: Omit<MockTestEntry, 'id'>) => {
    markOfflineChange();
    const newEntry: MockTestEntry = {
      ...entry,
      paperTitle: entry.paperTitle.slice(0, 180),
      lostMarks: entry.lostMarks.slice(0, 30),
      id: `mock-${Date.now()}`,
    };

    setState((prev) => ({
      ...prev,
      mockTests: [newEntry, ...prev.mockTests],
    }));

    if (userRef.current && hasHydratedCloudRef.current) {
      setSyncStatus('saving');
      void createMockInCloud(userRef.current.uid, newEntry)
        .then(() => stampSynced())
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error ? err.message : 'Failed to save mock test to cloud.'
          );
        });
    }
  };

  const deleteMockTest = (id: string) => {
    markOfflineChange();
    setState((prev) => ({
      ...prev,
      mockTests: prev.mockTests.filter((m) => m.id !== id),
    }));

    if (userRef.current && hasHydratedCloudRef.current) {
      setSyncStatus('saving');
      void deleteMockInCloud(userRef.current.uid, id)
        .then(() => stampSynced())
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error ? err.message : 'Failed to delete mock test in cloud.'
          );
        });
    }
  };

  const exportBackupJson = () => JSON.stringify(state, null, 2);

  const importBackupJson = (
    rawJson: string
  ): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<AppState>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.chapterProgress ||
        !Array.isArray(parsed.schedule)
      ) {
        return {
          ok: false,
          error:
            'Invalid backup file: missing chapterProgress or schedule data.',
        };
      }
      markOfflineChange();
      const fresh = createInitialState();
      const imported: AppState = {
        ...fresh,
        ...parsed,
        chapterProgress: {
          ...fresh.chapterProgress,
          ...parsed.chapterProgress,
        },
        englishLab: {
          ...fresh.englishLab,
          ...(parsed.englishLab ?? {}),
        },
      };
      setState(imported);
      if (userRef.current && hasHydratedCloudRef.current) {
        void seedInitialSubcollectionsInCloud(
          userRef.current.uid,
          imported.englishLab.mistakes,
          imported.mockTests
        );
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not parse JSON backup file.' };
    }
  };

  const resetAllData = () => {
    markOfflineChange();
    const fresh = createInitialState();
    setState(fresh);
  };

  const metrics = useMemo(() => {
    const subjectIds: SubjectId[] = [
      'maths',
      'science',
      'sst',
      'english',
      'kannada',
      'computer',
    ];
    const subjectMastery = {} as Record<
      SubjectId,
      { pct: number; completedStages: number; totalStages: number }
    >;

    let completedStages = 0;
    const totalStages = CHAPTERS.length * STAGE_ORDER.length;

    for (const sid of subjectIds) {
      const chs = CHAPTERS.filter((c) => c.subjectId === sid);
      const sTotal = chs.length * STAGE_ORDER.length;
      let sDone = 0;
      for (const ch of chs) {
        const prog = state.chapterProgress[ch.id];
        if (prog) {
          for (const st of STAGE_ORDER) {
            if (prog.stages[st]) sDone++;
          }
        }
      }
      completedStages += sDone;
      subjectMastery[sid] = {
        pct: sTotal === 0 ? 0 : Math.round((sDone / sTotal) * 100),
        completedStages: sDone,
        totalStages: sTotal,
      };
    }

    const overallMasteryPct =
      totalStages === 0
        ? 0
        : Math.round((completedStages / totalStages) * 100);

    const doneSet = new Set(state.completedDates);
    let streakDays = 0;
    let cursor = doneSet.has(state.activeDate)
      ? state.activeDate
      : addDays(state.activeDate, -1);
    while (doneSet.has(cursor)) {
      streakDays++;
      cursor = addDays(cursor, -1);
    }

    const latestMockPct =
      state.mockTests.length > 0
        ? Math.round(
            (state.mockTests[0].score / state.mockTests[0].maxMarks) * 100
          )
        : null;

    const mockBoost =
      state.mockTests.length > 0
        ? Math.round(
            (state.mockTests.reduce(
              (sum, m) => sum + m.score / m.maxMarks,
              0
            ) /
              state.mockTests.length) *
              20
          )
        : 0;
    const readinessPct =
      completedStages === 0
        ? 0
        : Math.min(100, Math.round(overallMasteryPct * 0.8 + mockBoost));

    const weakMap = new Map<
      string,
      {
        total: number;
        concept: number;
        silly: number;
        english: number;
        latestNote: string;
      }
    >();

    for (const mock of state.mockTests) {
      for (const lm of mock.lostMarks) {
        const entry = weakMap.get(lm.chapterId) ?? {
          total: 0,
          concept: 0,
          silly: 0,
          english: 0,
          latestNote: '',
        };
        entry.total += lm.marksLost;
        if (lm.reason === 'Concept Gap') entry.concept += lm.marksLost;
        if (lm.reason === 'Silly Mistake') entry.silly += lm.marksLost;
        if (lm.reason === 'English Framing') entry.english += lm.marksLost;
        if (lm.note) entry.latestNote = lm.note;
        weakMap.set(lm.chapterId, entry);
      }
    }

    const weakChapters: WeakChapterSummary[] = Array.from(weakMap.entries())
      .map(([chapterId, agg]) => {
        const ch = CHAPTER_MAP[chapterId];
        if (!ch) return null;
        let primaryReason: 'Concept Gap' | 'Silly Mistake' | 'English Framing' =
          'Concept Gap';
        if (agg.silly >= agg.concept && agg.silly >= agg.english) {
          primaryReason = 'Silly Mistake';
        } else if (agg.english >= agg.concept && agg.english >= agg.silly) {
          primaryReason = 'English Framing';
        }
        return {
          chapterId,
          chapterName: ch.name,
          subjectId: ch.subjectId,
          totalMarksLost: agg.total,
          conceptGapMarks: agg.concept,
          sillyMistakeMarks: agg.silly,
          englishFramingMarks: agg.english,
          primaryReason,
          latestNote: agg.latestNote,
        };
      })
      .filter((x): x is WeakChapterSummary => x !== null)
      .sort((a, b) => b.totalMarksLost - a.totalMarksLost);

    return {
      overallMasteryPct,
      completedStages,
      totalStages,
      subjectMastery,
      streakDays,
      latestMockPct,
      readinessPct,
      weakChapters,
    };
  }, [
    state.chapterProgress,
    state.completedDates,
    state.activeDate,
    state.mockTests,
  ]);

  const smartRepairQueue = useMemo<SmartRepairItem[]>(() => {
    const dismissedSet = new Set(dismissedRepairIds);
    return metrics.weakChapters
      .filter((w) => !dismissedSet.has(w.chapterId))
      .slice(0, 4)
      .map((w) => ({
        chapterId: w.chapterId,
        chapterName: w.chapterName,
        subjectId: w.subjectId,
        marksLost: w.totalMarksLost,
        reason: w.primaryReason,
        recommendedAction:
          w.primaryReason === 'English Framing'
            ? 'Practise 3-mark structured answer framing & keywords'
            : w.primaryReason === 'Silly Mistake'
            ? 'Drill MCQs + formula sign checks carefully'
            : 'Clear NCERT core concept & attempt 3 board PYQs',
      }));
  }, [metrics.weakChapters, dismissedRepairIds]);

  return (
    <StudyContext.Provider
      value={{
        state,
        authReady,
        user,
        syncStatus,
        syncError,
        lastSyncedTime,
        signInWithGoogle,
        signOutUser,
        syncNow,
        setTheme,
        toggleTheme,
        auraPreset,
        setAuraPreset,
        effectLevel,
        setEffectLevel,
        soundPack,
        setSoundPack,
        activeAuraSubject,
        setActiveAuraSubject,
        soundMuted,
        toggleSoundMute,
        browserAlertsEnabled,
        toggleBrowserAlerts,
        realTodayDate,
        isDateSyncedToToday: state.activeDate === realTodayDate,
        syncDateToToday,
        setActiveDate,
        toggleScheduleBlock,
        toggleChapterStage,
        updateChapterNotes,
        updateChapterVideoUrl,
        timer: {
          clockType: timerClockType,
          pomodoroPhase,
          pomodoroSettings,
          secondsLeft: timerSecondsLeft,
          totalSeconds: timerTotalSeconds,
          elapsedSeconds: timerElapsedSeconds,
          sessionActive: timerSessionActive,
          isRunning: timerRunning,
          linkedTaskId,
          notice: timerNotice,
        },
        selectTimerClockType,
        updatePomodoroSettings,
        switchPomodoroPhase,
        linkTaskToTimer,
        toggleTimerRun,
        resetTimerSession,
        completeTimerSession,
        isAttemptingTest,
        setAttemptingTest,
        activeExamSession,
        startExamSession,
        exitExamSession,
        isPlayingVideo,
        setPlayingVideo,
        timerCardInView,
        setTimerCardInView,
        rebalancePlan,
        rebuildRoadmapSchedule,
        addCustomGoalBlock,
        applyBalancedMentorBlocks,
        replaceMultiDaySchedule,
        deleteScheduleBlocks,
        deleteScheduleByDates,
        lastScheduleUndo,
        undoLastScheduleChange,
        clearScheduleUndo,
        moveScheduleBlock,
        updateScheduleBlockDuration,
        removeScheduleBlock,
        logFocusMinutes,
        togglePassageStep,
        resetPassageSteps,
        updatePassageField,
        updateWritingDraft,
        resetWritingDraft,
        addMistakeEntry,
        deleteMistakeEntry,
        addMockTest,
        deleteMockTest,
        wrongQuestions,
        recordWrongQuestions,
        markWrongQuestionMastered,
        removeWrongQuestion,
        englishProfile,
        saveEnglishDiagnosticResult,
        toggleEnglishLessonComplete,
        addEnglishCustomLesson,
        deleteEnglishCustomLesson,
        markCustomLessonCompleted,
        smartRepairQueue,
        dismissSmartRepair,
        exportBackupJson,
        importBackupJson,
        resetAllData,
        metrics,
      }}
    >
      {children}
    </StudyContext.Provider>
  );
};

export function useStudyStore(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudyStore must be used inside StudyProvider');
  return ctx;
}
