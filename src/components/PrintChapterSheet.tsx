import React, { useEffect, useState } from 'react';
import {
  CHAPTER_MAP,
  STAGE_LABELS,
  STAGE_ORDER,
  SUBJECT_MAP,
} from '../data/curriculum';
import { getBankPyqs } from '../data/questionBank';
import { FORMULA_FLASHCARDS } from '../data/visualRevisionData';
import { useStudyStore } from '../store/useStudyStore';
import { loadAiChapterNotes } from '../utils/aiChapterNotes';
import { subscribePrintChapterNotes } from '../utils/pdfExport';
import { MarkdownText } from './MarkdownText';

export const PrintChapterSheet: React.FC = () => {
  const { state } = useStudyStore();
  const [chapterId, setChapterId] = useState<string | null>(null);

  useEffect(() => {
    return subscribePrintChapterNotes((nextId) => {
      setChapterId(nextId);
      window.setTimeout(() => {
        window.print();
      }, 90);
    });
  }, []);

  if (!chapterId) return null;
  const chapter = CHAPTER_MAP[chapterId];
  if (!chapter) return null;

  const subj = SUBJECT_MAP[chapter.subjectId];
  const progress = state.chapterProgress[chapter.id];
  const formulas = FORMULA_FLASHCARDS.filter((f) => f.chapterId === chapter.id);
  const pyqs = getBankPyqs(chapter.subjectId, chapter.id).slice(0, 3);
  const aiNotes = loadAiChapterNotes(chapter.id);

  return (
    <div className="hidden print:block p-6 text-[#111111] bg-white space-y-5">
      <div className="border-b border-[#ccc] pb-3">
        <p className="text-xs uppercase tracking-wider text-[#555]">
          {subj.name} ({subj.code}) · {chapter.unitOrBook} ·{' '}
          {chapter.weightageLabel}
        </p>
        <h1 className="text-2xl font-bold mt-1">{chapter.name}</h1>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider border-b border-[#ddd] pb-1">
          4-Stage Workaround Blueprint
        </h2>
        <ul className="space-y-2 text-xs">
          {STAGE_ORDER.map((st) => {
            const done = progress?.stages[st] ? ' (Completed)' : '';
            const text =
              st === 'concept'
                ? chapter.workaround.conceptTip
                : st === 'pyq'
                ? chapter.workaround.pyqTarget
                : st === 'ncertScan'
                ? chapter.workaround.ncertFocus
                : chapter.workaround.recallDrill;
            return (
              <li key={st}>
                <strong>
                  {STAGE_LABELS[st]}
                  {done}:
                </strong>{' '}
                {text}
              </li>
            );
          })}
        </ul>
      </section>

      {formulas.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider border-b border-[#ddd] pb-1">
            Formulas &amp; Board Traps
          </h2>
          {formulas.map((f) => (
            <div
              key={f.id}
              className="rounded border border-[#ccc] p-3 text-xs space-y-1"
            >
              <p className="font-bold">{f.title}</p>
              <MarkdownText text={f.formulaLatex} />
              <p className="text-[#444]">
                {f.variablesNote} · Trap: {f.boardTrap}
              </p>
            </div>
          ))}
        </section>
      )}

      {pyqs.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider border-b border-[#ddd] pb-1">
            High-Yield CBSE Board Questions
          </h2>
          {pyqs.map((q) => (
            <div
              key={q.id}
              className="rounded border border-[#ccc] p-3 text-xs space-y-1"
            >
              <p className="text-[11px] text-[#555]">
                {q.yearTag} · {q.marks} Marks
              </p>
              <MarkdownText text={q.questionText} />
              <p className="text-[#333]">
                <strong>Marking Keys:</strong> {q.keyPoints.join(' · ')}
              </p>
            </div>
          ))}
        </section>
      )}

      {aiNotes?.notes && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider border-b border-[#ddd] pb-1">
            AI Chapter Revision Notes
          </h2>
          <div className="rounded border border-[#ccc] p-3 text-xs">
            <MarkdownText text={aiNotes.notes} />
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider border-b border-[#ddd] pb-1">
          Personal Chapter Notes
        </h2>
        <p className="whitespace-pre-wrap text-xs">
          {progress?.notes?.trim() || 'No custom notes added yet.'}
        </p>
      </section>
    </div>
  );
};
