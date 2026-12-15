import { jsPDF } from 'jspdf';
import {
  CHAPTER_MAP,
  STAGE_LABELS,
  STAGE_ORDER,
  SUBJECT_MAP,
} from '../data/curriculum';
import { getBankPyqs } from '../data/questionBank';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import { ChapterProgress } from '../types/study';
import {
  AiChapterNotesEntry,
  loadAiChapterNotes,
  loadVideoWeaknesses,
} from './aiChapterNotes';

/**
 * Normalize Unicode math / punctuation into WinAnsi-safe text for jsPDF's built-in Helvetica font
 * so symbols never turn into garbled characters in exported PDFs.
 */
export function sanitizeForPdfFont(input: string): string {
  return input
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\times/g, 'x')
    .replace(/\\cdot/g, '*')
    .replace(/\\pi/g, 'pi')
    .replace(/\\theta/g, 'theta')
    .replace(/\\alpha/g, 'alpha')
    .replace(/\\beta/g, 'beta')
    .replace(/\\Delta/g, 'Delta')
    .replace(/\\circ/g, ' deg')
    .replace(/→|⇒|⟶/g, '->')
    .replace(/←|⇐/g, '<-')
    .replace(/↔/g, '<->')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~=')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi')
    .replace(/θ/g, 'theta')
    .replace(/Δ/g, 'Delta')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/¹/g, '^1')
    .replace(/⁰/g, '^0')
    .replace(/°/g, ' deg')
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    .replace(/±/g, '+/-')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ');
}

export function buildChapterPdfDocument(params: {
  chapterId: string;
  progress?: ChapterProgress;
  aiNotes?: AiChapterNotesEntry | null;
}): jsPDF | null {
  const chapter = CHAPTER_MAP[params.chapterId];
  if (!chapter) return null;

  const subj = SUBJECT_MAP[chapter.subjectId];
  const aiNotes = params.aiNotes ?? loadAiChapterNotes(chapter.id);
  const formulas = FORMULA_FLASHCARDS.filter((f) => f.chapterId === chapter.id);
  const pyqs = getBankPyqs(chapter.subjectId, chapter.id).slice(0, 4);
  const weaknesses = loadVideoWeaknesses(chapter.id);

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 18;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(12);
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(24, 23, 21);
    doc.text(sanitizeForPdfFont(title.toUpperCase()), marginX, y);
    y += 1.8;
    doc.setDrawColor(195, 186, 172);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageW - marginX, y);
    y += 5;
  };

  const addWrappedParagraph = (
    text: string,
    opts?: { fontSize?: number; bold?: boolean; indent?: number; color?: [number, number, number]; lineH?: number }
  ) => {
    const fontSize = opts?.fontSize ?? 9.8;
    const indent = opts?.indent ?? 0;
    const lineH = opts?.lineH ?? 4.6;
    const clean = sanitizeForPdfFont(text).trim();
    if (!clean) return;

    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const col = opts?.color ?? [42, 39, 34];
    doc.setTextColor(col[0], col[1], col[2]);

    const lines = doc.splitTextToSize(clean, contentW - indent) as string[];
    for (const ln of lines) {
      ensureSpace(lineH + 1);
      doc.text(ln, marginX + indent, y);
      y += lineH;
    }
    y += 1.2;
  };

  // Top Header Band
  doc.setFillColor(24, 23, 21);
  doc.roundedRect(marginX, 12, contentW, 25, 2.5, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(200, 190, 174);
  doc.text(
    sanitizeForPdfFont(
      `CBSE CLASS 10 BOARD NOTES  |  ${subj.name.toUpperCase()} (${subj.code})  |  ${chapter.weightageLabel}`
    ),
    marginX + 5,
    18.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(246, 243, 236);
  const titleLines = doc.splitTextToSize(sanitizeForPdfFont(chapter.name), contentW - 10) as string[];
  doc.text(titleLines[0] || chapter.name, marginX + 5, 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(196, 187, 172);
  const metaLine = `${chapter.unitOrBook}  |  Teacher: ${chapter.recommendedTeacher}${
    aiNotes?.videoTitle ? `  |  Lecture: ${aiNotes.videoTitle.slice(0, 44)}` : ''
  }`;
  doc.text(sanitizeForPdfFont(metaLine), marginX + 5, 32.5);

  y = 44;

  // Video Context Card if attached / inspected
  if (
    aiNotes?.videoTitle ||
    (aiNotes?.videoTopics && aiNotes.videoTopics.length > 0) ||
    (aiNotes?.timestampMarkers && aiNotes.timestampMarkers.length > 0)
  ) {
    addSectionHeading('Attached Lecture & Timestamp Index');
    if (aiNotes.videoTitle) {
      addWrappedParagraph(
        `Video Lecture: ${aiNotes.videoTitle}${
          aiNotes.videoAuthor ? ` (${aiNotes.videoAuthor})` : ''
        }`,
        { bold: true, fontSize: 10 }
      );
    }
    if (aiNotes.timestampMarkers && aiNotes.timestampMarkers.length > 0) {
      for (const tm of aiNotes.timestampMarkers.slice(0, 12)) {
        addWrappedParagraph(
          `[${tm.timeLabel}] ${tm.topic}${tm.takeaway ? ` - ${tm.takeaway}` : ''}`,
          {
            fontSize: 9.1,
            indent: 3,
            color: [60, 54, 46],
            lineH: 4.3,
          }
        );
      }
    } else if (aiNotes.videoTopics && aiNotes.videoTopics.length > 0) {
      addWrappedParagraph(`Covered Lecture Topics: ${aiNotes.videoTopics.join('  |  ')}`, {
        fontSize: 9.2,
        color: [85, 77, 65],
      });
    }
  }

  // AI Revision Notes Section (Markdown-aware line rendering)
  if (aiNotes?.notes) {
    addSectionHeading('AI Video-Derived & NCERT Revision Notes');
    const rawLines = aiNotes.notes.split('\n');
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        y += 1.5;
        continue;
      }
      if (/^#{1,4}\s+/.test(trimmed)) {
        const headingText = trimmed.replace(/^#{1,4}\s+/, '');
        ensureSpace(9);
        y += 2;
        addWrappedParagraph(headingText, {
          fontSize: 10.6,
          bold: true,
          color: [24, 23, 21],
          lineH: 5,
        });
      } else if (/^[-*+]\s+/.test(trimmed)) {
        const bulletBody = trimmed.replace(/^[-*+]\s+/, '');
        addWrappedParagraph(`- ${bulletBody}`, {
          fontSize: 9.6,
          indent: 3.5,
          lineH: 4.5,
        });
      } else if (/^\d+\.\s+/.test(trimmed)) {
        addWrappedParagraph(trimmed, {
          fontSize: 9.6,
          indent: 3,
          lineH: 4.5,
        });
      } else {
        addWrappedParagraph(trimmed, { fontSize: 9.6, lineH: 4.5 });
      }
    }
  }

  if (aiNotes?.aiAdditions?.trim()) {
    addSectionHeading('AI Board Exam Additions & Examiner Tips');
    for (const ln of aiNotes.aiAdditions.split('\n')) {
      const clean = ln.trim();
      if (!clean) continue;
      addWrappedParagraph(clean.replace(/^#{1,4}\s+/, ''), {
        fontSize: 9.5,
        indent: 2,
        lineH: 4.5,
      });
    }
  }

  // 4-Stage Workaround Checklist
  addSectionHeading('4-Stage Board Mastery Checklist');
  for (const st of STAGE_ORDER) {
    const done = params.progress?.stages[st] ? '[DONE] ' : '[ ] ';
    const val =
      st === 'concept'
        ? chapter.workaround.conceptTip
        : st === 'pyq'
        ? chapter.workaround.pyqTarget
        : st === 'ncertScan'
        ? chapter.workaround.ncertFocus
        : chapter.workaround.recallDrill;
    addWrappedParagraph(`${done}${STAGE_LABELS[st]}: ${val}`, {
      fontSize: 9.4,
      indent: 2,
    });
  }

  // Key Formulas
  if (formulas.length > 0) {
    addSectionHeading('Key Formulas & Board Traps');
    for (const f of formulas) {
      ensureSpace(14);
      addWrappedParagraph(`${f.title}: ${f.formulaLatex}`, { bold: true, fontSize: 9.8 });
      addWrappedParagraph(`Variables: ${f.variablesNote} | Trap: ${f.boardTrap}`, {
        fontSize: 8.9,
        indent: 3,
        color: [85, 77, 65],
      });
    }
  }

  // Top PYQs
  if (pyqs.length > 0) {
    addSectionHeading('High-Yield Board PYQs');
    pyqs.forEach((q, idx) => {
      ensureSpace(16);
      addWrappedParagraph(`Q${idx + 1} [${q.yearTag}, ${q.marks} Marks]: ${q.questionText}`, {
        bold: true,
        fontSize: 9.5,
      });
      if (q.keyPoints.length > 0) {
        addWrappedParagraph(`Marking Points: ${q.keyPoints.join(' | ')}`, {
          fontSize: 8.9,
          indent: 3,
          color: [85, 77, 65],
        });
      }
    });
  }

  // Video Weaknesses if any
  if (weaknesses.length > 0) {
    addSectionHeading('Video Checkpoint Weaknesses to Revise');
    weaknesses.slice(0, 6).forEach((w, idx) => {
      addWrappedParagraph(`${idx + 1}. [${w.topicTitle}] ${w.questionText}`, {
        bold: true,
        fontSize: 9.2,
      });
      if (w.explanation) {
        addWrappedParagraph(`Rule: ${w.explanation}`, {
          fontSize: 8.8,
          indent: 3,
          color: [85, 77, 65],
        });
      }
    });
  }

  // Student Personal Notes
  if (params.progress?.notes?.trim()) {
    addSectionHeading('Personal Study Notes');
    addWrappedParagraph(params.progress.notes.trim(), { fontSize: 9.5 });
  }

  // Page Footer Numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(125, 117, 104);
    doc.text(
      sanitizeForPdfFont(`Class 10 Board 90+ Notes  -  ${chapter.name}`),
      marginX,
      pageH - 9
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX - 18, pageH - 9);
  }

  return doc;
}

export function downloadChapterNotesPdf(params: {
  chapterId: string;
  progress?: ChapterProgress;
  aiNotes?: AiChapterNotesEntry | null;
}): boolean {
  const doc = buildChapterPdfDocument(params);
  if (!doc) return false;
  const chapter = CHAPTER_MAP[params.chapterId];
  const slug = (chapter?.name || params.chapterId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  doc.save(`${slug}-cbse10-notes.pdf`);
  return true;
}
