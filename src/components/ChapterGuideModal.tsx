import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  FileQuestion,
  Loader2,
  MessageSquare,
  Printer,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import {
  CHAPTER_MAP,
  STAGE_LABELS,
  SUBJECT_MAP,
} from '../data/curriculum';
import {
  DIFFICULTY_LIMITS,
  resolveTeacherVideoForChapter,
} from '../data/teacherVideos';
import { useStudyStore } from '../store/useStudyStore';
import { WorkaroundStage } from '../types/study';
import {
  getPendingVideoTimestampJump,
  subscribeVideoTimestampJump,
} from '../utils/aiChapterNotes';
import {
  downloadChapterNotesHtml,
  requestPdfNotesPreview,
} from '../utils/pdfExport';
import { soundEngine } from '../utils/soundEngine';
import { extractYouTubeVideoId } from '../utils/youtube';
import { AiChapterNotesPanel } from './AiChapterNotesPanel';
import { InteractiveStudyVideoPlayer } from './InteractiveStudyVideoPlayer';

interface ChapterGuideModalProps {
  chapterId: string | null;
  onClose: () => void;
  onPracticeChapter?: (chapterId: string) => void;
  onAskAiChapter?: (chapterId: string) => void;
}

export const ChapterGuideModal: React.FC<ChapterGuideModalProps> = ({
  chapterId,
  onClose,
  onPracticeChapter,
  onAskAiChapter,
}) => {
  const {
    state,
    toggleChapterStage,
    updateChapterNotes,
    updateChapterVideoUrl,
  } = useStudyStore();
  const [findingVideo, setFindingVideo] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);

  useEffect(() => {
    if (!chapterId) return;
    const scrollIfMatch = (req: { chapterId?: string }) => {
      if (req.chapterId === chapterId) {
        window.setTimeout(() => {
          document
            .getElementById('chapter-video-url')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    };
    const pending = getPendingVideoTimestampJump();
    if (pending) scrollIfMatch(pending);
    return subscribeVideoTimestampJump(scrollIfMatch);
  }, [chapterId]);

  if (!chapterId) return null;
  const chapter = CHAPTER_MAP[chapterId];
  if (!chapter) return null;

  const progress = state.chapterProgress[chapter.id] ?? {
    stages: {
      concept: false,
      pyq: false,
      ncertScan: false,
      writtenRecall: false,
    },
    notes: '',
    videoUrl: '',
  };
  const videoId = extractYouTubeVideoId(progress.videoUrl ?? '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chapter-guide-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="glass-surface max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-b-none p-5 sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#1E1C19]/12 pb-4 dark:border-[#DCD3C4]/14">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              {SUBJECT_MAP[chapter.subjectId].name} · {chapter.unitOrBook} ·{' '}
              {chapter.weightageLabel}
            </p>
            <h2
              id="chapter-guide-title"
              className="font-display mt-1 text-lg font-bold text-[#181715] dark:text-[#F3EFE7] sm:text-xl"
            >
              {chapter.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
              {DIFFICULTY_LIMITS[chapter.difficulty].label} (
              {DIFFICULTY_LIMITS[chapter.difficulty].ruleText}) ·{' '}
              {chapter.recommendedTeacher}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chapter guide"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#6B6254] transition-colors hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {(
            [
              { stage: 'concept' as WorkaroundStage, text: chapter.workaround.conceptTip },
              { stage: 'pyq' as WorkaroundStage, text: chapter.workaround.pyqTarget },
              { stage: 'ncertScan' as WorkaroundStage, text: chapter.workaround.ncertFocus },
              { stage: 'writtenRecall' as WorkaroundStage, text: chapter.workaround.recallDrill },
            ]
          ).map((item) => {
            const isDone = progress.stages[item.stage];
            return (
              <div
                key={item.stage}
                className="flex flex-col gap-3 border-b border-[#1E1C19]/10 pb-4 last:border-b-0 last:pb-0 dark:border-[#DCD3C4]/12 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]">
                    {STAGE_LABELS[item.stage]}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                    {item.text}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toggleChapterStage(chapter.id, item.stage)}
                  className={`min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer ${
                    isDone ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {isDone && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{isDone ? 'Completed' : 'Mark Done'}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Linked One-Shot YouTube URL + Interactive Checkpoint Player */}
        <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
          <label
            htmlFor="chapter-video-url"
            className="flex items-center gap-2 font-display text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]"
          >
            <Video className="h-4 w-4 text-[#6B6254] dark:text-[#BFB4A0]" aria-hidden="true" />
            <span>Linked YouTube One-Shot Video</span>
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="chapter-video-url"
              type="url"
              value={progress.videoUrl ?? ''}
              onChange={(e) => updateChapterVideoUrl(chapter.id, e.target.value)}
              placeholder="Paste any YouTube URL (e.g. https://youtu.be/...)"
              className="min-h-[44px] flex-1 rounded-xl border border-[#1E1C19]/15 bg-transparent px-3.5 py-2 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E] dark:focus:border-[#DCD3C4]"
            />
            <button
              type="button"
              disabled={findingVideo}
              onClick={async () => {
                soundEngine.play('tap');
                setFindingVideo(true);
                setFindError(null);
                try {
                  const res = await resolveTeacherVideoForChapter(chapter.id);
                  if (res?.videoUrl) {
                    updateChapterVideoUrl(chapter.id, res.videoUrl);
                    soundEngine.play('progress');
                  } else {
                    setFindError(
                      `No ${DIFFICULTY_LIMITS[chapter.difficulty].ruleText} one-shot found automatically.`
                    );
                  }
                } catch {
                  setFindError('Could not fetch teacher video right now.');
                } finally {
                  setFindingVideo(false);
                }
              }}
              className="stone-btn-ghost min-h-[44px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {findingVideo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {findingVideo
                  ? 'Finding...'
                  : `Auto-Find ${chapter.recommendedTeacher.split('(')[0].trim()}`}
              </span>
            </button>
          </div>
          {findError && (
            <p className="mt-1.5 text-xs text-[#6B2D26] dark:text-[#F4B8AE]">
              {findError}
            </p>
          )}

          {videoId && (
            <InteractiveStudyVideoPlayer
              videoId={videoId}
              videoUrl={progress.videoUrl ?? ''}
              subjectId={chapter.subjectId}
              chapterId={chapter.id}
              chapterName={chapter.name}
              maxHeightClass="max-h-[280px]"
              onOpenRevisionNotes={() => {
                soundEngine.play('tap');
                document
                  .getElementById('chapter-ai-revision-notes')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          )}
        </div>

        {/* AI Chapter Revision Notes */}
        <div
          id="chapter-ai-revision-notes"
          className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14"
        >
          <AiChapterNotesPanel chapterId={chapter.id} />
        </div>

        {/* Personal Chapter Notes */}
        <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
          <label
            htmlFor="chapter-notes-box"
            className="block font-display text-sm font-semibold text-[#181715] dark:text-[#F3EFE7]"
          >
            Chapter Formulas, Keywords & Personal Notes
          </label>
          <textarea
            id="chapter-notes-box"
            rows={4}
            value={progress.notes}
            onChange={(e) => updateChapterNotes(chapter.id, e.target.value)}
            placeholder="Write key formulas, bold terms, or questions you got wrong..."
            className="mt-2 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-3 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E] dark:focus:border-[#DCD3C4]"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onPracticeChapter && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  onClose();
                  onPracticeChapter(chapter.id);
                }}
                className="stone-btn-ghost min-h-[42px] px-3.5 text-xs cursor-pointer"
              >
                <FileQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Practice PYQs</span>
              </button>
            )}
            {onAskAiChapter && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  onClose();
                  onAskAiChapter(chapter.id);
                }}
                className="stone-btn-ghost min-h-[42px] px-3.5 text-xs cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ask AI Helper</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                requestPdfNotesPreview(chapter.id);
              }}
              className="stone-btn-ghost min-h-[42px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create PDF Notes</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                downloadChapterNotesHtml(chapter.id, progress);
              }}
              className="stone-btn-ghost min-h-[42px] px-3.5 text-xs cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Sheet</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="stone-btn-primary min-h-[44px] px-5 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

