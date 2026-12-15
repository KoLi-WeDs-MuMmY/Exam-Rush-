export type SubjectId =
  | 'maths'
  | 'science'
  | 'sst'
  | 'english'
  | 'kannada'
  | 'computer';

export type WorkaroundStage =
  | 'concept'
  | 'pyq'
  | 'ncertScan'
  | 'writtenRecall';

export interface SubjectMeta {
  id: SubjectId;
  name: string;
  code: string;
  theoryMarks: number;
  accentColor: string;
  accentText: string;
  scheduleRule: string;
}

export interface WorkaroundGuide {
  conceptTip: string;
  pyqTarget: string;
  ncertFocus: string;
  recallDrill: string;
}

export type ChapterDifficulty = 'easy' | 'medium' | 'hard';

export interface ChapterItem {
  id: string;
  subjectId: SubjectId;
  unitOrBook: string;
  name: string;
  weightageLabel: string;
  isHighWeightage: boolean;
  difficulty: ChapterDifficulty;
  recommendedTeacher: string;
  targetVideoMinutes: number;
  workaround: WorkaroundGuide;
}

export interface ChapterProgress {
  stages: Record<WorkaroundStage, boolean>;
  notes: string;
  videoUrl?: string;
}

export type StudyPhase = 'phase1' | 'phase2' | 'sprint10';

export type ScheduleTaskKind = WorkaroundStage | 'mock' | 'englishMicro' | 'sundayEnglish';

export interface ScheduleBlock {
  id: string;
  date: string; // YYYY-MM-DD
  timeSlot: string;
  durationMinutes: number;
  subjectId: SubjectId;
  chapterId?: string;
  chapterName: string;
  kind: ScheduleTaskKind;
  stageLabel: string;
  targetOutput: string;
  completed: boolean;
  shiftedFrom?: string;
  difficulty?: ChapterDifficulty;
  recommendedTeacher?: string;
  videoSliceLabel?: string;
  isRevisionPass?: boolean;
  weeklyTestNumber?: 1 | 2;
  testScopeChapterIds?: string[];
  breakAfterMinutes?: number;
}

export interface VideoTimestampMarker {
  id: string;
  seconds: number;
  timeLabel: string;
  topic: string;
  takeaway?: string;
}

export interface VideoNotesLogEntry {
  videoId: string;
  chapterId: string;
  videoTitle: string;
  videoAuthor?: string;
  generatedAt: string;
  modelUsed: string;
  hasTimestampMarkers: boolean;
}

export type FlashcardConfidence = 'again' | 'good' | 'easy';

export interface MorningFlashcardItem {
  id: string;
  subjectId: SubjectId;
  chapterId?: string;
  chapterName: string;
  frontPrompt: string;
  backAnswer: string;
  examTip?: string;
  sourceLabel: string;
  timesReviewed?: number;
  requeuedCount?: number;
}

export interface FlashcardSrsMemory {
  ease: number;
  intervalDays: number;
  nextReviewDate: string;
  lapses: number;
  lastRatedAt: string;
}

export interface MorningRevisionSessionState {
  date: string;
  completed: boolean;
  completedAt?: string;
  deckTitle: string;
  cards: MorningFlashcardItem[];
  reviewedCardIds: string[];
  againCount: number;
}

export interface EnglishMistakeEntry {
  id: string;
  category: 'Grammar' | 'Spelling' | 'Sentence Framing' | 'Format';
  wrongSentence: string;
  cleanSentence: string;
  ruleNote: string;
  createdAt: string;
}

export type WritingTemplateKey = 'editor' | 'enquiry' | 'analytical';

export interface LostMarkEntry {
  id: string;
  chapterId: string;
  marksLost: number;
  reason: 'Concept Gap' | 'Silly Mistake' | 'English Framing';
  note: string;
}

export interface MockTestEntry {
  id: string;
  subjectId: SubjectId;
  paperTitle: string;
  date: string;
  score: number;
  maxMarks: number;
  lostMarks: LostMarkEntry[];
}

export type TimerMode = 'focus50' | 'break10' | 'english15' | 'mock180';

export type TimerClockType = 'pomodoro' | 'stopwatch';
export type PomodoroPhase = 'focus' | 'break';

export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
}

export type ThemeId = 'dark' | 'light' | 'obsidian' | 'emerald' | 'amber';
export type AuraPresetId = 'none' | 'sapphire' | 'teal' | 'amber' | 'violet' | 'subject';
export type EffectLevel = 'luminous' | 'balanced' | 'minimal';
export type SoundPackId = 'auto' | 'crystal' | 'warm' | 'organic' | 'crisp';

export interface AppState {
  version: number;
  theme: ThemeId;
  activeDate: string; // YYYY-MM-DD
  chapterProgress: Record<string, ChapterProgress>;
  schedule: ScheduleBlock[];
  rebalanceCount: number;
  lastRebalanceSummary: string | null;
  completedDates: string[];
  focusMinutesByDate: Record<string, number>;
  englishLab: {
    passageSteps: boolean[];
    passageTopic: string;
    passageSummaryLines: string;
    passageAnswersDraft: string;
    writingDrafts: Record<WritingTemplateKey, string>;
    mistakes: EnglishMistakeEntry[];
  };
  mockTests: MockTestEntry[];
}

export type HomeSubView = 'hub' | 'timer' | 'goals' | 'practice' | 'ai-helper' | 'drill';

export type AiModelChoice = 'lite' | 'flash';

export interface StepMarkBreakdown {
  step: string;
  marksAwarded: number;
  maxMarks: number;
  feedback: string;
}

export type DifficultyRank = 'board' | 'exemplar' | 'hots';

export type QuestionDiagramSpec =
  | {
      kind: 'triangle_bpt';
      labels: {
        top?: string;
        left?: string;
        right?: string;
        d?: string;
        e?: string;
        ad?: string;
        db?: string;
        ae?: string;
        ec?: string;
        de?: string;
        bc?: string;
      };
      note?: string;
    }
  | {
      kind: 'right_triangle_trig';
      labels: {
        height?: string;
        base?: string;
        angle1?: string;
        angle2?: string;
        stepDist?: string;
        hyp?: string;
        caption?: string;
      };
    }
  | {
      kind: 'circle_tangents';
      variant: 'two_tangents' | 'concentric_chord' | 'quad_circumscribed' | 'diameter_tangents';
      labels: Record<string, string>;
    }
  | {
      kind: 'sector_shaded';
      variant: 'sector' | 'segment' | 'triangle_sector_overlap';
      radius: string;
      angleDeg: string;
      side?: string;
      caption?: string;
    }
  | {
      kind: 'composite_solid';
      variant: 'cylinder_cone' | 'hemisphere_cone' | 'cylinder_hemispheres' | 'cube_hemisphere';
      dims: Record<string, string>;
    }
  | {
      kind: 'coordinate_grid';
      points: { label: string; x: number; y: number }[];
      connect?: boolean;
      segmentLabel?: string;
    }
  | {
      kind: 'parabola_zeros';
      aSign: 1 | -1;
      roots: number[];
      yInt?: number;
      caption?: string;
    }
  | {
      kind: 'linear_lines';
      relation: 'intersecting' | 'parallel' | 'coincident';
      eq1: string;
      eq2: string;
    }
  | {
      kind: 'stats_table';
      headers: string[];
      rows: string[][];
    };

export interface PracticeQuestion {
  id: string;
  marks: number;
  questionText: string;
  hint: string;
  keyPoints: string[];
  modelAnswer: string;
  diagram?: QuestionDiagramSpec;
  difficultyRank?: DifficultyRank;
}

export interface PracticeGradeResult {
  scoreAwarded: number;
  maxMarks: number;
  verdict: string;
  conceptFeedback: string;
  englishFix: string;
  improvedAnswer: string;
  stepBreakdown?: StepMarkBreakdown[];
  modelUsed?: string;
}

export type AiHelperMode = 'explain' | 'english_fix' | 'grade_answer' | 'ask';

export interface AiHelperMessage {
  id: string;
  role: 'user' | 'assistant';
  mode: AiHelperMode;
  text: string;
  imageThumb?: string;
  modelUsed?: string;
}

export interface AiChatThread {
  id: string;
  title: string;
  subjectId: SubjectId;
  chapterId: string;
  mode: AiHelperMode;
  updatedAt: number;
  messages: AiHelperMessage[];
}

export interface McqQuestion {
  id: string;
  subjectId?: SubjectId;
  chapterId?: string;
  chapterName: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface BankMcqQuestion {
  id: string;
  subjectId: SubjectId;
  chapterId: string;
  yearTag: string;
  difficultyRank?: DifficultyRank;
  sourceRef?: string;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  diagram?: QuestionDiagramSpec;
}

export interface BankPyqQuestion {
  id: string;
  subjectId: SubjectId;
  chapterId: string;
  marks: 1 | 2 | 3 | 5;
  yearTag: string;
  difficultyRank?: DifficultyRank;
  sourceRef?: string;
  questionText: string;
  hint: string;
  keyPoints: string[];
  modelAnswer: string;
  diagram?: QuestionDiagramSpec;
}

export interface WrongQuestionEntry {
  id: string;
  source: 'mcq' | 'pyq' | 'custom' | 'english_diagnostic';
  subjectId: SubjectId;
  chapterId: string;
  chapterName: string;
  type: 'mcq' | 'written';
  marks: number;
  questionText: string;
  options?: string[];
  correctIndex?: number;
  studentAnswer: string;
  correctAnswer: string;
  explanation: string;
  hint?: string;
  keyPoints?: string[];
  createdAt: string;
  lastPracticedAt?: string;
  wrongCount: number;
  mastered: boolean;
}

export type EnglishGrammarPillar =
  | 'tenses'
  | 'modals'
  | 'determiners'
  | 'concord'
  | 'reported';

export interface EnglishDiagnosticQuestion {
  id: string;
  pillar: EnglishGrammarPillar;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface EnglishGrammarLesson {
  id: string;
  pillar: EnglishGrammarPillar;
  title: string;
  quickFormula: string;
  rules: string[];
  boardTraps: string[];
  examples: { wrong: string; clean: string; why: string }[];
}

export interface EnglishCustomLesson {
  id: string;
  title: string;
  pillar: EnglishGrammarPillar | 'sentence_framing';
  summary: string;
  rules: string[];
  examples: { wrong: string; clean: string; why: string }[];
  drills: {
    id: string;
    questionText: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }[];
  createdAt: string;
  completed?: boolean;
}

export interface EnglishStudyProfile {
  diagnosticTakenAt: string | null;
  diagnosticScore: number | null;
  diagnosticMax: number | null;
  pillarScores: Record<EnglishGrammarPillar, { correct: number; total: number }>;
  completedLessonIds: string[];
  customLessons: EnglishCustomLesson[];
}

export type EnglishLiteratureBook =
  | 'first_flight_prose'
  | 'first_flight_poetry'
  | 'footprints';

export interface EnglishLiteratureEntry {
  id: string;
  book: EnglishLiteratureBook;
  chapterNumber: string;
  title: string;
  authorOrPoet: string;
  linkedChapterId: string;
  summaryPoints: string[];
  centralTheme: string;
  keyQuotes: string[];
  poeticDevices?: string[];
  answerBlueprint: {
    extractTip: string;
    short40Words: string;
    long100Words: string;
  };
}

export interface FormulaCard {
  id: string;
  subjectId: 'maths' | 'science';
  chapterId: string;
  chapterName: string;
  title: string;
  formulaLatex: string;
  variablesNote: string;
  boardTrap: string;
}

export interface DiagramHotspot {
  id: string;
  label: string;
  x: number; // 0..100 SVG viewBox percent
  y: number; // 0..100 SVG viewBox percent
  role: string;
}

export interface ScienceDiagramSpec {
  id: string;
  chapterId: string;
  title: string;
  subtitle: string;
  boardFrequency: string;
  svgKind: 'heart' | 'nephron' | 'reflex' | 'concave_mirror' | 'circuit';
  hotspots: DiagramHotspot[];
}

export interface SstMapLocation {
  id: string;
  category: 'history' | 'dams' | 'minerals_power' | 'ports_airports' | 'tech_parks';
  chapterId: string;
  name: string;
  stateLabel: string;
  x: number; // 0..100 on India SVG viewBox
  y: number; // 0..100 on India SVG viewBox
  boardTip: string;
}

export interface SmartRepairItem {
  chapterId: string;
  chapterName: string;
  subjectId: SubjectId;
  marksLost: number;
  reason: 'Concept Gap' | 'Silly Mistake' | 'English Framing';
  recommendedAction: string;
}

export type ExamSourceType =
  | 'mcq'
  | 'pyq'
  | 'custom'
  | 'mistake_retry'
  | 'english_diagnostic';

export interface ExamSessionQuestion {
  id: string;
  type: 'mcq' | 'written';
  marks: number;
  subjectId: SubjectId;
  chapterId: string;
  chapterName: string;
  yearTag?: string;
  difficultyRank?: DifficultyRank;
  sourceRef?: string;
  pillar?: EnglishGrammarPillar;
  questionText: string;
  options?: string[];
  correctIndex?: number;
  hint?: string;
  keyPoints?: string[];
  modelAnswer: string;
  explanation: string;
  diagram?: QuestionDiagramSpec;
}

export interface ExamSessionConfig {
  id: string;
  title: string;
  subtitle: string;
  source: ExamSourceType;
  subjectId: SubjectId;
  difficultyTier: string;
  items: ExamSessionQuestion[];
  onCompleteCallbackId?: string;
}

export type MockSubView = 'hub' | 'mcq' | 'pyq' | 'recent' | 'custom';

export interface CustomExamEntry {
  id: string;
  weekNumber: number;
  date: string; // YYYY-MM-DD
  subjectId: SubjectId;
  title: string;
  maxMarks: number;
}

export type AdaptiveDifficultyTier = 'easy' | 'medium' | 'hard' | 'expert' | 'adaptive' | 'foundation' | 'challenge';

export interface CustomTestItem {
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
}

export interface TestReviewItem {
  id: string;
  type: 'mcq' | 'written';
  chapterName: string;
  questionText: string;
  maxMarks: number;
  awardedMarks: number;
  studentAnswer: string;
  photoThumb?: string;
  correctAnswer: string;
  explanation: string;
  englishFix?: string;
  stepBreakdown?: StepMarkBreakdown[];
  diagram?: QuestionDiagramSpec;
}

export interface SavedTestReview {
  id: string;
  mockLogId?: string;
  title: string;
  date: string;
  subjectId: SubjectId;
  score: number;
  maxMarks: number;
  difficultyTier: string;
  source: 'custom' | 'pyq' | 'mcq' | 'manual' | 'mistake_retry' | 'english_diagnostic';
  items: TestReviewItem[];
}

export type MentorSlamLevel = 'none' | 'nudge' | 'slam' | 'critical';

export type MentorActionType =
  | 'mark_block_done'
  | 'move_block_to_date'
  | 'add_today_goal'
  | 'plan_balanced_blocks'
  | 'replace_multi_day_schedule'
  | 'delete_blocks'
  | 'delete_date_schedule'
  | 'update_block_duration'
  | 'rebalance_overdue'
  | 'create_notification';

export interface MentorPlannedBlock {
  date?: string;
  timeSlot?: string;
  subjectId: SubjectId;
  chapterId?: string;
  title: string;
  durationMinutes: number;
  kind?: ScheduleTaskKind;
  stageLabel?: string;
  targetOutput?: string;
  videoSliceLabel?: string;
  breakAfterMinutes?: number;
}

export interface MentorAction {
  id: string;
  type: MentorActionType;
  label: string;
  reason?: string;
  blockId?: string;
  blockIds?: string[];
  targetDate?: string;
  targetDates?: string[];
  dateRangeStart?: string;
  dateRangeEnd?: string;
  timeSlot?: string;
  subjectId?: SubjectId;
  chapterId?: string;
  title?: string;
  durationMinutes?: number;
  stageLabel?: string;
  targetOutput?: string;
  videoSliceLabel?: string;
  replaceExistingOnTargetDates?: boolean;
  requiresConfirm?: boolean;
  plannedBlocks?: MentorPlannedBlock[];
  notificationTitle?: string;
  notificationBody?: string;
  triggerTimeHHMM?: string;
  applied?: boolean;
}

export interface ScheduleUndoSnapshot {
  id: string;
  label: string;
  createdAt: string;
  schedule: ScheduleBlock[];
}

export interface MentorChatMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  createdAt: string;
  slamLevel?: MentorSlamLevel;
  modelUsed?: string;
  actions?: MentorAction[];
}

export interface MentorPopupPayload {
  id: string;
  headline: string;
  message: string;
  slamLevel: MentorSlamLevel;
  createdAt: string;
  source: 'daily_audit' | 'custom_alarm' | 'inactivity_slam' | 'chat';
  actions?: MentorAction[];
}

export interface CustomMentorNotification {
  id: string;
  title: string;
  body: string;
  timeHHMM: string; // "HH:MM" 24-hour
  repeatDaily: boolean;
  enabled: boolean;
  lastTriggeredDate?: string; // YYYY-MM-DD
  createdBy: 'user' | 'mentor';
}

export interface DailyAuditRecord {
  date: string; // YYYY-MM-DD
  checkedAt: string;
  slamLevel: MentorSlamLevel;
  headline: string;
  summary: string;
  modelUsed?: string;
  actions?: MentorAction[];
}

export interface CheatSheetEntry {
  id: string;
  subjectId: SubjectId;
  category: string;
  title: string;
  quickFormulaOrRule: string;
  keyPoints: string[];
  boardTrap: string;
}

