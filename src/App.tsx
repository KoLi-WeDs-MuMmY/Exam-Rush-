/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Flame, RotateCcw, X } from 'lucide-react';
import { useHardwareBack } from './hooks/useHardwareBack';
import { AiMentorDrawer } from './components/AiMentorDrawer';
import { BackupModal } from './components/BackupModal';
import { ChapterGuideModal } from './components/ChapterGuideModal';
import { ChapterMatrixView } from './components/ChapterMatrixView';
import { DynamicIslandTimer } from './components/DynamicIslandTimer';
import { EnglishRepairLabView } from './components/EnglishRepairLabView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FullScreenExamArena } from './components/FullScreenExamArena';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { MentorPopupHost } from './components/MentorPopupHost';
import { MockLogView } from './components/MockLogView';
import { MorningFlashcardsGateModal } from './components/MorningFlashcardsGateModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PdfNotesPreviewModal } from './components/PdfNotesPreviewModal';
import { PrintChapterSheet } from './components/PrintChapterSheet';
import { RoadmapView } from './components/RoadmapView';
import { TodayMissionView } from './components/TodayMissionView';
import { NavTab, TopNav } from './components/TopNav';
import { WorkspaceSettingsModal } from './components/WorkspaceSettingsModal';
import { SUBJECT_MAP } from './data/curriculum';
import { resolveTopicVideo } from './data/teacherVideos';
import { StudyProvider, useStudyStore } from './store/useStudyStore';
import {
  CustomMentorNotification,
  HomeSubView,
  MentorAction,
  ScheduleBlock,
} from './types/study';
import { subscribeVideoTimestampJump } from './utils/aiChapterNotes';
import { queueTargets, resolveTargetsFromBlocks } from './utils/aiPrepPipeline';
import { findBestMatchingChapter } from './utils/chapterMatcher';
import {
  buildLocalFallbackAudit,
  buildMentorScreenSnapshot,
  callMentorApi,
  dispatchMentorPopup,
  getLastInactivitySlamDate,
  loadCustomNotifications,
  loadDailyAudit,
  markInactivitySlamDate,
  saveCustomNotifications,
  saveDailyAudit,
  sendBrowserOrSwNotification,
} from './utils/mentorEngine';
import { isMorningRevisionDoneForDate } from './utils/morningFlashcards';
import { subscribePdfNotesPreview } from './utils/pdfExport';
import { soundEngine } from './utils/soundEngine';

const CommandWorkspace: React.FC = () => {
  const {
    state,
    metrics,
    timer,
    realTodayDate,
    browserAlertsEnabled,
    user,
    syncError,
    syncNow,
    setActiveDate,
    toggleScheduleBlock,
    rebalancePlan,
    addCustomGoalBlock,
    applyBalancedMentorBlocks,
    replaceMultiDaySchedule,
    deleteScheduleBlocks,
    deleteScheduleByDates,
    lastScheduleUndo,
    undoLastScheduleChange,
    clearScheduleUndo,
    updateChapterVideoUrl,
    moveScheduleBlock,
    updateScheduleBlockDuration,
    setActiveAuraSubject,
    activeExamSession,
  } = useStudyStore();

  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [homeSubView, setHomeSubView] = useState<HomeSubView>('hub');
  const [modalChapterId, setModalChapterId] = useState<string | null>(null);
  const [pdfPreviewChapterId, setPdfPreviewChapterId] = useState<string | null>(null);
  const [practiceChapterId, setPracticeChapterId] = useState<string | null>(null);
  const [aiChapterId, setAiChapterId] = useState<string | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(false);
  const [runningDailyAudit, setRunningDailyAudit] = useState(false);
  const [morningGateOpen, setMorningGateOpen] = useState<boolean>(
    () => !isMorningRevisionDoneForDate(realTodayDate)
  );
  const [morningReplayOpen, setMorningReplayOpen] = useState<boolean>(false);
  const [exitHintVisible, setExitHintVisible] = useState(false);
  const runningDailyRef = useRef(false);
  const lastBackPressRef = useRef(0);
  const exitHintTimerRef = useRef<number | null>(null);

  // Re-lock automatically if realTodayDate rolls past midnight while app is open
  useEffect(() => {
    if (!isMorningRevisionDoneForDate(realTodayDate)) {
      setMorningGateOpen(true);
    }
  }, [realTodayDate]);

  // Keep Subject Aura synced with the student's active subject/chapter focus
  useEffect(() => {
    const chId = modalChapterId ?? practiceChapterId ?? aiChapterId;
    if (chId) {
      const ch = findBestMatchingChapter(chId);
      if (ch) {
        setActiveAuraSubject(ch.subjectId);
        return;
      }
    }
    if (activeTab === 'english') {
      setActiveAuraSubject('english');
      return;
    }
    const nextPending = state.schedule.find(
      (b) => b.date === state.activeDate && !b.completed
    );
    setActiveAuraSubject(nextPending?.subjectId ?? null);
  }, [
    modalChapterId,
    practiceChapterId,
    aiChapterId,
    activeTab,
    state.schedule,
    state.activeDate,
    setActiveAuraSubject,
  ]);

  // Subscribe to PDF Notes Preview triggers
  useEffect(() => {
    return subscribePdfNotesPreview((chId) => {
      setPdfPreviewChapterId(chId);
    });
  }, []);

  // Route timestamp jumps from Mastery Saved Notes / PDF Modal to the chapter player
  useEffect(() => {
    return subscribeVideoTimestampJump((req) => {
      if (!req.chapterId) return;
      const onTodayGoalAlready = activeTab === 'today' && homeSubView === 'goals';
      if (onTodayGoalAlready || modalChapterId === req.chapterId) {
        return;
      }
      const matchingBlock = state.schedule.find(
        (b) => b.chapterId === req.chapterId && b.date === state.activeDate
      );
      if (matchingBlock) {
        setPdfPreviewChapterId(null);
        setActiveTab('today');
        setHomeSubView('goals');
      } else {
        setPdfPreviewChapterId(null);
        setModalChapterId(req.chapterId);
      }
    });
  }, [activeTab, homeSubView, modalChapterId, state.schedule, state.activeDate]);

  // Cmd+K / Ctrl+K shortcut for Global Quick Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const mentorSnapshot = useMemo(
    () =>
      buildMentorScreenSnapshot({
        state,
        realTodayDate,
        activeTab,
        homeSubView,
        activeChapterId: modalChapterId ?? practiceChapterId ?? aiChapterId,
        streakDays: metrics.streakDays,
        readinessPct: metrics.readinessPct,
        weakChapterNames: metrics.weakChapters.map((w) => w.chapterName),
      }),
    [
      state,
      realTodayDate,
      activeTab,
      homeSubView,
      modalChapterId,
      practiceChapterId,
      aiChapterId,
      metrics.streakDays,
      metrics.readinessPct,
      metrics.weakChapters,
    ]
  );

  const snapshotRef = useRef(mentorSnapshot);
  snapshotRef.current = mentorSnapshot;

  const autoAttachVideosForBlocks = useCallback(
    (createdBlocks: ScheduleBlock[]) => {
      if (!createdBlocks.length) return;
      const attachForBlock = async (blk: ScheduleBlock) => {
        if (blk.kind === 'mock') return;
        const ch = findBestMatchingChapter(
          blk.chapterId || blk.chapterName || blk.targetOutput,
          blk.subjectId
        );
        const fallbackKey = ch?.id ?? blk.chapterId ?? `custom-video-${blk.id}`;
        if (state.chapterProgress[fallbackKey]?.videoUrl) {
          return;
        }
        try {
          const { video, matchedChapterId } = await resolveTopicVideo({
            subjectId: blk.subjectId,
            chapterId: ch?.id ?? blk.chapterId,
            topicName: blk.chapterName || blk.targetOutput,
            preferredTeacher: blk.recommendedTeacher,
          });
          const targetKey = matchedChapterId ?? fallbackKey;
          updateChapterVideoUrl(targetKey, video.videoUrl);
        } catch {
          // Ignore silent background fetch failures; manual override remains available
        }
      };

      const todayBlocks = createdBlocks.filter((b) => b.date === realTodayDate);
      const laterBlocks = createdBlocks.filter((b) => b.date !== realTodayDate);

      if (todayBlocks.length > 0) {
        void Promise.allSettled(todayBlocks.map((b) => attachForBlock(b)));
      }
      if (laterBlocks.length > 0) {
        void (async () => {
          for (const blk of laterBlocks) {
            await attachForBlock(blk);
          }
        })();
      }
    },
    [realTodayDate, state.chapterProgress, updateChapterVideoUrl]
  );

  // AI mentor goals run the full pipeline: notes, then timeline, then quizzes.
  const prepGoalsForBlocks = useCallback(
    (created: ScheduleBlock[]) => {
      if (!created.length) return;
      queueTargets(
        resolveTargetsFromBlocks(created, (chapterId) => state.chapterProgress[chapterId]?.videoUrl)
      );
    },
    [state.chapterProgress]
  );

  // Default plan: only the goals scheduled for today get notes and quizzes.
  const preppedDayRef = useRef<string | null>(null);
  useEffect(() => {
    const day = state.activeDate;
    if (preppedDayRef.current === day) return;
    const todayBlocks = state.schedule.filter(
      (blk) => blk.date === day && blk.kind !== 'mock' && blk.chapterId
    );
    if (todayBlocks.length === 0) return;
    preppedDayRef.current = day;
    queueTargets(
      resolveTargetsFromBlocks(
        todayBlocks.slice(0, 4),
        (chapterId) => state.chapterProgress[chapterId]?.videoUrl
      )
    );
  }, [state.activeDate, state.schedule, state.chapterProgress]);

  const handleApplyMentorAction = useCallback(
    (action: MentorAction) => {
      if (action.type === 'mark_block_done' && action.blockId) {
        const blk = state.schedule.find((b) => b.id === action.blockId);
        if (blk && !blk.completed) {
          toggleScheduleBlock(blk.id, true);
        }
      } else if (action.type === 'move_block_to_date' && action.blockId) {
        moveScheduleBlock(
          action.blockId,
          action.targetDate || realTodayDate,
          action.timeSlot
        );
      } else if (action.type === 'delete_blocks' && action.blockIds?.length) {
        deleteScheduleBlocks(action.blockIds, action.label);
      } else if (action.type === 'delete_date_schedule') {
        deleteScheduleByDates({
          targetDates:
            action.targetDates && action.targetDates.length > 0
              ? action.targetDates
              : action.targetDate
              ? [action.targetDate]
              : undefined,
          dateRangeStart: action.dateRangeStart,
          dateRangeEnd: action.dateRangeEnd,
          label: action.label,
        });
      } else if (action.type === 'replace_multi_day_schedule') {
        if (action.plannedBlocks && action.plannedBlocks.length > 0) {
          const created = replaceMultiDaySchedule(action.plannedBlocks, {
            targetDates: action.targetDates,
            dateRangeStart: action.dateRangeStart,
            dateRangeEnd: action.dateRangeEnd,
            defaultDate: action.targetDate || state.activeDate,
            label: action.label,
          });
          autoAttachVideosForBlocks(created);
          prepGoalsForBlocks(created);
        }
      } else if (action.type === 'plan_balanced_blocks') {
        if (action.plannedBlocks && action.plannedBlocks.length > 0) {
          const created = action.replaceExistingOnTargetDates
            ? replaceMultiDaySchedule(action.plannedBlocks, {
                targetDates: action.targetDates,
                dateRangeStart: action.dateRangeStart,
                dateRangeEnd: action.dateRangeEnd,
                defaultDate: action.targetDate || state.activeDate,
                label: action.label,
              })
            : applyBalancedMentorBlocks(
                action.plannedBlocks,
                action.targetDate || state.activeDate
              );
          autoAttachVideosForBlocks(created);
          prepGoalsForBlocks(created);
        } else {
          const matched = findBestMatchingChapter(
            action.chapterId || action.title || action.label,
            action.subjectId
          );
          const safeSubject = matched?.subjectId ?? action.subjectId ?? 'maths';
          const rawTitle = (action.title || '').trim();
          const title =
            rawTitle && !/^apply mentor fix$/i.test(rawTitle)
              ? rawTitle
              : matched?.name || `${SUBJECT_MAP[safeSubject].name} Focused Sprint`;
          const created = addCustomGoalBlock({
            subjectId: safeSubject,
            chapterId: matched?.id ?? action.chapterId,
            title,
            durationMinutes: action.durationMinutes ?? 60,
            timeSlot: action.timeSlot || '',
            date: action.targetDate || state.activeDate,
            stageLabel: action.stageLabel,
            targetOutput: action.targetOutput,
            videoSliceLabel: action.videoSliceLabel,
          });
          autoAttachVideosForBlocks([created]);
          prepGoalsForBlocks([created]);
        }
      } else if (action.type === 'add_today_goal') {
        const matched = findBestMatchingChapter(
          action.chapterId || action.title || action.label,
          action.subjectId
        );
        const safeSubject = matched?.subjectId ?? action.subjectId ?? 'maths';
        const rawTitle = (action.title || '').trim();
        const rawLabel = (action.label || '').trim();
        const candidate =
          rawTitle && !/^apply mentor fix$/i.test(rawTitle)
            ? rawTitle
            : rawLabel && !/^apply mentor fix$/i.test(rawLabel)
            ? rawLabel
            : '';
        const resolvedTitle =
          candidate || matched?.name || `${SUBJECT_MAP[safeSubject].name} Focused Revision`;
        const created = addCustomGoalBlock({
          subjectId: safeSubject,
          chapterId: matched?.id ?? action.chapterId,
          title: resolvedTitle,
          durationMinutes: action.durationMinutes ?? 45,
          timeSlot: action.timeSlot || '',
          date: action.targetDate || state.activeDate,
          stageLabel: action.stageLabel,
          targetOutput: action.targetOutput,
          videoSliceLabel: action.videoSliceLabel,
        });
        autoAttachVideosForBlocks([created]);
      } else if (action.type === 'update_block_duration' && action.blockId) {
        updateScheduleBlockDuration(action.blockId, action.durationMinutes ?? 45);
      } else if (action.type === 'rebalance_overdue') {
        rebalancePlan(realTodayDate);
      } else if (action.type === 'create_notification') {
        const existing = loadCustomNotifications();
        const created: CustomMentorNotification = {
          id: `mentor-alarm-${Date.now()}`,
          title: action.notificationTitle || 'Board Study Alarm',
          body: action.notificationBody || 'Lock 25m focus right now.',
          timeHHMM: action.triggerTimeHHMM || '19:30',
          repeatDaily: false,
          enabled: true,
          createdBy: 'mentor',
        };
        saveCustomNotifications([created, ...existing]);
      }
    },
    [
      state.schedule,
      state.activeDate,
      realTodayDate,
      toggleScheduleBlock,
      moveScheduleBlock,
      deleteScheduleBlocks,
      deleteScheduleByDates,
      replaceMultiDaySchedule,
      addCustomGoalBlock,
      applyBalancedMentorBlocks,
      updateScheduleBlockDuration,
      rebalancePlan,
      autoAttachVideosForBlocks,
      prepGoalsForBlocks,
    ]
  );

  const runDailyAudit = useCallback(
    async (force = false) => {
      if (runningDailyRef.current) return;
      const existing = loadDailyAudit();
      if (!force && existing?.date === realTodayDate) return;

      runningDailyRef.current = true;
      setRunningDailyAudit(true);
      try {
        let res;
        try {
          res = await callMentorApi({
            mode: 'daily_audit',
            snapshot: snapshotRef.current,
          });
        } catch {
          res = buildLocalFallbackAudit(snapshotRef.current);
        }

        saveDailyAudit({
          date: realTodayDate,
          checkedAt: new Date().toISOString(),
          slamLevel: res.slamLevel,
          headline: res.popupHeadline,
          summary: res.reply,
          modelUsed: res.modelUsed,
          actions: res.actions,
        });

        dispatchMentorPopup({
          id: `audit-${Date.now()}`,
          headline: res.popupHeadline,
          message: res.popupMessage,
          slamLevel: res.slamLevel,
          createdAt: new Date().toISOString(),
          source: 'daily_audit',
          actions: res.actions,
        });

        if (
          browserAlertsEnabled ||
          (typeof Notification !== 'undefined' && Notification.permission === 'granted')
        ) {
          void sendBrowserOrSwNotification(
            res.popupHeadline,
            res.popupMessage,
            `daily-audit-${realTodayDate}`
          );
        }
      } finally {
        runningDailyRef.current = false;
        setRunningDailyAudit(false);
      }
    },
    [realTodayDate, browserAlertsEnabled]
  );

  // Automated daily check on boot + when student returns to tab
  useEffect(() => {
    const t = window.setTimeout(() => {
      void runDailyAudit(false);
    }, 2200);

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void runDailyAudit(false);
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [runDailyAudit]);

  // Custom scheduled notifications ticker (checks every 30s)
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const list = loadCustomNotifications();
      let changed = false;
      const updated = list.map((n) => {
        if (!n.enabled) return n;
        if (n.lastTriggeredDate === realTodayDate) return n;
        if (n.timeHHMM === hhmm) {
          changed = true;
          dispatchMentorPopup({
            id: `alarm-${n.id}-${Date.now()}`,
            headline: n.title,
            message: n.body,
            slamLevel: 'nudge',
            createdAt: new Date().toISOString(),
            source: 'custom_alarm',
          });
          void sendBrowserOrSwNotification(n.title, n.body, `alarm-${n.id}`);
          return {
            ...n,
            lastTriggeredDate: realTodayDate,
            enabled: n.repeatDaily ? true : false,
          };
        }
        return n;
      });
      if (changed) {
        saveCustomNotifications(updated);
      }
    };

    checkAlarms();
    const id = window.setInterval(checkAlarms, 30_000);
    return () => window.clearInterval(id);
  }, [realTodayDate]);

  // Inactivity slam if idling in app > 8 mins with 0 focus today & pending blocks
  useEffect(() => {
    const t = window.setTimeout(() => {
      const snap = snapshotRef.current;
      const pending = snap.todayTotalCount - snap.todayCompletedCount;
      if (
        !timer.isRunning &&
        snap.focusMinutesToday === 0 &&
        pending > 0 &&
        getLastInactivitySlamDate() !== realTodayDate
      ) {
        markInactivitySlamDate(realTodayDate);
        const firstPending = snap.todayBlocks.find((b) => !b.completed);
        dispatchMentorPopup({
          id: `idle-slam-${Date.now()}`,
          headline: '8 Minutes Open. 0 Minutes Studied.',
          message: `You’ve been browsing with 0 focus logged today. Start "${
            firstPending?.chapterName ?? 'Today’s Goal'
          }" timer right now.`,
          slamLevel: 'slam',
          createdAt: new Date().toISOString(),
          source: 'inactivity_slam',
        });
      }
    }, 8 * 60 * 1000);
    return () => window.clearTimeout(t);
  }, [timer.isRunning, realTodayDate]);

  // Mobile back button: close the top layer first, then walk back to Today.
  // At the home screen the first press only warns, so the app never closes
  // on a single accidental swipe.
  const handleHardwareBack = useCallback((): boolean => {
    if (activeExamSession) {
      return true;
    }
    if (morningReplayOpen) {
      setMorningReplayOpen(false);
      return true;
    }
    if (morningGateOpen) {
      return true;
    }
    if (backupOpen) {
      setBackupOpen(false);
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (searchOpen) {
      setSearchOpen(false);
      return true;
    }
    if (mentorOpen) {
      setMentorOpen(false);
      return true;
    }
    if (pdfPreviewChapterId) {
      setPdfPreviewChapterId(null);
      return true;
    }
    if (modalChapterId) {
      setModalChapterId(null);
      return true;
    }
    if (practiceChapterId) {
      setPracticeChapterId(null);
      return true;
    }
    if (aiChapterId) {
      setAiChapterId(null);
      return true;
    }
    if (activeTab !== 'today') {
      setActiveTab('today');
      setHomeSubView('hub');
      return true;
    }
    if (homeSubView !== 'hub') {
      setHomeSubView('hub');
      return true;
    }

    const now = Date.now();
    if (now - lastBackPressRef.current < 2200) {
      if (exitHintTimerRef.current) window.clearTimeout(exitHintTimerRef.current);
      setExitHintVisible(false);
      return false;
    }
    lastBackPressRef.current = now;
    soundEngine.play('tap');
    setExitHintVisible(true);
    if (exitHintTimerRef.current) window.clearTimeout(exitHintTimerRef.current);
    exitHintTimerRef.current = window.setTimeout(() => setExitHintVisible(false), 2200);
    return true;
  }, [
    activeExamSession,
    morningReplayOpen,
    morningGateOpen,
    backupOpen,
    settingsOpen,
    searchOpen,
    mentorOpen,
    pdfPreviewChapterId,
    modalChapterId,
    practiceChapterId,
    aiChapterId,
    activeTab,
    homeSubView,
  ]);

  useHardwareBack(handleHardwareBack);

  useEffect(() => {
    return () => {
      if (exitHintTimerRef.current) window.clearTimeout(exitHintTimerRef.current);
    };
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab === 'today') {
      setHomeSubView('hub');
    }
  };

  const handleReturnToTimer = () => {
    setActiveTab('today');
    setHomeSubView('timer');
    window.setTimeout(() => {
      document
        .getElementById('focus-timer-card')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const openChapterGuide = (chapterId: string) => {
    setModalChapterId(chapterId);
  };

  const launchPracticeForChapter = (chapterId: string) => {
    setPracticeChapterId(chapterId);
    setActiveTab('today');
    setHomeSubView('practice');
  };

  const launchAiForChapter = (chapterId: string) => {
    setAiChapterId(chapterId);
    setActiveTab('today');
    setHomeSubView('ai-helper');
  };

  const jumpToDayInToday = (dateStr: string) => {
    setActiveDate(dateStr);
    setActiveTab('today');
    setHomeSubView('goals');
  };

  // Full-Screen Distraction-Free Exam Page (hides TopNav, bottom nav & Dynamic Island)
  if (activeExamSession) {
    return (
      <div className="relative min-h-screen overflow-x-hidden bg-[var(--bg-main)] text-[var(--text-main)]">
        <FullScreenExamArena />
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <>
      <div className="no-print relative min-h-screen overflow-x-hidden bg-[var(--bg-main)] text-[var(--text-main)]">
        {/* Luminous theme-reactive ambient depth orbs for 3D liquid glass refraction */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="ambient-orb-1 absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-[125px]" />
          <div className="ambient-orb-2 absolute -bottom-28 -right-24 h-[460px] w-[460px] rounded-full blur-[135px]" />
          <div className="ambient-orb-1 absolute left-1/2 top-1/3 h-[280px] w-[280px] -translate-x-1/2 rounded-full opacity-40 blur-[140px]" />
        </div>

        <DynamicIslandTimer onReturnToTimer={handleReturnToTimer} />

        <TopNav
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Sync Error Notice */}
        {syncError && (
          <div className="mx-auto mt-3 max-w-[1280px] px-4 sm:px-6">
            <div className="glass-surface-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#181715] dark:text-[#EDE8DF]">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Cloud sync warning: {syncError} (Progress is safely stored locally.)
                </span>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="stone-btn-primary px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Retry Sync
                </button>
              )}
            </div>
          </div>
        )}

        {/* Schedule Change Undo Banner */}
        {lastScheduleUndo && (
          <div className="mx-auto mt-3 max-w-[1280px] px-4 sm:px-6">
            <div className="glass-surface-subtle flex flex-wrap items-center justify-between gap-2.5 border border-amber-500/30 px-4 py-2.5 text-xs text-[#181715] dark:text-[#EDE8DF]">
              <div className="flex items-center gap-2 min-w-0">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <span className="truncate font-medium">
                  Schedule updated: {lastScheduleUndo.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    undoLastScheduleChange();
                  }}
                  className="stone-btn-primary min-h-[34px] px-3 py-1 text-xs whitespace-nowrap cursor-pointer"
                >
                  Undo Change
                </button>
                <button
                  type="button"
                  onClick={clearScheduleUndo}
                  aria-label="Dismiss undo banner"
                  className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[#6B6254] hover:text-[#181715] dark:text-[#9D9384] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main App-Like Content Container */}
        <main className="mx-auto max-w-[1280px] px-3.5 py-4 pb-24 sm:px-6 md:py-6 md:pb-12">
          {activeTab === 'today' && (
            <TodayMissionView
              subView={homeSubView}
              onChangeSubView={setHomeSubView}
              onOpenChapterGuide={openChapterGuide}
              onOpenEnglishLab={() => handleSelectTab('english')}
              initialPracticeChapterId={practiceChapterId}
              initialAiChapterId={aiChapterId}
              onOpenAiChapter={launchAiForChapter}
              onReplayMorningFlashcards={() => setMorningReplayOpen(true)}
            />
          )}

          {activeTab === 'roadmap' && (
            <RoadmapView
              onJumpToDayInToday={jumpToDayInToday}
              onOpenChapterGuide={openChapterGuide}
              onPracticeChapter={launchPracticeForChapter}
            />
          )}

          {activeTab === 'mastery' && (
            <ChapterMatrixView
              onOpenChapterGuide={openChapterGuide}
              onPracticeChapter={launchPracticeForChapter}
              onAskAiChapter={launchAiForChapter}
            />
          )}

          {activeTab === 'english' && <EnglishRepairLabView />}

          {activeTab === 'mocks' && (
            <MockLogView onOpenChapterGuide={openChapterGuide} />
          )}
        </main>

        <ChapterGuideModal
          chapterId={modalChapterId}
          onClose={() => setModalChapterId(null)}
          onPracticeChapter={launchPracticeForChapter}
          onAskAiChapter={launchAiForChapter}
        />

        <PdfNotesPreviewModal
          chapterId={pdfPreviewChapterId}
          onClose={() => setPdfPreviewChapterId(null)}
        />

        <GlobalSearchModal
          isOpen={searchOpen}
          onClose={() => setSearchOpen(false)}
          onOpenChapterGuide={openChapterGuide}
          onJumpToEnglish={() => handleSelectTab('english')}
          onJumpToMastery={() => handleSelectTab('mastery')}
          onJumpToMocks={() => handleSelectTab('mocks')}
        />

        <WorkspaceSettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onOpenBackup={() => setBackupOpen(true)}
        />

        <BackupModal isOpen={backupOpen} onClose={() => setBackupOpen(false)} />

        {/* Floating Coach Arjun Dock Button */}
        {!mentorOpen && (
          <button
            type="button"
            onClick={() => {
              soundEngine.play('flip');
              setMentorOpen(true);
            }}
            aria-label="Open Coach Arjun AI Mentor"
            className="stone-btn-primary fixed bottom-20 left-3.5 z-40 min-h-[44px] rounded-2xl px-4 py-2 text-xs font-bold shadow-[0_18px_40px_-10px_rgba(0,0,0,0.65)] transition-transform hover:scale-[1.03] active:scale-[0.98] sm:bottom-6 sm:left-6 cursor-pointer"
          >
            <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">AI Mentor</span>
          </button>
        )}

        {!morningGateOpen && (
          <MentorPopupHost
            onApplyAction={handleApplyMentorAction}
            onOpenMentorChat={() => setMentorOpen(true)}
            onOpenTodayGoals={() => {
              setActiveTab('today');
              setHomeSubView('goals');
            }}
          />
        )}

        <AiMentorDrawer
          isOpen={mentorOpen}
          onClose={() => setMentorOpen(false)}
          snapshot={mentorSnapshot}
          onApplyAction={handleApplyMentorAction}
          onRunDailyCheckNow={() => runDailyAudit(true)}
          runningDailyAudit={runningDailyAudit}
        />

        <MorningFlashcardsGateModal
          isOpen={morningGateOpen || morningReplayOpen}
          replayMode={!morningGateOpen && morningReplayOpen}
          onCompleted={() => {
            setMorningGateOpen(false);
            setMorningReplayOpen(false);
          }}
          onCloseReplay={() => setMorningReplayOpen(false)}
        />

        {exitHintVisible && (
          <div
            role="status"
            className="pointer-events-none fixed inset-x-0 bottom-[74px] z-[60] flex justify-center px-4 md:bottom-8"
          >
            <div className="glass-surface flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[var(--text-main)] shadow-lg">
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Press back again to close</span>
            </div>
          </div>
        )}

        <OfflineIndicator />
      </div>

      <PrintChapterSheet />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <CommandWorkspace />
      </StudyProvider>
    </ErrorBoundary>
  );
}
