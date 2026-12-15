import { CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { addDays, ROADMAP_END_DATE } from './scheduleGenerator';
import {
  AppState,
  CustomMentorNotification,
  DailyAuditRecord,
  HomeSubView,
  MentorAction,
  MentorChatMessage,
  MentorPopupPayload,
  MentorSlamLevel,
  SubjectId,
} from '../types/study';
import { NavTab } from '../components/TopNav';

const CHAT_KEY = 'cbse10_mentor_chat_v1';
const NOTIFICATIONS_KEY = 'cbse10_mentor_notifications_v1';
const DAILY_AUDIT_KEY = 'cbse10_mentor_daily_audit_v1';
const LAST_INACTIVITY_SLAM_KEY = 'cbse10_mentor_inactivity_slam_v1';

export const MENTOR_UPDATED_EVENT = 'cbse10-mentor-updated';
export const MENTOR_POPUP_EVENT = 'cbse10-mentor-popup';

const DEFAULT_NOTIFICATIONS: CustomMentorNotification[] = [
  {
    id: 'preset-evening-check',
    title: 'Evening Board Check',
    body: 'Have you started today’s top goal block? Open Command Center and lock 25m focus.',
    timeHHMM: '18:30',
    repeatDaily: true,
    enabled: true,
    createdBy: 'mentor',
  },
  {
    id: 'preset-night-audit',
    title: 'Nightly Progress Audit',
    body: 'Coach Arjun is checking your completed goals before sleep. Finish pending blocks!',
    timeHHMM: '21:15',
    repeatDaily: true,
    enabled: true,
    createdBy: 'mentor',
  },
];

function emitMentorUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MENTOR_UPDATED_EVENT));
  }
}

export function dispatchMentorPopup(popup: MentorPopupPayload) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MENTOR_POPUP_EVENT, { detail: popup }));
  }
}

export function loadMentorChat(): MentorChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MentorChatMessage[]).slice(-30) : [];
  } catch {
    return [];
  }
}

export function saveMentorChat(messages: MentorChatMessage[]) {
  try {
    localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-30)));
    emitMentorUpdated();
  } catch {
    // Ignore quota errors
  }
}

export function loadCustomNotifications(): CustomMentorNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) return DEFAULT_NOTIFICATIONS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomMentorNotification[]) : DEFAULT_NOTIFICATIONS;
  } catch {
    return DEFAULT_NOTIFICATIONS;
  }
}

export function saveCustomNotifications(items: CustomMentorNotification[]) {
  try {
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(items.slice(0, 20)));
    emitMentorUpdated();
  } catch {
    // Ignore quota errors
  }
}

export function loadDailyAudit(): DailyAuditRecord | null {
  try {
    const raw = localStorage.getItem(DAILY_AUDIT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DailyAuditRecord;
  } catch {
    return null;
  }
}

export function saveDailyAudit(record: DailyAuditRecord) {
  try {
    localStorage.setItem(DAILY_AUDIT_KEY, JSON.stringify(record));
    emitMentorUpdated();
  } catch {
    // Ignore quota errors
  }
}

export function getLastInactivitySlamDate(): string {
  try {
    return localStorage.getItem(LAST_INACTIVITY_SLAM_KEY) ?? '';
  } catch {
    return '';
  }
}

export function markInactivitySlamDate(dateStr: string) {
  try {
    localStorage.setItem(LAST_INACTIVITY_SLAM_KEY, dateStr);
  } catch {
    // Ignore
  }
}

export async function requestMentorNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      perm = 'denied';
    }
  }
  if (perm === 'granted' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const regAny = reg as unknown as {
        periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
      };
      if (regAny.periodicSync) {
        await regAny.periodicSync.register('mentor-daily-check', {
          minInterval: 12 * 60 * 60 * 1000,
        });
      }
    } catch {
      // Periodic background sync is optional and unsupported on many browsers
    }
  }
  return perm;
}

export async function sendBrowserOrSwNotification(
  title: string,
  body: string,
  tag = 'cbse10-mentor'
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body,
          tag,
          icon: '/favicon.ico',
          badge: '/favicon.ico',
        });
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

export interface MentorSnapshot {
  activeTab: NavTab;
  homeSubView: HomeSubView;
  activeDate: string;
  currentTimeLocal: string;
  activeSubjectName?: string;
  activeChapterName?: string;
  todayCompletedCount: number;
  todayTotalCount: number;
  overdueCount: number;
  focusMinutesToday: number;
  streakDays: number;
  readinessPct: number;
  recentMockAvg: number | null;
  weakChapters: string[];
  todayBlocks: Array<{
    id: string;
    subjectName: string;
    chapterName: string;
    title: string;
    timeSlot: string;
    durationMinutes: number;
    completed: boolean;
  }>;
  overdueBlocks: Array<{
    id: string;
    date: string;
    subjectName: string;
    chapterName: string;
    title: string;
    timeSlot: string;
    durationMinutes: number;
  }>;
  upcomingDays: Array<{
    date: string;
    blockCount: number;
    pendingCount: number;
    totalMinutes: number;
    subjects: string[];
  }>;
}

export function buildMentorScreenSnapshot(params: {
  state: AppState;
  realTodayDate: string;
  activeTab: NavTab;
  homeSubView: HomeSubView;
  activeChapterId: string | null;
  streakDays: number;
  readinessPct: number;
  weakChapterNames: string[];
}): MentorSnapshot {
  const { state, realTodayDate, activeTab, homeSubView, activeChapterId } = params;
  const activeCh = activeChapterId ? CHAPTER_MAP[activeChapterId] : undefined;
  const todayList = state.schedule.filter((b) => b.date === state.activeDate);
  const overdueList = state.schedule.filter(
    (b) => b.date < realTodayDate && !b.completed
  );
  const recentMocks = state.mockTests.slice(0, 4);
  const recentMockAvg =
    recentMocks.length > 0
      ? Math.round(
          (recentMocks.reduce((acc, m) => acc + m.score / Math.max(1, m.maxMarks), 0) /
            recentMocks.length) *
            100
        )
      : null;

  const upcomingDays: MentorSnapshot['upcomingDays'] = [];
  for (let offset = 0; offset < 7; offset++) {
    const d = addDays(state.activeDate, offset);
    if (d > ROADMAP_END_DATE) break;
    const dayBlocks = state.schedule.filter((b) => b.date === d);
    const subjSet = new Set(
      dayBlocks.map((b) => SUBJECT_MAP[b.subjectId]?.name ?? b.subjectId)
    );
    upcomingDays.push({
      date: d,
      blockCount: dayBlocks.length,
      pendingCount: dayBlocks.filter((b) => !b.completed).length,
      totalMinutes: dayBlocks.reduce((acc, b) => acc + b.durationMinutes, 0),
      subjects: Array.from(subjSet),
    });
  }

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');

  return {
    activeTab,
    homeSubView,
    activeDate: state.activeDate,
    currentTimeLocal: `${hh}:${mm}`,
    activeSubjectName: activeCh ? SUBJECT_MAP[activeCh.subjectId].name : undefined,
    activeChapterName: activeCh?.name,
    todayCompletedCount: todayList.filter((b) => b.completed).length,
    todayTotalCount: todayList.length,
    overdueCount: overdueList.length,
    focusMinutesToday: state.focusMinutesByDate[state.activeDate] ?? 0,
    streakDays: params.streakDays,
    readinessPct: params.readinessPct,
    recentMockAvg,
    weakChapters: params.weakChapterNames.slice(0, 6),
    todayBlocks: todayList.slice(0, 10).map((b) => ({
      id: b.id,
      subjectName: SUBJECT_MAP[b.subjectId]?.name ?? b.subjectId,
      chapterName: b.chapterName,
      title: b.targetOutput,
      timeSlot: b.timeSlot,
      durationMinutes: b.durationMinutes,
      completed: b.completed,
    })),
    overdueBlocks: overdueList.slice(0, 8).map((b) => ({
      id: b.id,
      date: b.date,
      subjectName: SUBJECT_MAP[b.subjectId]?.name ?? b.subjectId,
      chapterName: b.chapterName,
      title: b.targetOutput,
      timeSlot: b.timeSlot,
      durationMinutes: b.durationMinutes,
    })),
    upcomingDays,
  };
}

export interface MentorApiResult {
  reply: string;
  slamLevel: MentorSlamLevel;
  popupHeadline: string;
  popupMessage: string;
  actions: MentorAction[];
  modelUsed?: string;
  fallbackSwitched?: boolean;
}

export function buildLocalFallbackAudit(snapshot: MentorSnapshot): MentorApiResult {
  const pendingToday = snapshot.todayTotalCount - snapshot.todayCompletedCount;
  const actions: MentorAction[] = [];

  if (snapshot.overdueCount > 0) {
    actions.push({
      id: `local-rebalance-${Date.now()}`,
      type: 'rebalance_overdue',
      label: `Rebalance ${snapshot.overdueCount} Overdue Blocks`,
      reason: 'Clears your backlog into upcoming lighter slots automatically.',
    });
  }

  if (snapshot.focusMinutesToday === 0 && pendingToday > 0) {
    const firstPending = snapshot.todayBlocks.find((b) => !b.completed);
    return {
      reply: `0 minutes logged today and ${pendingToday} goals still untouched? Board exams don’t accept "I’ll start after dinner." Start with "${
        firstPending?.chapterName ?? 'Today’s first block'
      }" right now—just 25 minutes on the clock.`,
      slamLevel: snapshot.overdueCount > 2 ? 'critical' : 'slam',
      popupHeadline: '0m Focus Today. Get Off Auto-Pilot.',
      popupMessage: `${pendingToday} goals waiting today${
        snapshot.overdueCount > 0 ? ` + ${snapshot.overdueCount} overdue` : ''
      }. Knock out "${firstPending?.chapterName ?? 'your top goal'}" first.`,
      actions,
    };
  }

  if (pendingToday === 0 && snapshot.todayTotalCount > 0) {
    return {
      reply: `All ${snapshot.todayTotalCount} blocks cleared today with ${snapshot.focusMinutesToday} focus minutes. Don’t relax too soon—review weak spots or lock a 25m Maths PYQ sprint.`,
      slamLevel: 'none',
      popupHeadline: 'Today’s Checklist Cleared!',
      popupMessage: `${snapshot.focusMinutesToday}m focus locked today. Ready for a bonus 90+ sprint?`,
      actions: [
        {
          id: `local-bonus-${Date.now()}`,
          type: 'add_today_goal',
          label: 'Add 25m Bonus PYQ Sprint',
          subjectId: 'maths' as SubjectId,
          title: '25m High-Yield Board PYQ Speed Drill',
          durationMinutes: 25,
          timeSlot: '20:30 - 20:55',
          reason: 'Push above 90% accuracy while momentum is high.',
        },
      ],
    };
  }

  return {
    reply: `${snapshot.todayCompletedCount}/${snapshot.todayTotalCount} goals done and ${snapshot.focusMinutesToday}m focused. Finish the remaining ${pendingToday} block(s) before wrapping up tonight.`,
    slamLevel: snapshot.overdueCount > 0 ? 'slam' : 'nudge',
    popupHeadline: `${pendingToday} Goal${pendingToday > 1 ? 's' : ''} Still Open Today`,
    popupMessage: `${snapshot.focusMinutesToday}m logged so far. Stay locked until today’s checklist hits 100%.`,
    actions,
  };
}

export async function callMentorApi(params: {
  mode: 'daily_audit' | 'chat';
  snapshot: MentorSnapshot;
  userMessage?: string;
  history?: Array<{ role: 'user' | 'mentor'; text: string }>;
}): Promise<MentorApiResult> {
  const resp = await fetch('/api/ai/mentor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: params.mode,
      snapshot: params.snapshot,
      userMessage: params.userMessage ?? '',
      history: params.history ?? [],
    }),
  });

  const data = (await resp.json()) as MentorApiResult & { error?: string };
  if (!resp.ok || !data.reply) {
    throw new Error(data.error || 'Coach Arjun is temporarily busy.');
  }
  return data;
}
