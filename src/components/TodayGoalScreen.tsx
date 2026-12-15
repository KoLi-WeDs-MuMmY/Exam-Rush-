import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Coffee,
  Download,
  FileCheck2,
  FileText,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import {
  DIFFICULTY_LIMITS,
  resolveTopicVideo,
} from '../data/teacherVideos';
import { useStudyStore } from '../store/useStudyStore';
import { ScheduleBlock } from '../types/study';
import {
  buildMasterySyncSummary,
  generateChapterNotesFromApi,
  getPendingVideoTimestampJump,
  hasNotesPartForGoal,
  loadAiChapterNotes,
  subscribeVideoTimestampJump,
} from '../utils/aiChapterNotes';
import { findBestMatchingChapter } from '../utils/chapterMatcher';
import { parseGoalVideoSlice } from '../utils/mathFormat';
import { requestPdfNotesPreview } from '../utils/pdfExport';
import { downloadChapterNotesPdf } from '../utils/pdfNotesGenerator';
import {
  addDays,
  formatReadableDate,
  isSundayDate,
  ROADMAP_END_DATE,
  ROADMAP_START_DATE,
} from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import {
  buildWeeklyCbseExamSession,
  getWeekNumberForScheduleBlock,
} from '../utils/weeklyTestLauncher';
import {
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
} from '../utils/youtube';
import { AiChapterNotesPanel } from './AiChapterNotesPanel';
import { InteractiveStudyVideoPlayer } from './InteractiveStudyVideoPlayer';

interface TodayGoalScreenProps {
  onOpenChapterGuide: (chapterId: string) => void;
  onOpenEnglishLab: () => void;
  onOpenTimerScreen: () => void;
  onOpenAiChapter?: (chapterId: string) => void;
}

function resolveEffectiveChapter(blk: ScheduleBlock) {
  if (blk.chapterId && CHAPTER_MAP[blk.chapterId]) {
    return CHAPTER_MAP[blk.chapterId];
  }
  return findBestMatchingChapter(
    blk.chapterId || blk.chapterName || blk.targetOutput,
    blk.subjectId
  );
}

function getGoalStorageKey(blk: ScheduleBlock): string {
  const ch = resolveEffectiveChapter(blk);
  if (ch) return ch.id;
  if (blk.kind === 'mock') return `mock-video-${blk.subjectId}`;
  return `custom-video-${blk.id}`;
}

const SmallVideoThumbnail: React.FC<{
  videoId: string | null;
  isPlaying: boolean;
  isFinding: boolean;
  disabled: boolean;
  onClick: () => void;
}> = ({ videoId, isPlaying, isFinding, disabled, onClick }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      disabled={disabled || isFinding}
      onClick={onClick}
      aria-label={
        videoId
          ? isPlaying
            ? 'YouTube video open'
            : 'Play YouTube study video'
          : 'Auto-find or attach YouTube study video'
      }
      className={`group relative h-[54px] w-[96px] sm:h-[60px] sm:w-[108px] shrink-0 overflow-hidden rounded-xl border transition-all ${
        isPlaying
          ? 'border-[#181715] ring-2 ring-[#181715]/25 dark:border-[#DCD3C4] dark:ring-[#DCD3C4]/30'
          : 'border-[#1E1C19]/15 dark:border-[#DCD3C4]/18'
      } ${
        disabled || isFinding
          ? 'cursor-not-allowed opacity-60'
          : 'cursor-pointer hover:scale-[1.02] active:scale-[0.98]'
      } bg-[#181715] shadow-[0_10px_22px_-10px_rgba(0,0,0,0.75)] dark:bg-[#0B0B0C]`}
    >
      {isFinding ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#23201C] to-[#0E0D0C] px-1.5 text-[#DCD3C4]">
          <Loader2 className="h-4 w-4 animate-spin opacity-90" aria-hidden="true" />
          <span className="text-[10px] font-medium tracking-tight opacity-90">
            Finding...
          </span>
        </div>
      ) : videoId && !imgFailed ? (
        <>
          <img
            src={getYouTubeThumbnailUrl(videoId)}
            alt="Study video thumbnail"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover opacity-85 transition-opacity group-hover:opacity-100"
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F6F3EC]/90 text-[#181715] shadow-md">
              <Play className="h-3.5 w-3.5 fill-current pl-0.5" aria-hidden="true" />
            </span>
          </div>
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#23201C] to-[#0E0D0C] px-1.5 text-[#DCD3C4]">
          <Video className="h-4 w-4 opacity-85" aria-hidden="true" />
          <span className="text-[10px] font-medium tracking-tight opacity-90">
            {videoId ? 'Play Video' : 'Auto Video'}
          </span>
        </div>
      )}
    </button>
  );
};

export const TodayGoalScreen: React.FC<TodayGoalScreenProps> = ({
  onOpenChapterGuide,
  onOpenEnglishLab,
  onOpenTimerScreen,
  onOpenAiChapter,
}) => {
  const {
    state,
    timer,
    linkTaskToTimer,
    toggleTimerRun,
    toggleScheduleBlock,
    moveScheduleBlock,
    updateChapterNotes,
    updateChapterVideoUrl,
    setPlayingVideo,
    startExamSession,
  } = useStudyStore();

  const todaysBlocks = state.schedule.filter((b) => b.date === state.activeDate);

  const [goalIdx, setGoalIdx] = useState(0);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoInputError, setVideoInputError] = useState<string | null>(null);
  const [findingVideo, setFindingVideo] = useState(false);
  const [resolvedVideoInfo, setResolvedVideoInfo] = useState<{
    title: string;
    channelName: string;
    durationLabel: string;
  } | null>(null);
  const [launchingTest, setLaunchingTest] = useState(false);
  const [testLaunchError, setTestLaunchError] = useState<string | null>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(() =>
    addDays(state.activeDate, 1) <= ROADMAP_END_DATE
      ? addDays(state.activeDate, 1)
      : ROADMAP_END_DATE
  );
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [rescheduleNotice, setRescheduleNotice] = useState<string | null>(null);
  const [autoNotesStatus, setAutoNotesStatus] = useState<
    'idle' | 'checking' | 'saved' | 'error'
  >('idle');
  const [autoNotesMessage, setAutoNotesMessage] = useState<string | null>(null);
  const inFlightNotesRef = useRef<Set<string>>(new Set());

  // Hide Dynamic Island whenever an inline study video is open
  useEffect(() => {
    setPlayingVideo(playerOpen);
    return () => setPlayingVideo(false);
  }, [playerOpen, setPlayingVideo]);

  useEffect(() => {
    if (todaysBlocks.length === 0) {
      setGoalIdx(0);
      return;
    }
    if (goalIdx >= todaysBlocks.length) {
      setGoalIdx(0);
    }
  }, [todaysBlocks.length, goalIdx]);

  // Handle pending or live timestamp jump requests (e.g. from Mastery Saved Notes Hub)
  useEffect(() => {
    const applySeekTarget = (req: { chapterId?: string; videoId?: string }) => {
      const idx = todaysBlocks.findIndex((b) => {
        const ch = resolveEffectiveChapter(b);
        const key = getGoalStorageKey(b);
        const vid = extractYouTubeVideoId(state.chapterProgress[key]?.videoUrl ?? '');
        if (req.chapterId && (ch?.id === req.chapterId || b.chapterId === req.chapterId)) {
          return true;
        }
        if (req.videoId && vid === req.videoId) return true;
        return false;
      });
      if (idx >= 0) {
        setGoalIdx(idx);
        setPlayerOpen(true);
      }
    };

    const pending = getPendingVideoTimestampJump();
    if (pending) {
      applySeekTarget(pending);
    }
    return subscribeVideoTimestampJump((req) => {
      applySeekTarget(req);
    });
  }, [todaysBlocks, state.chapterProgress]);

  const activeBlock = todaysBlocks[goalIdx] ?? todaysBlocks[0];

  const ensureVideoNotesForGoal = useCallback(
    async (targetBlk: ScheduleBlock) => {
      if (targetBlk.kind === 'mock') return;
      const chMeta = resolveEffectiveChapter(targetBlk);
      const storageKey = getGoalStorageKey(targetBlk);
      const notesKey = chMeta?.id ?? storageKey;
      const vid = extractYouTubeVideoId(
        state.chapterProgress[storageKey]?.videoUrl ?? ''
      );
      if (!vid) {
        setAutoNotesStatus('idle');
        setAutoNotesMessage(null);
        return;
      }

      const goalSlice = parseGoalVideoSlice(
        targetBlk.videoSliceLabel,
        targetBlk.targetOutput
      );
      if (hasNotesPartForGoal(notesKey, targetBlk.id, goalSlice?.label)) {
        setAutoNotesStatus('saved');
        setAutoNotesMessage(
          'Goal AI notes part is saved in Mastery → Notes Directory.'
        );
        return;
      }

      const lockKey = `${notesKey}::${targetBlk.id}::${vid}`;
      if (inFlightNotesRef.current.has(lockKey)) return;
      inFlightNotesRef.current.add(lockKey);
      setAutoNotesStatus('checking');
      setAutoNotesMessage(
        goalSlice
          ? `Generating simple AI notes for only ${goalSlice.label} of this goal...`
          : 'Generating simple AI notes for this goal...'
      );

      try {
        const subjMeta = SUBJECT_MAP[targetBlk.subjectId];
        const entry = await generateChapterNotesFromApi({
          subjectId: targetBlk.subjectId,
          subjectName: subjMeta?.name ?? 'CBSE Class 10',
          chapterId: notesKey,
          chapterName: chMeta?.name ?? targetBlk.chapterName,
          existingNotes: state.chapterProgress[notesKey]?.notes ?? '',
          videoId: vid,
          modelChoice: 'lite',
          goalId: targetBlk.id,
          goalTitle: targetBlk.chapterName,
          sliceLabel: goalSlice?.label,
          sliceStartSec: goalSlice?.startSec,
          sliceEndSec: goalSlice?.endSec ?? null,
        });
        if (chMeta?.id) {
          updateChapterNotes(chMeta.id, buildMasterySyncSummary(entry));
        }
        setAutoNotesStatus('saved');
        const savedPart = entry.parts?.[entry.parts.length - 1];
        setAutoNotesMessage(
          `${savedPart?.title ?? 'AI notes part'} saved in Mastery → Notes Directory.`
        );
      } catch {
        setAutoNotesStatus('error');
        setAutoNotesMessage(
          'Could not auto-generate AI video notes right now. Use AI Revision Notes below anytime.'
        );
      } finally {
        inFlightNotesRef.current.delete(lockKey);
      }
    },
    [state.chapterProgress, updateChapterNotes]
  );

  // Auto-check Video Notes Log on Goal Open or when a video URL gets attached
  useEffect(() => {
    if (!activeBlock) return;
    void ensureVideoNotesForGoal(activeBlock);
  }, [activeBlock?.id, activeBlock?.chapterId, ensureVideoNotesForGoal]);

  if (todaysBlocks.length === 0) {
    return (
      <div className="glass-surface p-6 text-center">
        <p className="text-sm text-[#5C5447] dark:text-[#9D9384]">
          No goals remaining on this date. All blocks were completed or shifted forward.
        </p>
      </div>
    );
  }

  const blk = todaysBlocks[goalIdx] ?? todaysBlocks[0];
  const nextGoal = todaysBlocks[goalIdx + 1] ?? null;
  const subj = SUBJECT_MAP[blk.subjectId];
  const chapterMeta = resolveEffectiveChapter(blk);
  const effectiveChapterId = chapterMeta?.id;
  const difficulty = blk.difficulty ?? chapterMeta?.difficulty;
  const teacher = blk.recommendedTeacher ?? chapterMeta?.recommendedTeacher;
  const isLinked = timer.linkedTaskId === blk.id;
  const isSundayEnglish = blk.kind === 'sundayEnglish';
  const isMicroEnglish = blk.kind === 'englishMicro';
  const isWeeklyMockTest = blk.kind === 'mock';
  const videoKey = getGoalStorageKey(blk);
  const savedVideoUrl = state.chapterProgress[videoKey]?.videoUrl ?? '';
  const videoId = extractYouTubeVideoId(savedVideoUrl);
  const notesLookupKey = effectiveChapterId ?? videoKey;
  const goalSlice = parseGoalVideoSlice(blk.videoSliceLabel, blk.targetOutput);
  const goalNotesEntry = loadAiChapterNotes(notesLookupKey);
  const goalPartIndex = Math.max(
    0,
    (goalNotesEntry?.parts ?? []).findIndex(
      (p) => p.goalId === blk.id || (goalSlice && p.sliceLabel === goalSlice.label)
    )
  );
  const goalNotesPart = goalNotesEntry?.parts?.[goalPartIndex] ?? null;

  const handleToggleDoneWithNotesCheck = () => {
    const markingDone = !blk.completed;
    const otherPendingCount = todaysBlocks.filter(
      (b) => b.id !== blk.id && !b.completed
    ).length;
    toggleScheduleBlock(blk.id, true);
    if (markingDone) {
      if (otherPendingCount === 0) {
        soundEngine.play('milestone');
      }
      void ensureVideoNotesForGoal(blk);
    }
  };

  const scopeNames = (blk.testScopeChapterIds ?? [])
    .map((id) => CHAPTER_MAP[id]?.name)
    .filter((n): n is string => Boolean(n));

  const goToGoal = (nextIdx: number) => {
    soundEngine.play('cardDeal');
    setGoalIdx(nextIdx);
    setPlayerOpen(false);
    setNotesOpen(false);
    setEditingUrl(false);
    setVideoInputError(null);
    setResolvedVideoInfo(null);
    setTestLaunchError(null);
    setRescheduleOpen(false);
    setRescheduleNotice(null);
  };

  const clampTargetDate = (d: string) => {
    if (d < ROADMAP_START_DATE) return ROADMAP_START_DATE;
    if (d > ROADMAP_END_DATE) return ROADMAP_END_DATE;
    return d;
  };

  const getNextSunday = (from: string): string => {
    let curr = addDays(from, 1);
    while (curr <= ROADMAP_END_DATE) {
      if (isSundayDate(curr)) return curr;
      curr = addDays(curr, 1);
    }
    return ROADMAP_END_DATE;
  };

  const handleApplyReschedule = (targetDate: string, slotOverride?: string) => {
    const cleanDate = clampTargetDate(targetDate);
    const chosenSlot = (slotOverride ?? rescheduleSlot).trim() || blk.timeSlot;
    const moved = moveScheduleBlock(blk.id, cleanDate, chosenSlot);
    if (moved) {
      soundEngine.play('progress');
      setRescheduleOpen(false);
      setRescheduleNotice(`Moved to ${formatReadableDate(cleanDate)} (${chosenSlot})`);
    }
  };

  const handleAutoFindVideo = async () => {
    if (isWeeklyMockTest) {
      setEditingUrl(true);
      setPlayerOpen(true);
      return;
    }
    const rawName = (blk.chapterName || '').trim();
    const topicQuery =
      rawName && !/^apply mentor fix$/i.test(rawName)
        ? rawName
        : (blk.targetOutput || '').trim() && !/^apply mentor fix$/i.test(blk.targetOutput.trim())
        ? blk.targetOutput.trim()
        : `${subj.name} Class 10 One Shot`;

    setFindingVideo(true);
    setVideoInputError(null);
    setPlayerOpen(true);
    try {
      const { video, matchedChapterId } = await resolveTopicVideo({
        subjectId: blk.subjectId,
        chapterId: effectiveChapterId ?? blk.chapterId,
        topicName: topicQuery,
        preferredTeacher: teacher,
      });
      const targetKey = matchedChapterId ?? videoKey;
      updateChapterVideoUrl(targetKey, video.videoUrl);
      setResolvedVideoInfo({
        title: video.title,
        channelName: video.channelName,
        durationLabel: video.durationLabel,
      });
      setEditingUrl(false);
      soundEngine.play('progress');
    } catch (err) {
      setVideoUrlInput(savedVideoUrl);
      setEditingUrl(true);
      setVideoInputError(
        err instanceof Error
          ? err.message
          : 'Could not auto-fetch a teacher video. Paste any YouTube link below.'
      );
      soundEngine.play('error');
    } finally {
      setFindingVideo(false);
    }
  };

  const handleThumbnailTap = () => {
    soundEngine.play('tap');
    if (!timer.sessionActive) {
      linkTaskToTimer(blk, false);
    }
    if (videoId) {
      setPlayerOpen(true);
      setEditingUrl(false);
      return;
    }
    if (!isWeeklyMockTest) {
      void handleAutoFindVideo();
    } else {
      setPlayerOpen(true);
      setVideoUrlInput(savedVideoUrl);
      setEditingUrl(true);
    }
  };

  const handleStartWeeklyAiTest = async () => {
    if (launchingTest) return;
    soundEngine.play('tap');
    setLaunchingTest(true);
    setTestLaunchError(null);
    try {
      const weekNum = getWeekNumberForScheduleBlock(state.schedule, blk.date);
      const sessionConfig = await buildWeeklyCbseExamSession({
        blockId: blk.id,
        weekNumber: weekNum,
        subjectId: blk.subjectId,
        title: blk.chapterName,
        testScopeChapterIds: blk.testScopeChapterIds,
        modelChoice: 'lite',
      });
      startExamSession(sessionConfig);
    } catch (err) {
      soundEngine.play('error');
      setTestLaunchError(
        err instanceof Error ? err.message : 'Unable to generate CBSE test right now.'
      );
    } finally {
      setLaunchingTest(false);
    }
  };

  const handleSaveVideoUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = videoUrlInput.trim();
    if (!trimmed) {
      soundEngine.play('tap');
      updateChapterVideoUrl(videoKey, '');
      setEditingUrl(false);
      setVideoInputError(null);
      return;
    }
    const parsedId = extractYouTubeVideoId(trimmed);
    if (!parsedId) {
      soundEngine.play('error');
      setVideoInputError(
        'Paste a valid YouTube link (youtube.com/watch?v=... or youtu.be/...) or 11-char ID.'
      );
      return;
    }
    soundEngine.play('progress');
    updateChapterVideoUrl(videoKey, trimmed);
    setEditingUrl(false);
    setPlayerOpen(true);
    setVideoInputError(null);
    if (!timer.sessionActive) {
      linkTaskToTimer(blk, false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Stepper Header */}
      <div className="glass-surface-subtle flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          disabled={goalIdx === 0}
          onClick={() => goToGoal(goalIdx - 1)}
          aria-label="Previous goal"
          className="stone-btn-ghost min-h-[44px] min-w-[44px] px-2.5 disabled:opacity-35 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        <div className="flex flex-col items-center">
          <span className="font-mono text-xs font-semibold text-[#181715] dark:text-[#F3EFE7] tabular-nums">
            Goal {goalIdx + 1} of {todaysBlocks.length}
          </span>
          <div className="mt-1.5 flex items-center gap-1.5">
            {todaysBlocks.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToGoal(idx)}
                aria-label={`View goal ${idx + 1}`}
                className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                  idx === goalIdx
                    ? 'w-6 bg-[#181715] dark:bg-[#DCD3C4]'
                    : item.completed
                    ? 'w-2 bg-[#7B7265] dark:bg-[#9D9384]'
                    : 'w-2 bg-[#1E1C19]/20 dark:bg-[#DCD3C4]/22'
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={goalIdx >= todaysBlocks.length - 1}
          onClick={() => goToGoal(goalIdx + 1)}
          aria-label="Next goal"
          className="stone-btn-ghost min-h-[44px] min-w-[44px] px-2.5 disabled:opacity-35 cursor-pointer"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Single Focused Goal Card */}
      <article className={`surface-3d-elevated liquid-glass-40 float-3d-slow p-4 sm:p-5 space-y-3`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <button
              type="button"
              onClick={handleToggleDoneWithNotesCheck}
              aria-label={
                blk.completed
                  ? `Mark ${blk.chapterName} incomplete`
                  : `Mark ${blk.chapterName} complete`
              }
              className="flex min-h-[42px] min-w-[42px] -ml-1.5 -mt-1.5 items-center justify-center rounded-xl text-[#7B7265] transition-colors hover:text-[#181715] disabled:cursor-not-allowed dark:text-[#9D9384] dark:hover:text-[#F3EFE7] shrink-0 cursor-pointer"
            >
              {blk.completed ? (
                <CheckCircle2
                  className="h-5 w-5 text-[#181715] dark:text-[#DCD3C4]"
                  aria-hidden="true"
                />
              ) : (
                <Circle className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
                <span className="font-mono font-medium text-[#181715] dark:text-[#EDE8DF] tabular-nums">
                  {blk.timeSlot}
                </span>
                <span aria-hidden="true">·</span>
                <span className={`font-medium ${subj.accentColor}`}>{subj.name}</span>
                <span aria-hidden="true">·</span>
                <span>{blk.stageLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{blk.durationMinutes}m</span>
              </div>

              {(difficulty || teacher || blk.videoSliceLabel || blk.isRevisionPass) && (
                <p className="mt-1 text-[11px] leading-relaxed font-medium text-[#5C5447] dark:text-[#BFB4A0]">
                  {[
                    difficulty ? `${DIFFICULTY_LIMITS[difficulty].label} (${DIFFICULTY_LIMITS[difficulty].ruleText})` : null,
                    teacher ?? null,
                    blk.videoSliceLabel ? `Video Target: ${blk.videoSliceLabel}` : null,
                    blk.isRevisionPass ? 'Important Revision Pass' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>

          {!isWeeklyMockTest && (
            <SmallVideoThumbnail
              videoId={videoId}
              isPlaying={playerOpen}
              isFinding={findingVideo}
              disabled={false}
              onClick={handleThumbnailTap}
            />
          )}
        </div>

        {/* Full-Width Chapter Title & Goal Description (never squeezed vertically beside thumbnail) */}
        <div className="min-w-0">
          <h2
            className={`font-display text-lg font-bold leading-snug ${
              blk.completed
                ? 'line-through text-[#7B7265]'
                : 'text-[#181715] dark:text-[#F5F1EA]'
            }`}
          >
            {blk.chapterName}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4B453B] dark:text-[#BEB5A6]">
            {blk.targetOutput}
          </p>
          {isWeeklyMockTest && scopeNames.length > 0 && (
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              Weekly Test Syllabus: {scopeNames.join(' · ')}
            </p>
          )}
        </div>

            {testLaunchError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#1E1C19]/15 px-3 py-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/20 dark:text-[#CEC5B6]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{testLaunchError}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleDoneWithNotesCheck}
                className={`min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                  blk.completed ? 'stone-btn-ghost' : 'stone-btn-primary'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{blk.completed ? 'Completed (Undo)' : 'Mark Done'}</span>
              </button>

              {!blk.completed && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setRescheduleDate(clampTargetDate(addDays(blk.date, 1)));
                    setRescheduleSlot(blk.timeSlot);
                    setRescheduleOpen((v) => !v);
                    setRescheduleNotice(null);
                  }}
                  className={`min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                    rescheduleOpen ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reschedule</span>
                </button>
              )}

              {isWeeklyMockTest ? (
                <button
                  type="button"
                  disabled={launchingTest}
                  onClick={() => void handleStartWeeklyAiTest()}
                  className="stone-btn-primary min-h-[44px] px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {launchingTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {launchingTest
                      ? 'Generating 40m CBSE Paper...'
                      : 'Generate & Start 40m AI CBSE Test'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={timer.sessionActive && !isLinked}
                  onClick={() => {
                    if (!timer.sessionActive) {
                      linkTaskToTimer(blk, true);
                      onOpenTimerScreen();
                    } else if (isLinked) {
                      toggleTimerRun();
                    }
                  }}
                  className={`min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                    isLinked ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {timer.sessionActive && !isLinked ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isLinked
                      ? timer.isRunning
                        ? 'Pause Focus'
                        : timer.sessionActive
                        ? 'Resume Focus'
                        : 'Timer Linked'
                      : 'Start Goal Timer'}
                  </span>
                </button>
              )}

              {!isWeeklyMockTest && !videoId && (
                <button
                  type="button"
                  disabled={findingVideo}
                  onClick={() => void handleAutoFindVideo()}
                  className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {findingVideo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {findingVideo
                      ? 'Finding One-Shot...'
                      : `Auto-Find ${teacher ? teacher.split(' ')[0] : 'Teacher'} Video`}
                  </span>
                </button>
              )}

              {blk.subjectId === 'kannada' && effectiveChapterId && onOpenAiChapter && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    onOpenAiChapter(effectiveChapterId);
                  }}
                  className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Self-Learn Tutor</span>
                </button>
              )}

              {effectiveChapterId && !isWeeklyMockTest && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setNotesOpen((v) => !v);
                    }}
                    className={`min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                      notesOpen ? 'stone-btn-primary' : 'stone-btn-ghost'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI Revision Notes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      requestPdfNotesPreview(effectiveChapterId);
                    }}
                    className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create PDF Notes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      onOpenChapterGuide(effectiveChapterId);
                    }}
                    className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Workaround Guide</span>
                  </button>
                </>
              )}

              {(isSundayEnglish || isMicroEnglish) && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    onOpenEnglishLab();
                  }}
                  className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>English Lab</span>
                </button>
              )}
            </div>

        {rescheduleNotice && (
          <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
            {rescheduleNotice}
          </p>
        )}

        {rescheduleOpen && (
          <div className="glass-surface-subtle p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                Reschedule Goal (within Jan 31 plan)
              </p>
              <button
                type="button"
                onClick={() => setRescheduleOpen(false)}
                aria-label="Close reschedule drawer"
                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleApplyReschedule(addDays(blk.date, 1))}
                className="stone-btn-ghost min-h-[36px] px-3 py-1 text-xs cursor-pointer"
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => handleApplyReschedule(addDays(blk.date, 2))}
                className="stone-btn-ghost min-h-[36px] px-3 py-1 text-xs cursor-pointer"
              >
                +2 Days
              </button>
              <button
                type="button"
                onClick={() => handleApplyReschedule(getNextSunday(blk.date))}
                className="stone-btn-ghost min-h-[36px] px-3 py-1 text-xs cursor-pointer"
              >
                This Sunday
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="date"
                aria-label="Reschedule target date"
                min={ROADMAP_START_DATE}
                max={ROADMAP_END_DATE}
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 font-mono text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
              />
              <select
                aria-label="Reschedule time slot"
                value={rescheduleSlot}
                onChange={(e) => setRescheduleSlot(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
              >
                <option value={blk.timeSlot}>Keep slot ({blk.timeSlot})</option>
                <option value="08:00 – 09:45">08:00 – 09:45 (Morning)</option>
                <option value="15:00 – 16:45">15:00 – 16:45 (Afternoon)</option>
                <option value="18:00 – 19:20">18:00 – 19:20 (Evening)</option>
                <option value="20:00 – 21:20">20:00 – 21:20 (Night)</option>
              </select>
              <button
                type="button"
                onClick={() => handleApplyReschedule(rescheduleDate, rescheduleSlot)}
                className="stone-btn-primary min-h-[40px] px-3 text-xs cursor-pointer"
              >
                Apply Move
              </button>
            </div>
          </div>
        )}

        {/* Inline YouTube Player / URL Editor inside the Single Goal Screen */}
        {playerOpen && (
          <div className="mt-4 border-t border-[#1E1C19]/10 pt-4 dark:border-[#DCD3C4]/12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                  Goal YouTube One-Shot
                  {blk.videoSliceLabel ? ` · Today's Target: ${blk.videoSliceLabel}` : ''}
                  {goalNotesPart ? ` · Notes ${goalNotesPart.title}` : ''}
                </span>
                {resolvedVideoInfo && (
                  <p className="truncate text-[11px] text-[#5C5447] dark:text-[#9D9384]">
                    {resolvedVideoInfo.channelName} · {resolvedVideoInfo.durationLabel}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!isWeeklyMockTest && (
                  <button
                    type="button"
                    disabled={findingVideo}
                    onClick={() => void handleAutoFindVideo()}
                    className="stone-btn-ghost min-h-[38px] px-2.5 py-1 text-xs cursor-pointer disabled:opacity-50"
                  >
                    {findingVideo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Find Teacher One-Shot</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setVideoUrlInput(savedVideoUrl);
                    setEditingUrl((v) => !v);
                    setVideoInputError(null);
                  }}
                  className="stone-btn-ghost min-h-[38px] px-2.5 py-1 text-xs cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{videoId ? 'Change Link' : 'Paste URL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setPlayerOpen(false);
                    setEditingUrl(false);
                  }}
                  aria-label="Close video player"
                  className="stone-btn-ghost min-h-[38px] px-2.5 py-1 text-xs cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {findingVideo && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#1E1C19]/10 px-3 py-3 text-xs text-[#6B6254] dark:border-[#DCD3C4]/14 dark:text-[#BFB4A0]">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                <span>
                  Searching YouTube for {teacher || 'preferred teacher'} One-Shot matching{' '}
                  {difficulty ? DIFFICULTY_LIMITS[difficulty].ruleText : 'syllabus limit'}...
                </span>
              </div>
            )}

            {editingUrl && (
              <form onSubmit={handleSaveVideoUrl} className="mt-2.5 space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={videoUrlInput}
                    onChange={(e) => {
                      soundEngine.play('key');
                      setVideoUrlInput(e.target.value);
                    }}
                    maxLength={300}
                    placeholder="Paste YouTube URL or 11-character ID"
                    aria-label="YouTube video URL"
                    className="min-h-[44px] flex-1 rounded-xl border border-[#1E1C19]/15 bg-transparent px-3.5 py-2 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E] dark:focus:border-[#DCD3C4]"
                  />
                  <button
                    type="submit"
                    className="stone-btn-primary min-h-[44px] px-4 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Load Video
                  </button>
                </div>
                {videoInputError && (
                  <p className="text-xs font-medium text-[#6B6254] dark:text-[#DCD3C4]">
                    {videoInputError}
                  </p>
                )}
              </form>
            )}

            {videoId && !findingVideo && (
              <InteractiveStudyVideoPlayer
                videoId={videoId}
                videoUrl={savedVideoUrl}
                subjectId={blk.subjectId}
                chapterId={effectiveChapterId ?? blk.chapterId ?? videoKey}
                chapterName={blk.chapterName}
                maxHeightClass="max-h-[260px]"
                sliceStartSec={goalSlice?.startSec ?? 0}
                sliceEndSec={goalSlice?.endSec ?? null}
                sliceLabel={goalSlice?.label}
                goalId={blk.id}
                onGoalComplete={() => {
                  if (!blk.completed) {
                    toggleScheduleBlock(blk.id, true);
                  }
                  void ensureVideoNotesForGoal(blk);
                }}
                onOpenRevisionNotes={
                  effectiveChapterId
                    ? () => {
                        soundEngine.play('tap');
                        setNotesOpen(true);
                      }
                    : undefined
                }
              />
            )}
          </div>
        )}

        {notesOpen && effectiveChapterId && (
          <div className="mt-4 border-t border-[#1E1C19]/10 pt-4 dark:border-[#DCD3C4]/12">
            <AiChapterNotesPanel chapterId={effectiveChapterId} compact />
          </div>
        )}

        {/* Auto Video Notes Log Status Bar */}
        {!isWeeklyMockTest && videoId && autoNotesStatus !== 'idle' && autoNotesMessage && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/70 px-3.5 py-2.5 text-xs dark:border-[#DCD3C4]/14 dark:bg-[#141312]/70">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {autoNotesStatus === 'checking' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-[#181715] dark:text-[#DCD3C4]" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#181715] dark:text-[#DCD3C4]" aria-hidden="true" />
              )}
              <span className="text-[11px] font-medium text-[#4B453B] dark:text-[#CEC5B6]">
                {autoNotesMessage}
              </span>
            </div>

            {autoNotesStatus === 'saved' && effectiveChapterId && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    requestPdfNotesPreview(effectiveChapterId);
                  }}
                  className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  <span>Preview PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('progress');
                    downloadChapterNotesPdf({
                      chapterId: effectiveChapterId,
                      progress: state.chapterProgress[effectiveChapterId],
                      aiNotes: loadAiChapterNotes(notesLookupKey),
                    });
                  }}
                  className="stone-btn-primary min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>.pdf</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Built-in 10-15m Break Indicator before Next Block */}
        {nextGoal && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#1E1C19]/15 bg-[#F3EFE7]/55 px-3.5 py-2 text-[11px] text-[#5C5447] dark:border-[#DCD3C4]/16 dark:bg-[#161513]/65 dark:text-[#BFB4A0]">
            <div className="flex items-center gap-2 min-w-0">
              <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <strong className="text-[#181715] dark:text-[#EDE8DF]">
                  {blk.breakAfterMinutes ?? 15}m Reset Break
                </strong>{' '}
                before next goal: {nextGoal.timeSlot} · {nextGoal.chapterName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => goToGoal(goalIdx + 1)}
              className="font-mono text-[10px] font-semibold text-[#181715] underline-offset-2 hover:underline dark:text-[#DCD3C4] whitespace-nowrap cursor-pointer"
            >
              Jump to Next →
            </button>
          </div>
        )}
      </article>
    </div>
  );
};
