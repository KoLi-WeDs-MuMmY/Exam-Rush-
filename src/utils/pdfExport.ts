import { CHAPTER_MAP, STAGE_LABELS, STAGE_ORDER, SUBJECT_MAP } from '../data/curriculum';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import { getBankPyqs } from '../data/questionBank';
import { ChapterProgress } from '../types/study';
import { loadAiChapterNotes } from './aiChapterNotes';

type PrintListener = (chapterId: string) => void;
const listeners = new Set<PrintListener>();
const pdfPreviewListeners = new Set<PrintListener>();

export function subscribePrintChapterNotes(fn: PrintListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function requestPrintChapterNotes(chapterId: string): void {
  listeners.forEach((fn) => fn(chapterId));
}

export function subscribePdfNotesPreview(fn: PrintListener): () => void {
  pdfPreviewListeners.add(fn);
  return () => {
    pdfPreviewListeners.delete(fn);
  };
}

export function requestPdfNotesPreview(chapterId: string): void {
  pdfPreviewListeners.forEach((fn) => fn(chapterId));
}

export function downloadChapterNotesHtml(
  chapterId: string,
  progress?: ChapterProgress
): void {
  const chapter = CHAPTER_MAP[chapterId];
  if (!chapter || typeof window === 'undefined') return;
  const subj = SUBJECT_MAP[chapter.subjectId];
  const formulas = FORMULA_FLASHCARDS.filter((f) => f.chapterId === chapterId);
  const pyqs = getBankPyqs(chapter.subjectId, chapterId).slice(0, 3);
  const aiNotes = loadAiChapterNotes(chapterId);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${chapter.name} — CBSE Class 10 Revision Notes</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #181715; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.55; }
    h1 { font-size: 22px; margin: 6px 0; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #d5cfc4; padding-bottom: 4px; margin-top: 22px; }
    .meta { font-size: 12px; color: #5c5447; }
    .card { border: 1px solid #d5cfc4; border-radius: 10px; padding: 12px 14px; margin-top: 10px; background: #faf8f4; }
    ul { padding-left: 18px; }
    li { margin: 6px 0; font-size: 13px; }
    pre { white-space: pre-wrap; font-family: inherit; margin: 0; font-size: 13px; }
  </style>
</head>
<body>
  <div class="meta">${subj.name} (${subj.code}) · ${chapter.unitOrBook} · ${chapter.weightageLabel}</div>
  <h1>${chapter.name}</h1>

  <h2>4-Stage Workaround Study Plan</h2>
  <div class="card">
    <ul>
      ${STAGE_ORDER.map((st) => {
        const done = progress?.stages[st] ? ' [Done]' : '';
        const val =
          st === 'concept'
            ? chapter.workaround.conceptTip
            : st === 'pyq'
            ? chapter.workaround.pyqTarget
            : st === 'ncertScan'
            ? chapter.workaround.ncertFocus
            : chapter.workaround.recallDrill;
        return `<li><strong>${STAGE_LABELS[st]}${done}:</strong> ${val}</li>`;
      }).join('')}
    </ul>
  </div>

  ${
    formulas.length > 0
      ? `<h2>Key Formulas &amp; Board Traps</h2>
      ${formulas
        .map(
          (f) => `<div class="card">
        <strong>${f.title}</strong>
        <p>${f.formulaLatex.replace(/\$\$/g, '')}</p>
        <p class="meta">${f.variablesNote} · Trap: ${f.boardTrap}</p>
      </div>`
        )
        .join('')}`
      : ''
  }

  ${
    pyqs.length > 0
      ? `<h2>High-Yield Board PYQs</h2>
      ${pyqs
        .map(
          (q) => `<div class="card">
        <div class="meta">${q.yearTag} · ${q.marks} Marks</div>
        <p><strong>Q:</strong> ${q.questionText}</p>
        <p><strong>Key Points:</strong> ${q.keyPoints.join(' | ')}</p>
      </div>`
        )
        .join('')}`
      : ''
  }

  ${
    aiNotes?.notes
      ? `<h2>AI Chapter Revision Notes</h2>
      <div class="card"><pre>${aiNotes.notes
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')}</pre></div>`
      : ''
  }

  <h2>Personal Revision Notes</h2>
  <div class="card"><pre>${
    progress?.notes?.trim() || 'No custom notes added yet.'
  }</pre></div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${chapter.id}-notes.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
