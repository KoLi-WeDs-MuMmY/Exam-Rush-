import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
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
}) => {
  const { state, recordWrongQuestions } = useStudyStore();
  const subjName = SUBJECT_MAP[subjectId]?.name ?? 'CBSE Class 10';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const pendingSeekSecRef = useRef<number | null>(null);

  const [ytApiFailed, setYtApiFailed] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);

  const [quizPayload, setQuizPayload] = useState<VideoQuizPayload | null>(() =>
    loadCachedVideoQuiz(chapterId, videoId)
  );
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  // Track which checkpoints have already been triggered or finished
  const [completedIds, setCompletedIds] = useState<Record<string, 'passed' | 'weak'>>({});
  const triggeredIdsRef = useRef<Set<string>>(new Set());

  // Active checkpoint quiz overlay state
  const [activeCheckpoint, setActiveCheckpoint] = useState<VideoCheckpoint | null>(null);
  const [answersByQId, setAnswersByQId] = useState<Record<string, number>>({});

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
        const cached = loadCachedVideoQuiz(chapterId, videoId);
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
        saveCachedVideoQuiz(chapterId, payload);
        setQuizPayload(payload);
      } catch (err) {
        setQuizError(
          err instanceof Error ? err.message : 'Unable to fetch AI video checkpoints.'
        );
      } finally {
        setLoadingQuiz(false);
      }
    },
    [chapterId, chapterName, subjectId, subjName, videoId]
  );

  // Reset checkpoint progress when video changes & auto-fetch AI topic checkpoints
  useEffect(() => {
    triggeredIdsRef.current = new Set();
    setCompletedIds({});
    setActiveCheckpoint(null);
    setAnswersByQId({});
    setDurationSec(0);
    setCurrentSec(0);
    setQuizPayload(loadCachedVideoQuiz(chapterId, videoId));
    void fetchCheckpoints(false, 0);
  }, [chapterId, videoId, fetchCheckpoints]);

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
                const seekTarget = pendingSeekSecRef.current;
                pendingSeekSecRef.current = null;
                player.seekTo?.(seekTarget, true);
                player.playVideo?.();
                setCurrentSec(seekTarget);
                clearPendingVideoTimestampJump();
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

          // YT.PlayerState.PLAYING === 1
          if (pState === 1 && dur > 20) {
            const payload = loadCachedVideoQuiz(chapterId, videoId);
            if (!payload?.checkpoints?.length) return;

            for (const cp of payload.checkpoints) {
              if (triggeredIdsRef.current.has(cp.id)) continue;
              const triggerSec =
                cp.triggerSeconds && cp.triggerSeconds > 10 && cp.triggerSeconds < dur - 5
                  ? cp.triggerSeconds
                  : Math.max(12, Math.round((cp.triggerPercent / 100) * dur));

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
        }, 800);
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
  }, [chapterId, videoId]);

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
    <div className="mt-3 space-y-3">
      {/* Video Container */}
      <div className="overflow-hidden rounded-xl border border-[#1E1C19]/15 bg-black shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85)] dark:border-[#DCD3C4]/18">
        <div className={`aspect-video w-full ${maxHeightClass}`}>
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
      </div>

      {/* Topic Transition Checkpoints Bar */}
      <div className="glass-surface-subtle p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F3EFE7]">
              <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>AI Topic Transition Quizzes</span>
              {quizPayload?.hasYouTubeTopics && (
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                  YT Chapters Synced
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
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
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
                      ? 'border-emerald-600/35 bg-emerald-500/10 text-[#181715] dark:text-[#F3EFE7]'
                      : status === 'weak'
                      ? 'border-amber-500/40 bg-amber-500/10 text-[#181715] dark:text-[#F3EFE7]'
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
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : status === 'weak' ? (
                      <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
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

      {/* Active In-Video Topic Transition Checkpoint Quiz Panel */}
      {activeCheckpoint && (
        <div className="glass-surface p-4 space-y-3.5 border-2 border-[#181715]/25 dark:border-[#DCD3C4]/30">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-2.5 dark:border-[#DCD3C4]/12">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                Topic Transition Check-In · Video Paused
              </p>
              <h4 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                {activeCheckpoint.topicTitle}
              </h4>
            </div>
            <button
              type="button"
              onClick={handleResumeVideo}
              className="stone-btn-ghost min-h-[34px] px-3 py-1 text-xs cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeAllAnswered ? 'Continue Video' : 'Skip & Resume'}</span>
            </button>
          </div>

          <div className="space-y-3">
            {activeCheckpoint.questions.map((q, qIdx) => {
              const selected = answersByQId[q.id];
              const answered = selected !== undefined;

              return (
                <div
                  key={q.id}
                  className="glass-surface-subtle p-3 space-y-2.5"
                >
                  <p className="text-xs sm:text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]">
                    Q{qIdx + 1}. {q.questionText}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt, oIdx) => {
                      const isSelected = selected === oIdx;
                      const isCorrect = oIdx === q.correctIndex;
                      let btnStyle =
                        'border-[#1E1C19]/15 bg-[#FAF8F4]/60 text-[#181715] hover:bg-[#EDE8DF] dark:border-[#DCD3C4]/15 dark:bg-[#141312] dark:text-[#EDE8DF]';
                      if (answered) {
                        if (isCorrect) {
                          btnStyle =
                            'border-emerald-600 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-semibold';
                        } else if (isSelected) {
                          btnStyle =
                            'border-rose-600 bg-rose-500/15 text-rose-900 dark:text-rose-200';
                        } else {
                          btnStyle =
                            'border-[#1E1C19]/10 opacity-55 dark:border-[#DCD3C4]/10';
                        }
                      }

                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={answered}
                          onClick={() => handleSelectOption(activeCheckpoint, qIdx, oIdx)}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
                        >
                          <span className="font-mono font-bold mr-1.5">
                            {['A', 'B', 'C', 'D'][oIdx]}.
                          </span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  {answered && (
                    <div className="rounded-lg bg-[#181715]/5 px-3 py-2 text-xs text-[#4B453B] dark:bg-[#DCD3C4]/8 dark:text-[#CEC5B6]">
                      <strong className="text-[#181715] dark:text-[#F3EFE7]">
                        {selected === q.correctIndex ? 'Correct · ' : 'Weakness Logged · '}
                      </strong>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {activeAllAnswered && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                {completedCount >= checkpoints.length
                  ? 'All lecture checkpoints done! Ready to build custom AI revision notes.'
                  : 'Checkpoint saved. Missed answers are logged to your Wrong-Question Vault.'}
              </span>
              <div className="flex items-center gap-2">
                {onOpenRevisionNotes && (
                  <button
                    type="button"
                    onClick={onOpenRevisionNotes}
                    className="stone-btn-ghost min-h-[38px] px-3 text-xs cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Generate AI Notes</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResumeVideo}
                  className="stone-btn-primary min-h-[38px] px-4 text-xs cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume Video</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
