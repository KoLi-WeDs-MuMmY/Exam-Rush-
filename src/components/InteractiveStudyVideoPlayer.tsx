import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import { SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import { SubjectId } from '../types/study';
import {
  clearPendingVideoTimestampJump,
  getPendingVideoTimestampJump,
  loadAiChapterNotes,
  loadCachedVideoQuiz,
  recordVideoWeakness,
  saveCachedVideoQuiz,
  subscribeVideoTimestampJump,
  VideoCheckpoint,
  VideoQuizPayload,
} from '../utils/aiChapterNotes';
import { soundEngine } from '../utils/soundEngine';
import { getYouTubeEmbedUrl, loadYouTubeIframeApi } from '../utils/youtube';

interface YTPlayerInstance {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  pauseVideo?: () => void;
  playVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  destroy?: () => void;
}

interface InteractiveStudyVideoPlayerProps {
  videoId: string;
  videoUrl: string;
  subjectId: SubjectId;
  chapterId: string;
  chapterName: string;
  maxHeightClass?: string;
  onOpenRevisionNotes?: () => void;
  /** Goal watch window: video starts at sliceStartSec and stops at sliceEndSec. */
  sliceStartSec?: number;
  sliceEndSec?: number | null;
  sliceLabel?: string;
  goalId?: string;
  /** Called once when the video reaches the end of the goal watch window. */
  onGoalComplete?: () => void;
}

function formatSecLabel(sec: number): string {
  const clean = Math.max(0, Math.round(sec));
  const h = Math.floor(clean / 3600);
  const m = Math.floor((clean % 3600) / 60);
  const s = clean % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const InteractiveStudyVideoPlayer: React.FC<InteractiveStudyVideoPlayerProps> = ({
  videoId,
  subjectId,
  chapterId,
  chapterName,
  maxHeightClass = 'max-h-[270px]',
  onOpenRevisionNotes,
  sliceStartSec = 0,
  sliceEndSec = null,
  sliceLabel,
  goalId,
  onGoalComplete,
}) => {
  const { state, recordWrongQuestions } = useStudyStore();
  const subjName = SUBJECT_MAP[subjectId]?.name ?? 'CBSE Class 10';
  const hasSliceEnd = typeof sliceEndSec === 'number' && sliceEndSec > sliceStartSec;
  const sliceKey = hasSliceEnd
    ? `${sliceStartSec}-${sliceEndSec}`
    : sliceStartSec > 0
    ? `from-${sliceStartSec}`
    : undefined;
  const onGoalCompleteRef = useRef(onGoalComplete);
  onGoalCompleteRef.current = onGoalComplete;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const pendingSeekSecRef = useRef<number | null>(null);

  const [ytApiFailed, setYtApiFailed] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);

  const [quizPayload, setQuizPayload] = useState<VideoQuizPayload | null>(() =>
    loadCachedVideoQuiz(chapterId, videoId, sliceKey)
  );
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [sliceDone, setSliceDone] = useState(false);
  const sliceDoneRef = useRef(false);
  const startedRef = useRef(false);

  // Track which checkpoints have already been triggered or finished
  const [completedIds, setCompletedIds] = useState<Record<string, 'passed' | 'weak'>>({});
  const triggeredIdsRef = useRef<Set<string>>(new Set());

  // Active checkpoint quiz overlay state
  const [activeCheckpoint, setActiveCheckpoint] = useState<VideoCheckpoint | null>(null);
  const [answersByQId, setAnswersByQId] = useState<Record<string, number>>({});

  // Focus Lecture mode: one clean screen with the video and the blocking quiz
  const [isFullscreen, setIsFullscreen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const toggleFocusMode = useCallback(async () => {
    soundEngine.play('tap');
    if (!isFullscreen) {
      try {
        await wrapperRef.current?.requestFullscreen?.();
      } catch {
        // Fall back to the in-page focus layout
      }
      setIsFullscreen(true);
      return;
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Ignore exit errors
    }
    setIsFullscreen(false);
  }, [isFullscreen]);

  // Keep the layout in sync when the OS or browser leaves fullscreen
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Subscribe to timestamp jump events from Saved Notes / PDF Modal
  useEffect(() => {
    const handleJump = (req: { chapterId?: string; videoId?: string; seconds: number }) => {
      const chapMatches = !req.chapterId || req.chapterId === chapterId;
      const vidMatches = !req.videoId || req.videoId === videoId;
      if (!chapMatches && !vidMatches) return;
      const targetSec = Math.max(0, Math.round(req.seconds));
      if (playerRef.current?.seekTo) {
        playerRef.current.seekTo(targetSec, true);
        playerRef.current.playVideo?.();
        setCurrentSec(targetSec);
        setActiveCheckpoint(null);
        clearPendingVideoTimestampJump();
      } else {
        pendingSeekSecRef.current = targetSec;
      }
    };

    const existingPending = getPendingVideoTimestampJump();
    if (existingPending) {
      handleJump(existingPending);
    }

    return subscribeVideoTimestampJump(handleJump);
  }, [chapterId, videoId]);

  const fetchCheckpoints = useCallback(
    async (forceRefresh = false, knownDuration = 0) => {
      if (!forceRefresh) {
        const cached = loadCachedVideoQuiz(chapterId, videoId, sliceKey);
        if (cached && cached.checkpoints.length > 0) {
          setQuizPayload(cached);
          return;
        }
      }

      setLoadingQuiz(true);
      setQuizError(null);
      try {
        const resp = await fetch('/api/ai/video-quiz', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subjectId,
            subjectName: subjName,
            chapterId,
            chapterName,
            videoId,
            durationSeconds: knownDuration,
            sliceStartSec,
            sliceEndSec: sliceEndSec ?? 0,
            sliceLabel: sliceLabel ?? '',
            // Quizzes run after the notes, so hand over the saved notes timeline
            timeline: (() => {
              const markers = loadAiChapterNotes(chapterId)?.parts?.find(
                (p) => (goalId && p.goalId === goalId) || (sliceLabel && p.sliceLabel === sliceLabel)
              )?.timestampMarkers ?? loadAiChapterNotes(chapterId)?.timestampMarkers ?? [];
              return markers.map((m) => `${m.timeLabel} ${m.topic}`.trim());
            })(),
            notesDigest: (loadAiChapterNotes(chapterId)?.notes ?? '').slice(0, 4000),
          }),
        });
        const data = (await resp.json()) as {
          videoTitle?: string;
          authorName?: string;
          hasYouTubeTopics?: boolean;
          checkpoints?: VideoCheckpoint[];
          modelUsed?: string;
          error?: string;
        };
        if (!resp.ok || !Array.isArray(data.checkpoints)) {
          throw new Error(data.error || 'Could not load topic checkpoint quizzes.');
        }

        const payload: VideoQuizPayload = {
          videoId,
          videoTitle: data.videoTitle ?? '',
          authorName: data.authorName ?? '',
          hasYouTubeTopics: Boolean(data.hasYouTubeTopics),
          checkpoints: data.checkpoints,
          modelUsed: data.modelUsed,
        };
        saveCachedVideoQuiz(chapterId, payload, sliceKey);
        setQuizPayload(payload);
      } catch (err) {
        setQuizError(
          err instanceof Error ? err.message : 'Unable to fetch AI video checkpoints.'
        );
      } finally {
        setLoadingQuiz(false);
      }
    },
    [chapterId, chapterName, subjectId, subjName, videoId, sliceStartSec, sliceEndSec, sliceLabel, sliceKey, goalId]
  );

  // Reset checkpoint progress when video or goal slice changes & auto-fetch AI topic checkpoints
  useEffect(() => {
    triggeredIdsRef.current = new Set();
    sliceDoneRef.current = false;
    startedRef.current = false;
    setSliceDone(false);
    setCompletedIds({});
    setActiveCheckpoint(null);
    setAnswersByQId({});
    setDurationSec(0);
    setCurrentSec(sliceStartSec);
    setQuizPayload(loadCachedVideoQuiz(chapterId, videoId, sliceKey));
    void fetchCheckpoints(false, 0);
  }, [chapterId, videoId, sliceStartSec, sliceKey, fetchCheckpoints]);

  // Mount YouTube IFrame Player API for live playback tracking + auto-pause at topic transitions
  useEffect(() => {
    let cancelled = false;
    let pollId: number | null = null;

    const initPlayer = async () => {
      try {
        await loadYouTubeIframeApi();
        if (cancelled || !containerRef.current) return;

        const w = window as unknown as {
          YT?: {
            Player: new (
              el: HTMLElement,
              opts: Record<string, unknown>
            ) => YTPlayerInstance;
          };
        };
        if (!w.YT?.Player) {
          setYtApiFailed(true);
          return;
        }

        // Clear any prior node
        containerRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.className = 'h-full w-full';
        containerRef.current.appendChild(mountEl);

        const player = new w.YT.Player(mountEl, {
          host: 'https://www.youtube-nocookie.com',
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              const dur = player.getDuration?.() ?? 0;
              if (dur > 0) setDurationSec(Math.round(dur));
              if (pendingSeekSecRef.current !== null) {
                // Explicit timestamp jump from notes / PDF preview wins over the slice start.
                const seekTarget = pendingSeekSecRef.current;
                pendingSeekSecRef.current = null;
                player.seekTo?.(seekTarget, true);
                player.playVideo?.();
                setCurrentSec(seekTarget);
                clearPendingVideoTimestampJump();
              } else if (sliceStartSec > 0 && !startedRef.current) {
                // Start the video at the time written in today's goal.
                startedRef.current = true;
                player.seekTo?.(sliceStartSec, true);
                player.playVideo?.();
                setTimeout(() => {
                  try {
                    player.seekTo?.(sliceStartSec, true);
                  } catch {
                    // ignore
                  }
                }, 350);
                setCurrentSec(sliceStartSec);
              }
            },
          },
        });
        playerRef.current = player;

        pollId = window.setInterval(() => {
          if (cancelled || !playerRef.current) return;
          const p = playerRef.current;
          const pState = p.getPlayerState?.();
          const dur = p.getDuration?.() ?? 0;
          const cur = p.getCurrentTime?.() ?? 0;
          if (dur > 0) setDurationSec(Math.round(dur));
          if (cur >= 0) setCurrentSec(Math.round(cur));

          // End the video automatically when the goal watch window is finished.
          if (
            hasSliceEnd &&
            sliceEndSec !== null &&
            cur >= sliceEndSec - 0.4 &&
            !sliceDoneRef.current
          ) {
            sliceDoneRef.current = true;
            p.pauseVideo?.();
            try {
              p.seekTo?.(sliceEndSec, true);
            } catch {
              // ignore seek errors near the end
            }
            setCurrentSec(Math.round(sliceEndSec));
            setSliceDone(true);
            soundEngine.play('milestone');
            onGoalCompleteRef.current?.();
            return;
          }

          if (sliceDoneRef.current) return;

          // YT.PlayerState.PLAYING === 1
          if (pState === 1 && dur > 20) {
            const payload = loadCachedVideoQuiz(chapterId, videoId, sliceKey);
            if (!payload?.checkpoints?.length) return;

            for (const cp of payload.checkpoints) {
              if (triggeredIdsRef.current.has(cp.id)) continue;
              let triggerSec =
                cp.triggerSeconds && cp.triggerSeconds > 10 && cp.triggerSeconds < dur - 5
                  ? cp.triggerSeconds
                  : Math.max(12, Math.round((cp.triggerPercent / 100) * dur));
              if (sliceKey) {
                const minTrigger = sliceStartSec > 0 ? sliceStartSec + 5 : 12;
                const maxTrigger = hasSliceEnd ? (sliceEndSec as number) - 2 : dur - 5;
                if (triggerSec < minTrigger || triggerSec > maxTrigger) {
                  // Keep the quiz inside the watched window if the video timing drifted.
                  triggerSec = Math.max(
                    minTrigger,
                    Math.min(maxTrigger, Math.round(minTrigger + ((cp.triggerPercent / 100) * (maxTrigger - minTrigger))))
                  );
                }
              }

              // Quiz pops up only after the player reaches the exact playback second.
              if (cur >= triggerSec) {
                triggeredIdsRef.current.add(cp.id);
                p.pauseVideo?.();
                soundEngine.play('chime');
                setAnswersByQId({});
                setActiveCheckpoint(cp);
                break;
              }
            }
          }
        }, 500);
      } catch {
        if (!cancelled) setYtApiFailed(true);
      }
    };

    setYtApiFailed(false);
    void initPlayer();

    return () => {
      cancelled = true;
      if (pollId !== null) window.clearInterval(pollId);
      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [chapterId, videoId, sliceStartSec, sliceEndSec, hasSliceEnd, sliceKey]);

  const openCheckpointQuiz = (cp: VideoCheckpoint, seekToCheckpoint = false) => {
    soundEngine.play('tap');
    triggeredIdsRef.current.add(cp.id);
    if (seekToCheckpoint && playerRef.current && durationSec > 0) {
      const targetSec =
        cp.triggerSeconds && cp.triggerSeconds < durationSec
          ? cp.triggerSeconds
          : Math.round((cp.triggerPercent / 100) * durationSec);
      playerRef.current.seekTo?.(targetSec, true);
    }
    playerRef.current?.pauseVideo?.();
    setAnswersByQId({});
    setActiveCheckpoint(cp);
  };

  const handleSelectOption = (
    cp: VideoCheckpoint,
    qIdx: number,
    optionIdx: number
  ) => {
    const q = cp.questions[qIdx];
    if (!q || answersByQId[q.id] !== undefined) return;

    const nextAnswers = { ...answersByQId, [q.id]: optionIdx };
    setAnswersByQId(nextAnswers);

    const isCorrect = optionIdx === q.correctIndex;
    if (isCorrect) {
      soundEngine.play('progress');
    } else {
      soundEngine.play('error');
      const studentAns = q.options[optionIdx] ?? `Option ${optionIdx + 1}`;
      const correctAns = q.options[q.correctIndex] ?? `Option ${q.correctIndex + 1}`;
      recordVideoWeakness({
        id: `vw-${chapterId}-${videoId}-${q.id}`,
        chapterId,
        videoId,
        videoTitle: quizPayload?.videoTitle || undefined,
        topicTitle: cp.topicTitle,
        questionText: q.questionText,
        studentAnswer: studentAns,
        correctAnswer: correctAns,
        explanation: q.explanation,
        recordedAt: state.activeDate,
      });
      recordWrongQuestions([
        {
          id: `video-${videoId}-${q.id}`,
          source: 'mcq',
          subjectId,
          chapterId,
          chapterName,
          type: 'mcq',
          marks: 1,
          questionText: `[Video · ${cp.topicTitle}] ${q.questionText}`,
          options: q.options,
          correctIndex: q.correctIndex,
          studentAnswer: studentAns,
          correctAnswer: correctAns,
          explanation: q.explanation,
        },
      ]);
    }

    // Update checkpoint completion badge if all questions answered
    const allDone = cp.questions.every((item) => nextAnswers[item.id] !== undefined);
    if (allDone) {
      const anyWrong = cp.questions.some(
        (item) => nextAnswers[item.id] !== item.correctIndex
      );
      setCompletedIds((prev) => ({
        ...prev,
        [cp.id]: anyWrong ? 'weak' : 'passed',
      }));
    }
  };

  const handleResumeVideo = () => {
    soundEngine.play('tap');
    setActiveCheckpoint(null);
    playerRef.current?.playVideo?.();
  };

  const checkpoints = quizPayload?.checkpoints ?? [];
  const activeAllAnswered =
    activeCheckpoint !== null &&
    activeCheckpoint.questions.every((q) => answersByQId[q.id] !== undefined);
  const completedCount = Object.keys(completedIds).length;

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[88] flex h-full w-full flex-col gap-2 overflow-y-auto bg-[#04060A] px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]'
          : 'mt-3 space-y-3'
      }
    >
      {isFullscreen && (
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-wider text-white/55">
              Focus Lecture
            </p>
            <p className="truncate text-xs font-semibold text-white">{chapterName}</p>
          </div>
          <button
            type="button"
            onClick={() => void toggleFocusMode()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      )}

      {/* Video Container */}
      <div
        className={`relative overflow-hidden rounded-xl border border-[#1E1C19]/15 bg-black shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85)] dark:border-[#DCD3C4]/18 ${
          isFullscreen ? 'shrink-0 border-white/15' : ''
        }`}
      >
        <div className={`aspect-video w-full ${isFullscreen ? 'max-h-none' : maxHeightClass}`}>
          {ytApiFailed ? (
            <iframe
              title={`${chapterName} YouTube study video`}
              src={getYouTubeEmbedUrl(videoId)}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : (
            <div ref={containerRef} className="h-full w-full" />
          )}
        </div>

        {/* Goal watch window finished: the video stopped by itself */}
        {sliceDone && !activeCheckpoint && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 px-4 text-center backdrop-blur-[40%]">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">
              Goal watch window finished
            </p>
            <h4 className="font-display text-base font-bold text-white sm:text-lg">
              {sliceLabel ? `Watched ${sliceLabel}` : 'Goal video completed'}
            </h4>
            <p className="max-w-sm text-xs leading-relaxed text-white/70">
              The video stopped at the end time of this goal. Your notes part is saved in Mastery.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  sliceDoneRef.current = false;
                  setSliceDone(false);
                  playerRef.current?.seekTo?.(sliceStartSec, true);
                  playerRef.current?.playVideo?.();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-black hover:bg-white/90 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Watch Again</span>
              </button>
              {onOpenRevisionNotes && (
                <button
                  type="button"
                  onClick={onOpenRevisionNotes}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open AI Notes</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Blocking quiz layer: the lecture cannot be touched until it is answered */}
        {activeCheckpoint && (
          <div
            className={
              isFullscreen
                ? 'fixed inset-0 z-[95] flex flex-col bg-[#04060A]'
                : 'absolute inset-0 z-20 flex flex-col bg-black/92 backdrop-blur-sm'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-3 py-2">
              <div className="min-w-0">
                <p className="font-mono text-[9px] uppercase tracking-wider text-white/55">
                  Lecture Paused at {formatSecLabel(currentSec)}
                  {activeCheckpoint.triggerSeconds
                    ? ` · Quiz set for ${formatSecLabel(activeCheckpoint.triggerSeconds)}`
                    : ''}
                </p>
                <h4 className="truncate font-display text-xs font-bold text-white sm:text-sm">
                  {activeCheckpoint.topicTitle}
                </h4>
              </div>
              <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white/75">
                {Object.keys(answersByQId).length}/{activeCheckpoint.questions.length} answered
              </span>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
              {activeCheckpoint.questions.map((q, qIdx) => {
                const selected = answersByQId[q.id];
                const answered = selected !== undefined;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-white/12 bg-white/[0.06] p-3 space-y-2"
                  >
                    <p className="text-xs font-semibold text-white sm:text-sm">
                      Q{qIdx + 1}. {q.questionText}
                    </p>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const isSelected = selected === oIdx;
                        const isCorrect = oIdx === q.correctIndex;
                        let btnStyle =
                          'border-white/18 bg-white/[0.06] text-white hover:bg-white/[0.12]';
                        if (answered) {
                          if (isCorrect) {
                            btnStyle =
                              'border-white bg-white text-black font-semibold';
                          } else if (isSelected) {
                            btnStyle = 'border-white/60 bg-white/20 text-white line-through';
                          } else {
                            btnStyle = 'border-white/10 opacity-50 text-white';
                          }
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={answered}
                            onClick={() => handleSelectOption(activeCheckpoint, qIdx, oIdx)}
                            className={`rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
                          >
                            <span className="mr-1.5 font-mono font-bold">
                              {['A', 'B', 'C', 'D'][oIdx]}.
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <p className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] leading-snug text-white/85">
                        <strong className="text-white">
                          {selected === q.correctIndex ? 'Correct · ' : 'Weakness Logged · '}
                        </strong>
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-white/12 px-3 py-2.5">
              <button
                type="button"
                disabled={!activeAllAnswered}
                onClick={handleResumeVideo}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-white text-xs font-bold text-black transition-opacity disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {activeAllAnswered
                    ? 'Resume Lecture'
                    : 'Answer every question to unlock the lecture'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Topic Transition Checkpoints Bar */}
      <div
        className={
          isFullscreen
            ? 'shrink-0 rounded-xl border border-white/12 bg-white/[0.06] p-3 space-y-2.5'
            : 'glass-surface-subtle p-3 space-y-2.5'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
              <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>AI Topic Transition Quizzes</span>
              {quizPayload?.hasYouTubeTopics && (
                <span className="rounded-md border border-[#1E1C19]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#4B453B] dark:border-[#DCD3C4]/20 dark:text-[#CEC5B6]">
                  Timed to video
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              {quizPayload?.videoTitle
                ? quizPayload.videoTitle
                : 'Auto-pauses at topic switches to test recall & log weaknesses'}
              {durationSec > 0 ? ` · ${formatSecLabel(currentSec)} / ${formatSecLabel(durationSec)}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void toggleFocusMode()}
              aria-label={isFullscreen ? 'Exit focus lecture' : 'Open focus lecture'}
              className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isFullscreen ? 'Exit' : 'Focus'}</span>
            </button>
            <button
              type="button"
              disabled={loadingQuiz}
              onClick={() => void fetchCheckpoints(true, durationSec)}
              className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] cursor-pointer disabled:opacity-50"
            >
              {loadingQuiz ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{checkpoints.length > 0 ? 'Refresh Quizzes' : 'Load Quizzes'}</span>
            </button>

            {onOpenRevisionNotes && (
              <button
                type="button"
                onClick={onOpenRevisionNotes}
                className="stone-btn-primary min-h-[32px] px-2.5 py-1 text-[11px] cursor-pointer"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>AI Notes</span>
              </button>
            )}
          </div>
        </div>

        {quizError && (
          <div className="flex items-center gap-2 rounded-lg border border-[#1E1C19]/20 bg-[#1E1C19]/5 px-2.5 py-1.5 text-[11px] text-[#4B453B] dark:border-[#DCD3C4]/20 dark:bg-[#DCD3C4]/5 dark:text-[#CEC5B6]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{quizError}</span>
          </div>
        )}

        {loadingQuiz && checkpoints.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-[#6B6254] dark:text-[#9D9384] py-1">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Analyzing YouTube lecture topics &amp; building checkpoint MCQs...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {checkpoints.map((cp, idx) => {
              const status = completedIds[cp.id];
              const isOpen = activeCheckpoint?.id === cp.id;
              const timeHint =
                cp.triggerSeconds && (!durationSec || cp.triggerSeconds < durationSec)
                  ? formatSecLabel(cp.triggerSeconds)
                  : durationSec > 0
                  ? formatSecLabel((cp.triggerPercent / 100) * durationSec)
                  : `${cp.triggerPercent}%`;

              return (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => openCheckpointQuiz(cp, false)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all cursor-pointer ${
                    isOpen
                      ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                      : status === 'passed'
                      ? 'border-[#181715]/60 bg-[#181715]/10 text-[#181715] dark:border-[#DCD3C4]/60 dark:bg-[#DCD3C4]/10 dark:text-[#F3EFE7]'
                      : status === 'weak'
                      ? 'border-[#181715]/30 bg-[#181715]/5 text-[#181715] dark:border-[#DCD3C4]/30 dark:bg-[#DCD3C4]/5 dark:text-[#F3EFE7]'
                      : 'border-[#1E1C19]/15 bg-[#FAF8F4]/55 text-[#181715] hover:bg-[#EDE8DF] dark:border-[#DCD3C4]/15 dark:bg-[#181715]/65 dark:text-[#EDE8DF]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] opacity-75">
                      Topic {idx + 1} · @{timeHint}
                    </p>
                    <p className="truncate font-semibold">{cp.topicTitle}</p>
                  </div>
                  <span className="shrink-0">
                    {status === 'passed' ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : status === 'weak' ? (
                      <AlertCircle className="h-4 w-4" />
                    ) : (
                      <Play className="h-3.5 w-3.5 opacity-75" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
