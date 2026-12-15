import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { motion } from 'motion/react';
import { CHAPTERS, SUBJECTS } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import { SubjectId } from '../types/study';
import { soundEngine } from '../utils/soundEngine';

interface LiquidGlassPickerProps {
  subjectId: SubjectId;
  onChangeSubject: (next: SubjectId) => void;
  chapterId: string;
  onChangeChapter: (next: string) => void;
  allowAllChapters?: boolean;
  allChaptersLabel?: string;
}

const SHORT_SUBJECT_NAMES: Record<SubjectId, string> = {
  maths: 'Maths',
  science: 'Science',
  sst: 'SST',
  english: 'English',
  kannada: 'Kannada',
  computer: 'Comp.',
};

export const LiquidGlassPicker: React.FC<LiquidGlassPickerProps> = ({
  subjectId,
  onChangeSubject,
  chapterId,
  onChangeChapter,
  allowAllChapters = false,
  allChaptersLabel = 'All Chapters',
}) => {
  const { metrics } = useStudyStore();
  const [filterText, setFilterText] = useState('');

  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );

  const visibleChapters = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return subjectChapters;
    return subjectChapters.filter((c) => c.name.toLowerCase().includes(q));
  }, [subjectChapters, filterText]);

  return (
    <div className="space-y-3">
      {/* Subject Tiles */}
      <div
        role="radiogroup"
        aria-label="Choose subject"
        className="grid grid-cols-3 gap-2 sm:grid-cols-6"
      >
        {SUBJECTS.map((subj) => {
          const isActive = subj.id === subjectId;
          const pct = metrics.subjectMastery[subj.id]?.pct ?? 0;
          return (
            <motion.button
              key={subj.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                soundEngine.play('tap');
                setFilterText('');
                onChangeSubject(subj.id);
              }}
              className={`flex min-h-[54px] flex-col justify-between rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                isActive
                  ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] shadow-[0_10px_22px_-10px_rgba(24,22,19,0.5)] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'border-[#1E1C19]/12 bg-[#FAF8F4]/72 text-[#181715] hover:border-[#181715]/30 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/72 dark:text-[#F3EFE7] dark:hover:border-[#DCD3C4]/30'
              }`}
            >
              <span
                className={`font-mono text-[10px] font-semibold tabular-nums ${
                  isActive
                    ? 'text-[#DCD3C4] dark:text-[#3A352E]'
                    : 'text-[#6B6254] dark:text-[#9D9384]'
                }`}
              >
                {pct}%
              </span>
              <p className="truncate text-xs font-semibold">
                {SHORT_SUBJECT_NAMES[subj.id]}
              </p>
            </motion.button>
          );
        })}
      </div>

      {/* Minimal Chapter Chips */}
      <div className="space-y-2">
        {subjectChapters.length > 10 && (
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7B7265]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${SHORT_SUBJECT_NAMES[subjectId]} chapters...`}
              aria-label={`Filter ${SHORT_SUBJECT_NAMES[subjectId]} chapters`}
              className="min-h-[38px] w-full rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/60 pl-8 pr-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/60 dark:text-[#F3EFE7]"
            />
          </div>
        )}

        <div
          role="radiogroup"
          aria-label="Choose chapter"
          className="flex flex-wrap gap-1.5"
        >
          {allowAllChapters && !filterText.trim() && (
            <button
              type="button"
              role="radio"
              aria-checked={chapterId === 'all'}
              onClick={() => {
                soundEngine.play('tap');
                onChangeChapter('all');
              }}
              className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                chapterId === 'all'
                  ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'border-[#1E1C19]/12 bg-[#FAF8F4]/70 text-[#4B453B] hover:border-[#181715]/30 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/70 dark:text-[#CEC5B6]'
              }`}
            >
              {allChaptersLabel}
            </button>
          )}

          {visibleChapters.map((ch) => {
            const isSelected = ch.id === chapterId;
            return (
              <button
                key={ch.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  soundEngine.play('tap');
                  onChangeChapter(ch.id);
                }}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'border-[#1E1C19]/12 bg-[#FAF8F4]/70 text-[#4B453B] hover:border-[#181715]/30 dark:border-[#DCD3C4]/14 dark:bg-[#141311]/70 dark:text-[#CEC5B6]'
                }`}
              >
                {ch.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
