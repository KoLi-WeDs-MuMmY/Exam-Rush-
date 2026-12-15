import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CHAPTER_MAP, SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import { AiModelChoice } from '../types/study';
import {
  AI_NOTES_UPDATED_EVENT,
  AiChapterNotesEntry,
  buildMasterySyncSummary,
  clearVideoWeaknesses,
  generateChapterNotesFromApi,
  loadAiChapterNotes,
  loadVideoWeaknesses,
  requestVideoTimestampJump,
  VideoQuizWeakness,
} from '../utils/aiChapterNotes';
import {
  downloadChapterNotesHtml,
  requestPdfNotesPreview,
} from '../utils/pdfExport';
import { soundEngine } from '../utils/soundEngine';
import { extractYouTubeVideoId } from '../utils/youtube';
import { MarkdownText } from './MarkdownText';

interface AiChapterNotesPanelProps {
  chapterId: string;
  compact?: boolean;
}

export const AiChapterNotesPanel: React.FC<AiChapterNotesPanelProps> = ({
  chapterId,
  compact = false,
}) => {
  const { state, updateChapterNotes } = useStudyStore();
  const chapter = CHAPTER_MAP[chapterId];
  const progress = state.chapterProgress[chapterId];
  const videoId = extractYouTubeVideoId(progress?.videoUrl ?? '');

  const [savedEntry, setSavedEntry] = useState<AiChapterNotesEntry | null>(() =>
    loadAiChapterNotes(chapterId)
  );
  const [weaknesses, setWeaknesses] = useState<VideoQuizWeakness[]>(() =>
    loadVideoWeaknesses(chapterId)
  );
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [appended, setAppended] = useState(false);

  useEffect(() => {
    const syncLocal = () => {
      setSavedEntry(loadAiChapterNotes(chapterId));
      setWeaknesses(loadVideoWeaknesses(chapterId));
    };
    syncLocal();
    window.addEventListener(AI_NOTES_UPDATED_EVENT, syncLocal);
    return () => window.removeEventListener(AI_NOTES_UPDATED_EVENT, syncLocal);
  }, [chapterId]);

  if (!chapter) return null;
  const subj = SUBJECT_MAP[chapter.subjectId];

  const handleGenerate = async () => {
    if (loading) return;
    soundEngine.play('tap');
    setLoading(true);
    setErrorMsg(null);
    try {
      const entry = await generateChapterNotesFromApi({
        subjectId: chapter.subjectId,
        subjectName: subj.name,
        chapterId: chapter.id,
        chapterName: chapter.name,
        existingNotes: progress?.notes ?? '',
        videoId,
        modelChoice,
      });
      setSavedEntry(entry);
      updateChapterNotes(chapter.id, buildMasterySyncSummary(entry));
      soundEngine.play('progress');
    } catch (err) {
      soundEngine.play('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate chapter notes.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!savedEntry?.notes) return;
    try {
      await navigator.clipboard.writeText(savedEntry.notes);
      soundEngine.play('tap');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      soundEngine.play('error');
    }
  };

  const handleAppendToPersonalNotes = () => {
    if (!savedEntry?.notes) return;
    soundEngine.play('progress');
    const existing = progress?.notes?.trim() ?? '';
    const prefix = existing ? `${existing}\n\n--- AI Revision Summary ---\n` : '';
    updateChapterNotes(chapterId, `${prefix}${savedEntry.notes}`.slice(0, 2000));
    setAppended(true);
    window.setTimeout(() => setAppended(false), 2000);
  };

  return (
    <div className="glass-surface-subtle p-4 space-y-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <BookMarked
              className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4] shrink-0"
              aria-hidden="true"
            />
            <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#F3EFE7]">
              AI Chapter &amp; Video Revision Notes
            </h3>
            {weaknesses.length > 0 && (
              <span className="font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                · {weaknesses.length} video weak spot{weaknesses.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6254] dark:text-[#9D9384]">
            Combines NCERT concepts, PYQ traps, your notes{videoId ? ', and attached YouTube lecture notes + quiz weak spots' : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-xl border border-[#1E1C19]/12 p-0.5 dark:border-[#DCD3C4]/15">
            {(['lite', 'flash'] as AiModelChoice[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setModelChoice(m);
                }}
                className={`rounded-lg px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                  modelChoice === m
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#6B6254] dark:text-[#9D9384]'
                }`}
              >
                {m === 'lite' ? 'Lite' : 'Flash'}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="stone-btn-primary min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Generating...</span>
              </>
            ) : savedEntry ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Regenerate Notes</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Generate AI Notes</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              requestPdfNotesPreview(chapterId);
            }}
            className="stone-btn-ghost min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>PDF Notes</span>
          </button>
        </div>
      </div>

      {weaknesses.length > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-900 dark:text-amber-200">
              Weaknesses logged from video checkpoints:
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                clearVideoWeaknesses(chapterId);
              }}
              title="Clear logged video weaknesses"
              className="inline-flex items-center gap-1 text-[10px] text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
          <ul className="mt-1 space-y-0.5 text-[11px] text-[#4B453B] dark:text-[#CEC5B6]">
            {weaknesses.slice(0, 3).map((w) => (
              <li key={w.id} className="truncate">
                • <strong>{w.topicTitle}:</strong> {w.questionText}
              </li>
            ))}
          </ul>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {savedEntry ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-2 text-[11px] text-[#6B6254] dark:border-[#DCD3C4]/12 dark:text-[#9D9384]">
            <span className="min-w-0">
              Updated {new Date(savedEntry.generatedAt).toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
              })}
              {savedEntry.videoTitle ? ` · Lecture: "${savedEntry.videoTitle.slice(0, 40)}"` : ''}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleAppendToPersonalNotes}
                className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
              >
                <span>{appended ? 'Saved to Notes' : 'Save to My Notes'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  requestPdfNotesPreview(chapterId);
                }}
                className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
              >
                <Printer className="h-3 w-3" aria-hidden="true" />
                <span>Preview &amp; .pdf</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  downloadChapterNotesHtml(chapterId, progress);
                }}
                className="stone-btn-ghost min-h-[32px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>HTML</span>
              </button>
            </div>
          </div>

          {savedEntry.timestampMarkers && savedEntry.timestampMarkers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {savedEntry.timestampMarkers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    requestVideoTimestampJump({
                      chapterId,
                      videoId: savedEntry.videoId || videoId || undefined,
                      seconds: m.seconds,
                      topic: m.topic,
                    });
                  }}
                  title={m.takeaway || m.topic}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[#1E1C19]/15 bg-[#FAF8F4] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#181715] transition-colors hover:bg-[#181715] hover:text-[#F6F3EC] dark:border-[#DCD3C4]/20 dark:bg-[#121110] dark:text-[#EDE8DF] dark:hover:bg-[#DCD3C4] dark:hover:text-[#0B0B0C] cursor-pointer"
                >
                  <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  <span>{m.timeLabel}</span>
                  <span className="max-w-[140px] truncate font-sans font-medium">
                    {m.topic}
                  </span>
                </button>
              ))}
            </div>
          )}

          {savedEntry.aiAdditions && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-xs text-[#4B453B] dark:border-amber-400/25 dark:bg-amber-950/20 dark:text-[#CEC5B6]">
              <p className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                AI Examiner Additions
              </p>
              <div className="mt-0.5">
                <MarkdownText text={savedEntry.aiAdditions} />
              </div>
            </div>
          )}

          {savedEntry.timestampMarkers && savedEntry.timestampMarkers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {savedEntry.timestampMarkers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    requestVideoTimestampJump({
                      chapterId,
                      videoId: savedEntry.videoId || videoId || undefined,
                      seconds: m.seconds,
                      topic: m.topic,
                    });
                  }}
                  title={m.takeaway || m.topic}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[#1E1C19]/15 bg-[#FAF8F4] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#181715] transition-colors hover:bg-[#181715] hover:text-[#F6F3EC] dark:border-[#DCD3C4]/20 dark:bg-[#121110] dark:text-[#EDE8DF] dark:hover:bg-[#DCD3C4] dark:hover:text-[#0B0B0C] cursor-pointer"
                >
                  <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  <span>{m.timeLabel}</span>
                  <span className="max-w-[140px] truncate font-sans font-medium">
                    {m.topic}
                  </span>
                </button>
              ))}
            </div>
          )}

          {savedEntry.aiAdditions && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-xs text-[#4B453B] dark:border-amber-400/25 dark:bg-amber-950/20 dark:text-[#CEC5B6]">
              <p className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                AI Examiner Additions
              </p>
              <div className="mt-0.5">
                <MarkdownText text={savedEntry.aiAdditions} />
              </div>
            </div>
          )}

          <div
            className={`${
              compact ? 'max-h-[320px]' : 'max-h-[420px]'
            } overflow-y-auto rounded-xl border border-[#1E1C19]/10 bg-[#FAF8F4]/70 p-3.5 text-sm dark:border-[#DCD3C4]/12 dark:bg-[#0B0B0C]/60`}
          >
            <MarkdownText text={savedEntry.notes} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#1E1C19]/15 px-3.5 py-4 text-center text-xs leading-relaxed text-[#6B6254] dark:border-[#DCD3C4]/18 dark:text-[#9D9384]">
          Tap <strong>Generate AI Notes</strong> or <strong>PDF Notes</strong> to synthesize your attached lecture notes, NCERT syllabus, and formulas into a downloadable <strong>.pdf</strong>.
        </div>
      )}
    </div>
  );
};
