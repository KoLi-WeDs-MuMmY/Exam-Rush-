import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Compass,
  FileText,
  Search,
  Sigma,
  X,
} from 'lucide-react';
import { CHAPTERS, SUBJECT_MAP } from '../data/curriculum';
import { ENGLISH_LITERATURE_ENTRIES } from '../data/englishCurriculumData';
import {
  CHEAT_SHEET_ENTRIES,
  FORMULA_FLASHCARDS,
  SST_MAP_LOCATIONS,
} from '../data/visualRevisionData';
import { soundEngine } from '../utils/soundEngine';
import { loadSavedTestReviews } from '../utils/testReviewStorage';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenChapterGuide: (chapterId: string) => void;
  onJumpToEnglish: () => void;
  onJumpToMastery: () => void;
  onJumpToMocks: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onOpenChapterGuide,
  onJumpToEnglish,
  onJumpToMastery,
  onJumpToMocks,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        chapters: CHAPTERS.filter((c) => c.isHighWeightage).slice(0, 4),
        cheatSheets: CHEAT_SHEET_ENTRIES.slice(0, 3),
        formulas: FORMULA_FLASHCARDS.slice(0, 3),
        literature: ENGLISH_LITERATURE_ENTRIES.slice(0, 3),
        maps: SST_MAP_LOCATIONS.slice(0, 3),
        tests: loadSavedTestReviews().slice(0, 2),
      };
    }

    return {
      chapters: CHAPTERS.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.unitOrBook.toLowerCase().includes(q) ||
          SUBJECT_MAP[c.subjectId].name.toLowerCase().includes(q)
      ).slice(0, 6),
      cheatSheets: CHEAT_SHEET_ENTRIES.filter(
        (cs) =>
          cs.title.toLowerCase().includes(q) ||
          cs.category.toLowerCase().includes(q) ||
          cs.quickFormulaOrRule.toLowerCase().includes(q) ||
          cs.boardTrap.toLowerCase().includes(q) ||
          SUBJECT_MAP[cs.subjectId].name.toLowerCase().includes(q)
      ).slice(0, 4),
      formulas: FORMULA_FLASHCARDS.filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          f.chapterName.toLowerCase().includes(q)
      ).slice(0, 4),
      literature: ENGLISH_LITERATURE_ENTRIES.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.authorOrPoet.toLowerCase().includes(q) ||
          l.centralTheme.toLowerCase().includes(q)
      ).slice(0, 4),
      maps: SST_MAP_LOCATIONS.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.stateLabel.toLowerCase().includes(q)
      ).slice(0, 4),
      tests: loadSavedTestReviews()
        .filter((t) => t.title.toLowerCase().includes(q))
        .slice(0, 3),
    };
  }, [query, isOpen]);

  if (!isOpen) return null;

  const totalHits =
    results.chapters.length +
    results.cheatSheets.length +
    results.formulas.length +
    results.literature.length +
    results.maps.length +
    results.tests.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-3 pt-14 backdrop-blur-sm sm:p-6 sm:pt-20"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-surface w-full max-w-xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 border-b border-[#1E1C19]/12 px-4 py-3 dark:border-[#DCD3C4]/14">
          <Search
            className="h-4 w-4 shrink-0 text-[#6B6254] dark:text-[#BFB4A0]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapters, formulas, poems, SST map pins, tests..."
            className="min-h-[38px] w-full bg-transparent text-sm text-[#181715] placeholder:text-[#7B7265] focus:outline-none dark:text-[#F5F1EA] dark:placeholder:text-[#847B6E]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3.5 space-y-4">
          {totalHits === 0 ? (
            <p className="py-8 text-center text-xs text-[#6B6254] dark:text-[#9D9384]">
              No matching chapters, formulas, poems, or tests found.
            </p>
          ) : (
            <>
              {results.chapters.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    Chapters (Open Guide)
                  </p>
                  {results.chapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onOpenChapterGuide(ch.id);
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BookOpen className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                            {ch.name}
                          </p>
                          <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                            {SUBJECT_MAP[ch.subjectId].name} · {ch.weightageLabel}
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.literature.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    English Literature
                  </p>
                  {results.literature.map((lit) => (
                    <button
                      key={lit.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onJumpToEnglish();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <BookOpen className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {lit.title}
                        </p>
                        <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                          {lit.chapterNumber} · {lit.authorOrPoet}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.cheatSheets.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    Cheat-Sheet Vault (Mastery Lab)
                  </p>
                  {results.cheatSheets.map((cs) => (
                    <button
                      key={cs.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onJumpToMastery();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {cs.title}
                        </p>
                        <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                          {SUBJECT_MAP[cs.subjectId].name} · {cs.category}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.formulas.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    Formula Flashcards (Visual Lab)
                  </p>
                  {results.formulas.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onJumpToMastery();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <Sigma className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {f.title}
                        </p>
                        <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                          {f.chapterName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.maps.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    SST Map Locations (Visual Lab)
                  </p>
                  {results.maps.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onJumpToMastery();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <Compass className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {m.name}
                        </p>
                        <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                          {m.stateLabel}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.tests.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
                    Recent Tests &amp; Reviews
                  </p>
                  {results.tests.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        onClose();
                        onJumpToMocks();
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#1E1C19]/5 dark:hover:bg-[#DCD3C4]/10 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ClipboardCheck className="h-4 w-4 shrink-0 text-[#6B6254]" aria-hidden="true" />
                        <p className="truncate text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {t.title}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-[#6B6254] tabular-nums shrink-0">
                        {t.score}/{t.maxMarks}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
