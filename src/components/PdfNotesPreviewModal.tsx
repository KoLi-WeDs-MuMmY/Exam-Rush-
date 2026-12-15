import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  Download,
  FileText,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import {
  CHAPTER_MAP,
  STAGE_LABELS,
  STAGE_ORDER,
  SUBJECT_MAP,
} from '../data/curriculum';
import { getBankPyqs } from '../data/questionBank';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import { useStudyStore } from '../store/useStudyStore';
import {
  AI_NOTES_UPDATED_EVENT,
  AiChapterNotesEntry,
  buildMasterySyncSummary,
  generateChapterNotesFromApi,
  loadAiChapterNotes,
  loadVideoWeaknesses,
  requestVideoTimestampJump,
} from '../utils/aiChapterNotes';
import { requestPrintChapterNotes } from '../utils/pdfExport';
import { downloadChapterNotesPdf } from '../utils/pdfNotesGenerator';
import { soundEngine } from '../utils/soundEngine';
import { extractYouTubeVideoId } from '../utils/youtube';
import { MarkdownText } from './MarkdownText';

interface PdfNotesPreviewModalProps {
  chapterId: string | null;
  onClose: () => void;
}

export const PdfNotesPreviewModal: React.FC<PdfNotesPreviewModalProps> = ({
  chapterId,
  onClose,
}) => {
  const { state, updateChapterNotes } = useStudyStore();
  const [aiNotes, setAiNotes] = useState<AiChapterNotesEntry | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadedToast, setDownloadedToast] = useState(false);

  const chapter = chapterId ? CHAPTER_MAP[chapterId] : null;
  const progress = chapterId ? state.chapterProgress[chapterId] : undefined;
  const videoId = extractYouTubeVideoId(progress?.videoUrl ?? '');

  useEffect(() => {
    if (!chapterId) {
      setAiNotes(null);
      setErrorMsg(null);
      return;
    }
    const existing = loadAiChapterNotes(chapterId);
    setAiNotes(existing);
    setErrorMsg(null);

    const onSync = () => setAiNotes(loadAiChapterNotes(chapterId));
    window.addEventListener(AI_NOTES_UPDATED_EVENT, onSync);

    // Auto-generate when user opens PDF Notes for a chapter (especially with video attached) if none exist yet
    const ch = CHAPTER_MAP[chapterId];
    if (!existing && ch) {
      const subj = SUBJECT_MAP[ch.subjectId];
      const prog = state.chapterProgress[chapterId];
      const vid = extractYouTubeVideoId(prog?.videoUrl ?? '');
      setGenerating(true);
      generateChapterNotesFromApi({
        subjectId: ch.subjectId,
        subjectName: subj.name,
        chapterId: ch.id,
        chapterName: ch.name,
        existingNotes: prog?.notes ?? '',
        videoId: vid,
        modelChoice: 'lite',
      })
        .then((entry) => {
          setAiNotes(entry);
          updateChapterNotes(ch.id, buildMasterySyncSummary(entry));
        })
        .catch((err) => {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Could not generate AI lecture notes automatically. You can still download the NCERT sheet.'
          );
        })
        .finally(() => setGenerating(false));
    }

    return () => window.removeEventListener(AI_NOTES_UPDATED_EVENT, onSync);
  }, [chapterId]);

  if (!chapterId || !chapter) return null;

  const subj = SUBJECT_MAP[chapter.subjectId];
  const formulas = FORMULA_FLASHCARDS.filter((f) => f.chapterId === chapter.id);
  const pyqs = getBankPyqs(chapter.subjectId, chapter.id).slice(0, 4);
  const weaknesses = loadVideoWeaknesses(chapter.id);

  const handleRegenerate = async () => {
    if (generating) return;
    soundEngine.play('tap');
    setGenerating(true);
    setErrorMsg(null);
    try {
      const entry = await generateChapterNotesFromApi({
        subjectId: chapter.subjectId,
        subjectName: subj.name,
        chapterId: chapter.id,
        chapterName: chapter.name,
        existingNotes: progress?.notes ?? '',
        videoId,
        modelChoice: 'lite',
      });
      setAiNotes(entry);
      updateChapterNotes(chapter.id, buildMasterySyncSummary(entry));
      soundEngine.play('progress');
    } catch (err) {
      soundEngine.play('error');
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh PDF notes.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = () => {
    soundEngine.play('progress');
    const ok = downloadChapterNotesPdf({
      chapterId: chapter.id,
      progress,
      aiNotes,
    });
    if (ok) {
      setDownloadedToast(true);
      window.setTimeout(() => setDownloadedToast(false), 2400);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-modal-title"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="glass-surface flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-b-none sm:rounded-2xl">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E1C19]/12 px-5 py-4 dark:border-[#DCD3C4]/14">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#BFB4A0]">
              {subj.name} ({subj.code}) · {chapter.weightageLabel} · PDF Study Sheet
            </p>
            <h2
              id="pdf-preview-modal-title"
              className="font-display mt-0.5 text-base font-bold text-[#181715] dark:text-[#F3EFE7] sm:text-lg"
            >
              {chapter.name}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleRegenerate()}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap cursor-pointer disabled:opacity-55"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{generating ? 'Inspecting Video & Chapter...' : 'Refresh with AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                requestPrintChapterNotes(chapter.id);
              }}
              className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>

            <button
              type="button"
              disabled={generating}
              onClick={handleDownloadPdf}
              className="stone-btn-primary min-h-[40px] px-4 text-xs whitespace-nowrap cursor-pointer disabled:opacity-55"
            >
              {downloadedToast ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{downloadedToast ? 'Saved .pdf' : 'Download .pdf'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF preview"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#6B6254] hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Document Preview Body */}
        <div className="flex-1 overflow-y-auto bg-[#EFEAE0]/60 p-4 dark:bg-[#0B0B0C]/70 sm:p-6">
          {generating && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-4 py-3 text-xs text-[#4B453B] dark:border-[#DCD3C4]/20 dark:bg-[#141416] dark:text-[#CEC5B6]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              <span>
                {videoId
                  ? 'Inspecting your attached lecture video topics, lecture notes, NCERT focus, and quiz weaknesses...'
                  : 'Synthesizing NCERT concepts, board formulas, and PYQ traps into PDF notes...'}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Simulated Crisp Print Sheet */}
          <div className="mx-auto max-w-2xl rounded-2xl border border-[#1E1C19]/12 bg-[#FDFBF7] p-5 text-[#181715] shadow-sm dark:border-[#DCD3C4]/15 dark:bg-[#141416] dark:text-[#F3EFE7] sm:p-7">
            <div className="border-b border-[#1E1C19]/12 pb-4 dark:border-[#DCD3C4]/14">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {subj.name} · {chapter.unitOrBook} · {chapter.weightageLabel}
                </span>
              </div>
              <h3 className="font-display mt-1.5 text-xl font-bold text-[#181715] dark:text-[#F3EFE7]">
                {chapter.name}
              </h3>

              {(videoId || aiNotes?.videoTitle) && (
                <div className="mt-2.5 flex flex-wrap items-start gap-2 rounded-xl border border-[#1E1C19]/10 bg-[#F3EFE6] px-3 py-2 text-xs text-[#4B453B] dark:border-[#DCD3C4]/12 dark:bg-[#1C1B1A] dark:text-[#CEC5B6]">
                  <Video className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      Attached Lecture Included:{' '}
                    </span>
                    <span>
                      {aiNotes?.videoTitle || `YouTube Lecture (${videoId})`}
                      {aiNotes?.videoAuthor ? ` · ${aiNotes.videoAuthor}` : ''}
                    </span>
                    {aiNotes?.videoTopics && aiNotes.videoTopics.length > 0 && (
                      <p className="mt-1 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                        Topics: {aiNotes.videoTopics.slice(0, 6).join(' · ')}
                      </p>
                    )}

                    {aiNotes?.timestampMarkers && aiNotes.timestampMarkers.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {aiNotes.timestampMarkers.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              soundEngine.play('tap');
                              requestVideoTimestampJump({
                                chapterId: chapter.id,
                                videoId: aiNotes.videoId || videoId || undefined,
                                seconds: m.seconds,
                                topic: m.topic,
                              });
                              onClose();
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
                  </div>
                </div>
              )}
            </div>

            {aiNotes?.aiAdditions && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3.5 py-2.5 text-xs text-[#4B453B] dark:border-amber-400/25 dark:bg-amber-950/20 dark:text-[#CEC5B6]">
                <p className="font-display text-xs font-bold text-[#181715] dark:text-[#F3EFE7]">
                  AI Examiner Additions &amp; High-Yield Tips
                </p>
                <div className="mt-1">
                  <MarkdownText text={aiNotes.aiAdditions} />
                </div>
              </div>
            )}

            {aiNotes?.notes ? (
              <div className="mt-5">
                <MarkdownText text={aiNotes.notes} />
              </div>
            ) : (
              !generating && (
                <div className="mt-5 rounded-xl border border-dashed border-[#1E1C19]/15 p-4 text-center text-xs text-[#6B6254] dark:border-[#DCD3C4]/18 dark:text-[#9D9384]">
                  <Sparkles className="mx-auto mb-1.5 h-4 w-4" aria-hidden="true" />
                  Tap <strong>Refresh with AI</strong> above to generate full AI revision notes, or click{' '}
                  <strong>Download .pdf</strong> to export the NCERT checklist, formulas & PYQs immediately.
                </div>
              )
            )}

            {/* 4-Stage Workaround */}
            <div className="mt-6 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
              <h4 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>4-Stage Board Workaround</span>
              </h4>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                {STAGE_ORDER.map((st) => {
                  const done = progress?.stages[st];
                  const val =
                    st === 'concept'
                      ? chapter.workaround.conceptTip
                      : st === 'pyq'
                      ? chapter.workaround.pyqTarget
                      : st === 'ncertScan'
                      ? chapter.workaround.ncertFocus
                      : chapter.workaround.recallDrill;
                  return (
                    <li key={st}>
                      <strong className="text-[#181715] dark:text-[#F3EFE7]">
                        {done ? '✓ ' : ''}
                        {STAGE_LABELS[st]}:
                      </strong>{' '}
                      {val}
                    </li>
                  );
                })}
              </ul>
            </div>

            {formulas.length > 0 && (
              <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                  Key Formulas & Board Traps
                </h4>
                <div className="mt-2 space-y-2">
                  {formulas.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-lg border border-[#1E1C19]/10 bg-[#F7F4EC] p-2.5 text-xs dark:border-[#DCD3C4]/12 dark:bg-[#191817]"
                    >
                      <p className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                        {f.title}: <span className="font-mono">{f.formulaLatex.replace(/\$\$/g, '')}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                        {f.variablesNote} · Trap: {f.boardTrap}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pyqs.length > 0 && (
              <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                  High-Yield Board PYQs
                </h4>
                <div className="mt-2 space-y-2">
                  {pyqs.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-lg border border-[#1E1C19]/10 bg-[#F7F4EC] p-2.5 text-xs dark:border-[#DCD3C4]/12 dark:bg-[#191817]"
                    >
                      <p className="font-semibold text-[#181715] dark:text-[#F3EFE7]">
                        Q{idx + 1} [{q.yearTag}, {q.marks}m]: {q.questionText}
                      </p>
                      {q.keyPoints.length > 0 && (
                        <p className="mt-1 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                          Key Points: {q.keyPoints.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {weaknesses.length > 0 && (
              <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                  Video Quiz Weaknesses Logged ({weaknesses.length})
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                  {weaknesses.slice(0, 5).map((w) => (
                    <li key={w.id}>
                      • <strong>{w.topicTitle}:</strong> {w.questionText}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {progress?.notes?.trim() && (
              <div className="mt-5 border-t border-[#1E1C19]/12 pt-4 dark:border-[#DCD3C4]/14">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                  Your Personal Notes
                </h4>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                  {progress.notes.trim()}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
