import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  FlaskConical,
  HelpCircle,
  Printer,
  RotateCw,
  Search,
  Sigma,
} from 'lucide-react';
import { SUBJECT_MAP } from '../data/curriculum';
import {
  CHEAT_SHEET_ENTRIES,
  FORMULA_FLASHCARDS,
  SCIENCE_DIAGRAMS,
  SST_MAP_LOCATIONS,
} from '../data/visualRevisionData';
import { ScienceDiagramSpec, SstMapLocation, SubjectId } from '../types/study';
import { soundEngine } from '../utils/soundEngine';
import {
  getFlashAuraClass,
  readAuraPresetFromStorage,
} from '../utils/themePresets';
import { MarkdownText } from './MarkdownText';

type VisualTab = 'cheatsheets' | 'formulas' | 'diagrams' | 'maps';

const DiagramBackdropSvg: React.FC<{ kind: ScienceDiagramSpec['svgKind'] }> = ({
  kind,
}) => {
  if (kind === 'heart') {
    return (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        className="text-[#181715]/75 dark:text-[#DCD3C4]/80"
      >
        <path d="M50 86 C22 68, 16 44, 26 28 C33 17, 46 21, 50 31 C54 21, 67 17, 74 28 C84 44, 78 68, 50 86 Z" />
        <line x1="50" y1="30" x2="50" y2="83" strokeWidth="2.4" />
        <line x1="21" y1="50" x2="79" y2="50" strokeDasharray="2 2" />
        <path d="M46 26 L46 12 L58 12 L58 24" />
        <path d="M22 25 L34 32" />
        <path d="M78 25 L66 32" />
      </g>
    );
  }
  if (kind === 'nephron') {
    return (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        className="text-[#181715]/75 dark:text-[#DCD3C4]/80"
      >
        <circle cx="24" cy="27" r="7" strokeDasharray="2 1.5" />
        <path d="M14 25 C12 44, 34 48, 36 33" strokeWidth="2" />
        <path d="M35 37 L44 37 L44 74 L60 74 L60 40 L78 40" />
        <line x1="82" y1="18" x2="82" y2="84" strokeWidth="3" />
      </g>
    );
  }
  if (kind === 'reflex') {
    return (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        className="text-[#181715]/75 dark:text-[#DCD3C4]/80"
      >
        <rect x="8" y="65" width="14" height="14" rx="3" />
        <ellipse cx="54" cy="26" rx="15" ry="11" />
        <rect x="78" y="65" width="14" height="14" rx="3" />
        <path d="M15 65 Q24 32 42 26" />
        <path d="M66 28 Q78 40 85 65" />
      </g>
    );
  }
  if (kind === 'concave_mirror') {
    return (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        className="text-[#181715]/75 dark:text-[#DCD3C4]/80"
      >
        <line x1="10" y1="64" x2="88" y2="64" strokeDasharray="2 2" />
        <path d="M76 24 Q88 64 76 88" strokeWidth="2.4" />
        <line x1="20" y1="64" x2="20" y2="38" strokeWidth="2" />
        <line x1="20" y1="38" x2="80" y2="38" />
        <line x1="80" y1="38" x2="40" y2="82" />
        <line x1="20" y1="38" x2="77" y2="75" />
        <line x1="47" y1="64" x2="47" y2="75" strokeWidth="2" />
      </g>
    );
  }
  // Parallel circuit
  return (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="text-[#181715]/75 dark:text-[#DCD3C4]/80"
    >
      <rect x="18" y="28" width="64" height="56" rx="2" />
      <line x1="34" y1="28" x2="34" y2="42" />
      <line x1="34" y1="42" x2="66" y2="42" />
      <line x1="66" y1="42" x2="66" y2="28" />
      <rect x="42" y="23" width="16" height="10" rx="1.5" />
      <rect x="42" y="37" width="16" height="10" rx="1.5" />
      <circle cx="50" cy="12" r="5" />
      <path d="M34 28 L34 12 L45 12 M55 12 L66 12 L66 28" />
      <circle cx="18" cy="52" r="5" />
      <line x1="45" y1="84" x2="55" y2="84" strokeWidth="3" />
    </g>
  );
};

export const MasteryVisualLab: React.FC = () => {
  const [activeTab, setActiveTab] = useState<VisualTab>('cheatsheets');
  const auraClass = getFlashAuraClass(readAuraPresetFromStorage());

  // Cheat-Sheet Vault state
  const [cheatSubjectFilter, setCheatSubjectFilter] = useState<'all' | SubjectId>('all');
  const [cheatQuery, setCheatQuery] = useState('');

  // Formula Flashcards state
  const [formulaFilter, setFormulaFilter] = useState<'all' | 'maths' | 'science'>(
    'all'
  );
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Science Diagram state
  const [diagramId, setDiagramId] = useState<string>(SCIENCE_DIAGRAMS[0].id);
  const [diagramMode, setDiagramMode] = useState<'study' | 'quiz'>('study');
  const [selectedHotspotId, setSelectedHotspotId] = useState<string>(
    SCIENCE_DIAGRAMS[0].hotspots[0].id
  );
  const [diagramQuizIdx, setDiagramQuizIdx] = useState(0);
  const [diagramScore, setDiagramScore] = useState({ right: 0, total: 0 });
  const [diagramFeedback, setDiagramFeedback] = useState<string | null>(null);

  // SST Map state
  const [mapCategory, setMapCategory] = useState<
    'all' | SstMapLocation['category']
  >('history');
  const [mapMode, setMapMode] = useState<'study' | 'quiz'>('study');
  const [selectedMapId, setSelectedMapId] = useState<string>(
    SST_MAP_LOCATIONS[0].id
  );
  const [mapQuizIdx, setMapQuizIdx] = useState(0);
  const [mapScore, setMapScore] = useState({ right: 0, total: 0 });
  const [mapFeedback, setMapFeedback] = useState<string | null>(null);

  const filteredCheatSheets = useMemo(() => {
    const q = cheatQuery.trim().toLowerCase();
    return CHEAT_SHEET_ENTRIES.filter((entry) => {
      if (cheatSubjectFilter !== 'all' && entry.subjectId !== cheatSubjectFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.quickFormulaOrRule.toLowerCase().includes(q) ||
        entry.boardTrap.toLowerCase().includes(q) ||
        entry.keyPoints.some((p) => p.toLowerCase().includes(q)) ||
        SUBJECT_MAP[entry.subjectId].name.toLowerCase().includes(q)
      );
    });
  }, [cheatSubjectFilter, cheatQuery]);

  const filteredFormulas = useMemo(
    () =>
      FORMULA_FLASHCARDS.filter(
        (f) => formulaFilter === 'all' || f.subjectId === formulaFilter
      ),
    [formulaFilter]
  );
  const safeCardIdx = Math.min(cardIdx, Math.max(0, filteredFormulas.length - 1));
  const currentCard = filteredFormulas[safeCardIdx] ?? FORMULA_FLASHCARDS[0];

  const activeDiagram =
    SCIENCE_DIAGRAMS.find((d) => d.id === diagramId) ?? SCIENCE_DIAGRAMS[0];
  const activeHotspot =
    activeDiagram.hotspots.find((h) => h.id === selectedHotspotId) ??
    activeDiagram.hotspots[0];
  const targetQuizHotspot =
    activeDiagram.hotspots[diagramQuizIdx % activeDiagram.hotspots.length];

  const filteredMaps = useMemo(
    () =>
      SST_MAP_LOCATIONS.filter(
        (m) => mapCategory === 'all' || m.category === mapCategory
      ),
    [mapCategory]
  );
  const activeMapLoc =
    filteredMaps.find((m) => m.id === selectedMapId) ??
    filteredMaps[0] ??
    SST_MAP_LOCATIONS[0];
  const targetQuizMap =
    filteredMaps[mapQuizIdx % Math.max(1, filteredMaps.length)] ??
    SST_MAP_LOCATIONS[0];

  return (
    <div className="space-y-4">
      {/* 4 Visual Lab Tabs */}
      <div className="glass-surface flex flex-wrap items-center gap-2 p-2">
        {(
          [
            {
              id: 'cheatsheets',
              label: `Cheat-Sheet Vault (${CHEAT_SHEET_ENTRIES.length})`,
              icon: BookMarked,
            },
            {
              id: 'formulas',
              label: `Formula Flashcards (${FORMULA_FLASHCARDS.length})`,
              icon: Sigma,
            },
            {
              id: 'diagrams',
              label: `Science Diagrams (${SCIENCE_DIAGRAMS.length})`,
              icon: FlaskConical,
            },
            {
              id: 'maps',
              label: `SST 5-Mark Map Lab (${SST_MAP_LOCATIONS.length})`,
              icon: Compass,
            },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setActiveTab(t.id);
              }}
              className={`min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === t.id ? 'stone-btn-primary' : 'stone-btn-ghost'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: FORMULA & GRAMMAR CHEAT-SHEET VAULT */}
      {activeTab === 'cheatsheets' && (
        <section className="glass-surface p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All 5 Subjects' },
                  { id: 'maths', label: 'Maths' },
                  { id: 'science', label: 'Science' },
                  { id: 'sst', label: 'SST' },
                  { id: 'english', label: 'English' },
                  { id: 'kannada', label: 'Kannada' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setCheatSubjectFilter(f.id);
                  }}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                    cheatSubjectFilter === f.id
                      ? 'stone-btn-primary'
                      : 'stone-btn-ghost'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                window.print();
              }}
              className="stone-btn-ghost min-h-[38px] px-3 text-xs cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Vault</span>
            </button>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6254] dark:text-[#9D9384]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={cheatQuery}
              onChange={(e) => setCheatQuery(e.target.value)}
              placeholder="Search formula, tense rule, sandhi, NCERT reaction, or board trap..."
              className="min-h-[42px] w-full rounded-xl border border-[#1E1C19]/15 bg-white/75 pl-9 pr-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#1E1C19]/40 focus:outline-none dark:border-[#DCD3C4]/20 dark:bg-[#171614] dark:text-[#F5F1EA] dark:placeholder:text-[#8E8475]"
            />
          </div>

          {filteredCheatSheets.length === 0 ? (
            <div className="glass-surface-subtle p-6 text-center text-xs text-[#6B6254] dark:text-[#9D9384]">
              No cheat sheets matched &ldquo;{cheatQuery}&rdquo;. Try another keyword or switch to All 5 Subjects.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {filteredCheatSheets.map((sheet) => (
                <article
                  key={sheet.id}
                  className="glass-surface-subtle p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                        {SUBJECT_MAP[sheet.subjectId].name} · {sheet.category}
                      </p>
                      <h3 className="font-display mt-0.5 text-sm font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-base">
                        {sheet.title}
                      </h3>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#1E1C19]/12 bg-white/80 px-3.5 py-2.5 dark:border-[#DCD3C4]/15 dark:bg-[#141311]">
                    <p className="font-mono text-xs font-semibold leading-relaxed text-[#181715] dark:text-[#F5F1EA]">
                      {sheet.quickFormulaOrRule}
                    </p>
                  </div>

                  <ul className="space-y-1.5 text-xs leading-relaxed text-[#3A352D] dark:text-[#D5CEC2]">
                    {sheet.keyPoints.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#181715] dark:bg-[#DCD3C4]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-start gap-2 rounded-xl border border-amber-700/20 bg-amber-500/8 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/20 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Board Trap:</strong> {sheet.boardTrap}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 1: FORMULA FLASHCARDS */}
      {activeTab === 'formulas' && (
        <section className="glass-surface p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Formulas' },
                  { id: 'maths', label: 'Maths (241)' },
                  { id: 'science', label: 'Science (086)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setFormulaFilter(f.id);
                    setCardIdx(0);
                    setFlipped(false);
                  }}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                    formulaFilter === f.id
                      ? 'stone-btn-primary'
                      : 'stone-btn-ghost'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <span className="font-mono text-xs text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
              Card {safeCardIdx + 1} / {filteredFormulas.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setFlipped((v) => !v);
            }}
            className={`${auraClass} flashcard-glass glass-surface-subtle flex min-h-[240px] w-full flex-col items-center justify-center p-6 text-center transition-all hover:border-[#181715]/30 dark:hover:border-[#DCD3C4]/35 cursor-pointer`}
          >
            <span aria-hidden="true" className="flashcard-aura-wash" />
            <span aria-hidden="true" className="flashcard-aura-sheen" />
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#6B6254] dark:text-[#9D9384]">
              {currentCard.chapterName} · Tap Card to Flip
            </p>
            <h2 className="mt-1 font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-lg">
              {currentCard.title}
            </h2>

            {!flipped ? (
              <div className="mt-4 w-full text-sm text-[#181715] dark:text-[#F5F1EA] sm:text-base">
                <MarkdownText text={currentCard.formulaLatex} />
              </div>
            ) : (
              <div className="mt-4 max-w-lg space-y-2 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                <p className="font-medium text-[#181715] dark:text-[#F5F1EA]">
                  {currentCard.variablesNote}
                </p>
                <p className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/70 px-3 py-2 dark:border-[#DCD3C4]/15 dark:bg-[#0B0B0C]/65">
                  <strong>Board Trap:</strong> {currentCard.boardTrap}
                </p>
              </div>
            )}
          </button>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setCardIdx(
                  (i) => (i - 1 + filteredFormulas.length) % filteredFormulas.length
                );
                setFlipped(false);
              }}
              className="stone-btn-ghost min-h-[44px] px-4 text-xs cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setFlipped((v) => !v);
              }}
              className="stone-btn-ghost min-h-[44px] px-4 text-xs cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{flipped ? 'Show Formula' : 'Show Trap & Units'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setCardIdx((i) => (i + 1) % filteredFormulas.length);
                setFlipped(false);
              }}
              className="stone-btn-primary min-h-[44px] px-4 text-xs cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* TAB 2: INTERACTIVE SCIENCE DIAGRAMS */}
      {activeTab === 'diagrams' && (
        <section className="glass-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {SCIENCE_DIAGRAMS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setDiagramId(d.id);
                    setSelectedHotspotId(d.hotspots[0].id);
                    setDiagramQuizIdx(0);
                    setDiagramFeedback(null);
                  }}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                    diagramId === d.id ? 'stone-btn-primary' : 'stone-btn-ghost'
                  }`}
                >
                  {d.title.split(' ')[0]} {d.title.split(' ')[1]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setDiagramMode('study');
                  setDiagramFeedback(null);
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  diagramMode === 'study'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                <Eye className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                Study
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setDiagramMode('quiz');
                  setDiagramFeedback(null);
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  diagramMode === 'quiz'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                <HelpCircle
                  className="mr-1 inline h-3.5 w-3.5"
                  aria-hidden="true"
                />
                Quiz
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="glass-surface-subtle relative aspect-[4/3] overflow-hidden p-3 lg:col-span-7">
              <svg
                viewBox="0 0 100 100"
                className="h-full w-full"
                role="img"
                aria-label={activeDiagram.title}
              >
                <DiagramBackdropSvg kind={activeDiagram.svgKind} />
                {activeDiagram.hotspots.map((hs, idx) => {
                  const isActive =
                    diagramMode === 'study' && activeHotspot.id === hs.id;
                  return (
                    <g
                      key={hs.id}
                      className="cursor-pointer"
                      onClick={() => {
                        if (diagramMode === 'study') {
                          soundEngine.play('tap');
                          setSelectedHotspotId(hs.id);
                          return;
                        }
                        const right = hs.id === targetQuizHotspot.id;
                        soundEngine.play(right ? 'progress' : 'error');
                        setDiagramScore((prev) => ({
                          right: prev.right + (right ? 1 : 0),
                          total: prev.total + 1,
                        }));
                        setDiagramFeedback(
                          right
                            ? `Correct! ${hs.label}: ${hs.role}`
                            : `That pin is ${hs.label}. Try tapping ${targetQuizHotspot.label}.`
                        );
                        if (right) {
                          setDiagramQuizIdx((i) => i + 1);
                        }
                      }}
                    >
                      <circle
                        cx={hs.x}
                        cy={hs.y}
                        r={isActive ? 5.2 : 4.2}
                        className={
                          isActive
                            ? 'fill-[#181715] dark:fill-[#DCD3C4]'
                            : 'fill-[#FAF8F4] stroke-[#181715] dark:fill-[#181715] dark:stroke-[#DCD3C4]'
                        }
                        strokeWidth="1.2"
                      />
                      <text
                        x={hs.x}
                        y={hs.y + 1.4}
                        textAnchor="middle"
                        className={`font-mono text-[3.8px] font-bold ${
                          isActive
                            ? 'fill-[#F6F3EC] dark:fill-[#0B0B0C]'
                            : 'fill-[#181715] dark:fill-[#F5F1EA]'
                        }`}
                      >
                        {idx + 1}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div>
                <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                  {activeDiagram.boardFrequency}
                </p>
                <h3 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                  {activeDiagram.title}
                </h3>
                <p className="text-xs text-[#5C5447] dark:text-[#BFB4A0]">
                  {activeDiagram.subtitle}
                </p>
              </div>

              {diagramMode === 'study' ? (
                <>
                  <div className="glass-surface-subtle p-3.5 space-y-1">
                    <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                      {activeHotspot.label}
                    </p>
                    <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                      {activeHotspot.role}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {activeDiagram.hotspots.map((hs, idx) => (
                      <button
                        key={hs.id}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tap');
                          setSelectedHotspotId(hs.id);
                        }}
                        className={`flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 text-left text-xs cursor-pointer ${
                          activeHotspot.id === hs.id
                            ? 'stone-btn-primary justify-start'
                            : 'stone-btn-ghost justify-start'
                        }`}
                      >
                        <span className="font-mono font-bold">{idx + 1}.</span>
                        <span>{hs.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="glass-surface-subtle p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                      Tap the numbered pin for:
                    </span>
                    <span className="font-mono text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                      Score: {diagramScore.right}/{diagramScore.total}
                    </span>
                  </div>
                  <p className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                    {targetQuizHotspot.label}
                  </p>
                  {diagramFeedback && (
                    <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                      {diagramFeedback}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: SST 5-MARK MAP WORK */}
      {activeTab === 'maps' && (
        <section className="glass-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'history', label: 'History (1917–30)' },
                  { id: 'dams', label: 'Dams' },
                  { id: 'minerals_power', label: 'Minerals & Power' },
                  { id: 'ports_airports', label: 'Ports & Airports' },
                  { id: 'tech_parks', label: 'IT Parks' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setMapCategory(cat.id);
                    setMapQuizIdx(0);
                    setMapFeedback(null);
                  }}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-medium cursor-pointer ${
                    mapCategory === cat.id
                      ? 'stone-btn-primary'
                      : 'stone-btn-ghost'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/70 p-1 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/75">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setMapMode('study');
                  setMapFeedback(null);
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  mapMode === 'study'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                Study Pins
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setMapMode('quiz');
                  setMapFeedback(null);
                }}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                  mapMode === 'quiz'
                    ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                    : 'text-[#5C5447] dark:text-[#9D9384]'
                }`}
              >
                Pin Quiz
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Clean Stylized India Outline SVG */}
            <div className="glass-surface-subtle relative aspect-square overflow-hidden p-3 lg:col-span-6">
              <svg
                viewBox="0 0 100 100"
                className="h-full w-full"
                role="img"
                aria-label="CBSE Class 10 India Map Practice"
              >
                <path
                  d="M34 6 L43 10 L46 21 L54 27 L67 34 L75 30 L88 30 L92 37 L84 44 L78 40 L72 47 L68 56 L58 64 L49 77 L42 93 L37 92 L31 76 L26 60 L15 50 L21 44 L17 40 L26 27 L31 15 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  className="text-[#181715]/45 dark:text-[#DCD3C4]/45"
                />
                {filteredMaps.map((loc, idx) => {
                  const isActive =
                    mapMode === 'study' && activeMapLoc.id === loc.id;
                  return (
                    <g
                      key={loc.id}
                      className="cursor-pointer"
                      onClick={() => {
                        if (mapMode === 'study') {
                          soundEngine.play('tap');
                          setSelectedMapId(loc.id);
                          return;
                        }
                        const right = loc.id === targetQuizMap.id;
                        soundEngine.play(right ? 'progress' : 'error');
                        setMapScore((prev) => ({
                          right: prev.right + (right ? 1 : 0),
                          total: prev.total + 1,
                        }));
                        setMapFeedback(
                          right
                            ? `Spot on! ${loc.name} (${loc.stateLabel}) — ${loc.boardTip}`
                            : `You tapped ${loc.name}. Look in ${targetQuizMap.stateLabel} for ${targetQuizMap.name}.`
                        );
                        if (right) {
                          setMapQuizIdx((i) => i + 1);
                        }
                      }}
                    >
                      <circle
                        cx={loc.x}
                        cy={loc.y}
                        r={isActive ? 3.8 : 2.8}
                        className={
                          isActive
                            ? 'fill-[#181715] dark:fill-[#DCD3C4]'
                            : 'fill-[#FAF8F4] stroke-[#181715] dark:fill-[#181715] dark:stroke-[#DCD3C4]'
                        }
                        strokeWidth="1"
                      />
                      <text
                        x={loc.x}
                        y={loc.y - 4.2}
                        textAnchor="middle"
                        className="font-mono text-[2.8px] font-semibold fill-[#181715] dark:fill-[#F5F1EA]"
                      >
                        {mapMode === 'study' ? idx + 1 : ''}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="space-y-3 lg:col-span-6">
              {mapMode === 'study' ? (
                <>
                  <div className="glass-surface-subtle p-4 space-y-1.5">
                    <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                      {activeMapLoc.stateLabel}
                    </p>
                    <h3 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                      {activeMapLoc.name}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                      {activeMapLoc.boardTip}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 max-h-64 overflow-y-auto pr-1">
                    {filteredMaps.map((loc, idx) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tap');
                          setSelectedMapId(loc.id);
                        }}
                        className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-left text-xs cursor-pointer ${
                          activeMapLoc.id === loc.id
                            ? 'stone-btn-primary justify-start'
                            : 'stone-btn-ghost justify-start'
                        }`}
                      >
                        <span className="font-mono font-bold">{idx + 1}.</span>
                        <span className="truncate">{loc.name}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="glass-surface-subtle p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                      Locate on India Map:
                    </span>
                    <span className="font-mono text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                      Score: {mapScore.right}/{mapScore.total}
                    </span>
                  </div>
                  <p className="font-display text-lg font-bold text-[#181715] dark:text-[#F5F1EA]">
                    {targetQuizMap.name}
                  </p>
                  <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                    Hint: {targetQuizMap.boardTip}
                  </p>
                  {mapFeedback && (
                    <div className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/70 p-3 text-xs text-[#181715] dark:border-[#DCD3C4]/15 dark:bg-[#0B0B0C]/65 dark:text-[#F5F1EA]">
                      <CheckCircle2
                        className="mr-1.5 inline h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      {mapFeedback}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
