import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ExternalLink,
  FileEdit,
  FileSearch,
  GraduationCap,
  Link2,
  Loader2,
  NotebookPen,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { CHAPTER_MAP } from '../data/curriculum';
import {
  ENGLISH_DIAGNOSTIC_QUESTIONS,
  ENGLISH_GRAMMAR_LESSONS,
  ENGLISH_LITERATURE_ENTRIES,
  ENGLISH_PILLAR_META,
} from '../data/englishCurriculumData';
import { getBankMcqs, getBankPyqs } from '../data/questionBank';
import { PASSAGE_STEPS_GUIDE, WRITING_TEMPLATES } from '../data/seedData';
import {
  loadEnglishVideoMap,
  resolveEnglishLessonVideo,
  saveEnglishVideoLink,
} from '../data/teacherVideos';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiModelChoice,
  EnglishGrammarPillar,
  EnglishLiteratureBook,
  EnglishLiteratureEntry,
  EnglishMistakeEntry,
  ExamSessionQuestion,
  WritingTemplateKey,
} from '../types/study';
import { isSundayDate } from '../utils/scheduleGenerator';
import { soundEngine } from '../utils/soundEngine';
import { extractYouTubeVideoId } from '../utils/youtube';
import { InteractiveStudyVideoPlayer } from './InteractiveStudyVideoPlayer';

type PrimarySection = 'language' | 'curriculum';
type LanguageCardId =
  | 'diagnostic'
  | 'lessons'
  | 'custom_ai'
  | 'passage'
  | 'writing'
  | 'notebook';
type BookFilter = 'all' | EnglishLiteratureBook;

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export const EnglishRepairLabView: React.FC = () => {
  const {
    state,
    englishProfile,
    startExamSession,
    toggleEnglishLessonComplete,
    addEnglishCustomLesson,
    deleteEnglishCustomLesson,
    markCustomLessonCompleted,
    togglePassageStep,
    resetPassageSteps,
    updatePassageField,
    updateWritingDraft,
    resetWritingDraft,
    addMistakeEntry,
    deleteMistakeEntry,
  } = useStudyStore();

  const [primaryTab, setPrimaryTab] = useState<PrimarySection>('language');
  const [activeLangCard, setActiveLangCard] = useState<LanguageCardId | null>(null);

  // Grammar Lessons + AI Custom Lessons
  const [expandedLessonId, setExpandedLessonId] = useState<string>(
    ENGLISH_GRAMMAR_LESSONS[0]?.id ?? ''
  );
  const [customTopic, setCustomTopic] = useState('');
  const [customPillar, setCustomPillar] = useState<
    EnglishGrammarPillar | 'sentence_framing'
  >('tenses');
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');
  const [generatingLesson, setGeneratingLesson] = useState(false);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [drillSelections, setDrillSelections] = useState<
    Record<string, Record<string, number>>
  >({});

  // Curriculum Study State
  const [bookFilter, setBookFilter] = useState<BookFilter>('all');
  const [litQuery, setLitQuery] = useState('');
  const [expandedLitId, setExpandedLitId] = useState<string>('');

  // English Lesson YouTube Video State (persisted cleanly in localStorage)
  const [englishVideos, setEnglishVideos] = useState<Record<string, string>>(() =>
    loadEnglishVideoMap()
  );
  const [englishVideoMeta, setEnglishVideoMeta] = useState<
    Record<string, { title: string; channelName: string; durationLabel: string }>
  >({});
  const [findingVideoKey, setFindingVideoKey] = useState<string | null>(null);
  const [editingVideoKey, setEditingVideoKey] = useState<string | null>(null);
  const [videoUrlDraft, setVideoUrlDraft] = useState('');
  const [videoErrorByKey, setVideoErrorByKey] = useState<Record<string, string>>({});

  // Passage / Writing / Mistake Notebook State
  const [templateKey, setTemplateKey] = useState<WritingTemplateKey>('editor');
  const [categoryFilter, setCategoryFilter] = useState<
    'All' | EnglishMistakeEntry['category']
  >('All');
  const [newCategory, setNewCategory] =
    useState<EnglishMistakeEntry['category']>('Grammar');
  const [wrongSentence, setWrongSentence] = useState('');
  const [cleanSentence, setCleanSentence] = useState('');
  const [ruleNote, setRuleNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const isSunday = isSundayDate(state.activeDate);
  const completedSteps = state.englishLab.passageSteps.filter(Boolean).length;
  const activeDraft = state.englishLab.writingDrafts[templateKey] ?? '';
  const wordCount = countWords(activeDraft);
  const activeTemplate = WRITING_TEMPLATES[templateKey];

  const wordStatus =
    wordCount < 95
      ? {
          label: 'Below 100–120 target',
          tone: 'text-[#6B6254] dark:text-[#BFB4A0]',
        }
      : wordCount <= 130
      ? {
          label: 'On target (CBSE ideal)',
          tone: 'text-[#181715] dark:text-[#F3EFE7]',
        }
      : {
          label: 'Trim excess words (>130)',
          tone: 'text-[#4B453B] dark:text-[#DCD3C4]',
        };

  const weakestPillar = useMemo<EnglishGrammarPillar | null>(() => {
    if (!englishProfile.diagnosticTakenAt) return null;
    const pillars = Object.keys(ENGLISH_PILLAR_META) as EnglishGrammarPillar[];
    let lowest: EnglishGrammarPillar | null = null;
    let lowestPct = 101;
    for (const p of pillars) {
      const s = englishProfile.pillarScores[p];
      if (!s || s.total === 0) continue;
      const pct = Math.round((s.correct / s.total) * 100);
      if (pct < lowestPct) {
        lowestPct = pct;
        lowest = p;
      }
    }
    return lowest;
  }, [englishProfile]);

  const filteredLiterature = useMemo(() => {
    const q = litQuery.trim().toLowerCase();
    return ENGLISH_LITERATURE_ENTRIES.filter((entry) => {
      if (bookFilter !== 'all' && entry.book !== bookFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.authorOrPoet.toLowerCase().includes(q) ||
        entry.centralTheme.toLowerCase().includes(q)
      );
    });
  }, [bookFilter, litQuery]);

  const handleFindEnglishVideo = async (
    lessonKey: string,
    topicTitle: string,
    preferredTeacher = 'Dear Sir Magnet Brains'
  ) => {
    if (findingVideoKey) return;
    soundEngine.play('tap');
    setFindingVideoKey(lessonKey);
    setVideoErrorByKey((prev) => {
      const next = { ...prev };
      delete next[lessonKey];
      return next;
    });

    try {
      const resolved = await resolveEnglishLessonVideo({
        lessonKey,
        topicTitle,
        preferredTeacher,
      });
      const updated = saveEnglishVideoLink(lessonKey, resolved.videoUrl);
      setEnglishVideos(updated);
      setEnglishVideoMeta((prev) => ({
        ...prev,
        [lessonKey]: {
          title: resolved.title,
          channelName: resolved.channelName,
          durationLabel: resolved.durationLabel,
        },
      }));
      setEditingVideoKey(null);
      soundEngine.play('progress');
    } catch (err) {
      soundEngine.play('error');
      setVideoErrorByKey((prev) => ({
        ...prev,
        [lessonKey]:
          err instanceof Error
            ? err.message
            : 'Could not auto-find a YouTube video right now. Paste any link manually.',
      }));
      setEditingVideoKey(lessonKey);
    } finally {
      setFindingVideoKey(null);
    }
  };

  const handleSaveEnglishVideoUrl = (lessonKey: string, e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = videoUrlDraft.trim();
    if (!trimmed) {
      const updated = saveEnglishVideoLink(lessonKey, '');
      setEnglishVideos(updated);
      setEditingVideoKey(null);
      soundEngine.play('tap');
      return;
    }
    const parsedId = extractYouTubeVideoId(trimmed);
    if (!parsedId) {
      soundEngine.play('error');
      setVideoErrorByKey((prev) => ({
        ...prev,
        [lessonKey]: 'Paste a valid YouTube watch link, youtu.be link, or 11-char ID.',
      }));
      return;
    }
    const updated = saveEnglishVideoLink(lessonKey, `https://www.youtube.com/watch?v=${parsedId}`);
    setEnglishVideos(updated);
    setEditingVideoKey(null);
    setVideoErrorByKey((prev) => {
      const next = { ...prev };
      delete next[lessonKey];
      return next;
    });
    soundEngine.play('progress');
  };

  const renderLessonVideoBox = (
    lessonKey: string,
    topicTitle: string,
    preferredTeacher = 'Dear Sir Magnet Brains Simran Sahni'
  ) => {
    const savedUrl = englishVideos[lessonKey] ?? '';
    const ytId = extractYouTubeVideoId(savedUrl);
    const isFinding = findingVideoKey === lessonKey;
    const isEditing = editingVideoKey === lessonKey;
    const meta = englishVideoMeta[lessonKey];
    const errMsg = videoErrorByKey[lessonKey];
    const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `Class 10 CBSE English ${topicTitle}`
    )}`;

    return (
      <div className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/55 p-3 space-y-2.5 dark:border-[#DCD3C4]/14 dark:bg-[#121110]/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
              <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>YouTube Video Lesson</span>
            </div>
            <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              {meta
                ? `${meta.channelName} · ${meta.durationLabel}`
                : ytId
                ? 'Attached · Plays inline with AI checkpoint quizzes'
                : `Auto-fetch real CBSE Class 10 lecture for ${topicTitle}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isFinding}
              onClick={() =>
                void handleFindEnglishVideo(lessonKey, topicTitle, preferredTeacher)
              }
              className="stone-btn-primary min-h-[34px] px-2.5 py-1 text-[11px] cursor-pointer disabled:opacity-50"
            >
              {isFinding ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{ytId ? 'Refresh YouTube' : 'Find Real YouTube Video'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setVideoUrlDraft(savedUrl);
                setEditingVideoKey(isEditing ? null : lessonKey);
              }}
              className="stone-btn-ghost min-h-[34px] px-2.5 py-1 text-[11px] cursor-pointer"
            >
              <Link2 className="h-3 w-3" aria-hidden="true" />
              <span>{ytId ? 'Change Link' : 'Paste Link'}</span>
            </button>

            <a
              href={ytId ? `https://www.youtube.com/watch?v=${ytId}` : ytSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="stone-btn-ghost min-h-[34px] px-2.5 py-1 text-[11px] cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span>YouTube</span>
            </a>
          </div>
        </div>

        {isEditing && (
          <form
            onSubmit={(e) => handleSaveEnglishVideoUrl(lessonKey, e)}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={videoUrlDraft}
              onChange={(e) => setVideoUrlDraft(e.target.value)}
              placeholder="Paste YouTube watch URL or 11-char video ID"
              aria-label="YouTube video link"
              className="min-h-[38px] flex-1 rounded-lg border border-[#1E1C19]/15 bg-transparent px-3 text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
            />
            <button
              type="submit"
              className="stone-btn-primary min-h-[38px] px-3 text-xs cursor-pointer"
            >
              Save Video
            </button>
          </form>
        )}

        {errMsg && (
          <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#DCD3C4]">
            {errMsg}
          </p>
        )}

        {ytId && !isFinding && (
          <InteractiveStudyVideoPlayer
            videoId={ytId}
            videoUrl={savedUrl}
            subjectId="english"
            chapterId={lessonKey}
            chapterName={topicTitle}
            maxHeightClass="max-h-[240px]"
          />
        )}
      </div>
    );
  };

  const handleLaunchDiagnostic = () => {
    const sessionItems: ExamSessionQuestion[] = ENGLISH_DIAGNOSTIC_QUESTIONS.map(
      (dq) => ({
        id: dq.id,
        type: 'mcq',
        marks: 1,
        subjectId: 'english',
        chapterId: 'eng-grammar-integrated',
        chapterName: ENGLISH_PILLAR_META[dq.pillar].shortLabel,
        pillar: dq.pillar,
        questionText: dq.questionText,
        options: dq.options,
        correctIndex: dq.correctIndex,
        modelAnswer: `${['A', 'B', 'C', 'D'][dq.correctIndex]}. ${
          dq.options[dq.correctIndex]
        }`,
        explanation: dq.explanation,
      })
    );

    startExamSession({
      id: `eng-diag-${Date.now()}`,
      title: 'English Language Skill Diagnostic',
      subtitle: '15 Questions across 5 CBSE Grammar Pillars',
      source: 'english_diagnostic',
      subjectId: 'english',
      difficultyTier: '5-Pillar Grammar Assessment',
      items: sessionItems,
    });
  };

  const handleGenerateCustomLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generatingLesson) return;
    const topicText =
      customTopic.trim() ||
      (customPillar === 'sentence_framing'
        ? 'Simple CBSE 3-mark sentence framing without grammar slips'
        : ENGLISH_PILLAR_META[customPillar].label);

    soundEngine.play('tap');
    setGeneratingLesson(true);
    setLessonError(null);

    try {
      const res = await fetch('/api/ai/english-custom-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topicText,
          pillar: customPillar,
          weakPillars: weakestPillar ? [weakestPillar] : [],
          recentMistakes: state.englishLab.mistakes
            .slice(0, 4)
            .map((m) => m.wrongSentence),
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setLessonError(data.error || 'Could not generate custom lesson.');
        return;
      }

      addEnglishCustomLesson({
        title: data.title || topicText,
        pillar: customPillar,
        summary: data.summary || '',
        rules: Array.isArray(data.rules) ? data.rules : [],
        examples: Array.isArray(data.examples) ? data.examples : [],
        drills: Array.isArray(data.drills) ? data.drills : [],
      });
      setCustomTopic('');
    } catch {
      soundEngine.play('error');
      setLessonError('Network error reaching English lesson generator.');
    } finally {
      setGeneratingLesson(false);
    }
  };

  const handlePracticeChapter = (
    entry: EnglishLiteratureEntry,
    mode: 'all' | 'mcq' | 'pyq'
  ) => {
    const chId = entry.linkedChapterId;
    const chName = CHAPTER_MAP[chId]?.name ?? entry.title;
    const bankPyqs = mode === 'mcq' ? [] : getBankPyqs('english', chId);
    const bankMcqs = mode === 'pyq' ? [] : getBankMcqs('english', chId);

    const sessionItems: ExamSessionQuestion[] = [
      ...bankMcqs.map((m) => ({
        id: m.id,
        type: 'mcq' as const,
        marks: 1,
        subjectId: 'english' as const,
        chapterId: chId,
        chapterName: chName,
        yearTag: m.yearTag,
        questionText: m.questionText,
        options: m.options,
        correctIndex: m.correctIndex,
        modelAnswer: `${['A', 'B', 'C', 'D'][m.correctIndex]}. ${
          m.options[m.correctIndex]
        }`,
        explanation: m.explanation,
      })),
      ...bankPyqs.map((p) => ({
        id: p.id,
        type: 'written' as const,
        marks: p.marks,
        subjectId: 'english' as const,
        chapterId: chId,
        chapterName: chName,
        yearTag: p.yearTag,
        questionText: p.questionText,
        hint: p.hint,
        keyPoints: p.keyPoints,
        modelAnswer: p.modelAnswer,
        explanation: `CBSE Marking Key Points: ${p.keyPoints.join(' · ')}`,
      })),
    ];

    if (sessionItems.length === 0) return;

    startExamSession({
      id: `eng-lit-${entry.id}-${Date.now()}`,
      title: `${entry.chapterNumber}: ${entry.title}`,
      subtitle:
        mode === 'mcq'
          ? 'CBSE Literature MCQs'
          : mode === 'pyq'
          ? 'CBSE Literature PYQs'
          : 'Literature Extract, Short & Long Questions',
      source: mode === 'mcq' ? 'mcq' : 'pyq',
      subjectId: 'english',
      difficultyTier: 'Literature Board Questions',
      items: sessionItems,
    });
  };

  const handleAddMistake = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wrongSentence.trim() || !cleanSentence.trim()) {
      setFormError('Enter both the wrong sentence and the clean rewrite.');
      return;
    }
    addMistakeEntry({
      category: newCategory,
      wrongSentence: wrongSentence.trim(),
      cleanSentence: cleanSentence.trim(),
      ruleNote:
        ruleNote.trim() || 'Keep sentences short: Subject + Verb + Object.',
    });
    setWrongSentence('');
    setCleanSentence('');
    setRuleNote('');
    setFormError(null);
  };

  const filteredMistakes = state.englishLab.mistakes.filter(
    (m) => categoryFilter === 'All' || m.category === categoryFilter
  );

  const openLanguageCard = (id: LanguageCardId) => {
    soundEngine.play('cardDeal');
    setActiveLangCard(id);
  };

  const diagScoreText = englishProfile.diagnosticTakenAt
    ? `${englishProfile.diagnosticScore}/${englishProfile.diagnosticMax}`
    : 'Not taken';

  const langCardsMeta: {
    id: LanguageCardId;
    title: string;
    stat: string;
    summary: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'diagnostic',
      title: 'Grammar Diagnostic',
      stat: diagScoreText,
      summary: '15-question CBSE skill test across 5 grammar pillars',
      icon: <Award className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'lessons',
      title: 'Core Grammar Lessons',
      stat: `${englishProfile.completedLessonIds.length}/${ENGLISH_GRAMMAR_LESSONS.length} Done`,
      summary: 'Rules, traps, and clean rewrites for Tenses, Modals, Concord',
      icon: <GraduationCap className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'custom_ai',
      title: 'AI Custom Lessons',
      stat: `${englishProfile.customLessons.length} Saved`,
      summary: 'Tailored lessons + 3-question drills from your weak areas',
      icon: <Sparkles className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'passage',
      title: 'Unseen Passage Lab',
      stat: `${completedSteps}/4 Steps`,
      summary: '4-step skim method + paragraph summary workspace',
      icon: <FileSearch className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'writing',
      title: 'Board Writing Templates',
      stat: `${wordCount} words`,
      summary: 'Letter & analytical paragraph formats with word counter',
      icon: <FileEdit className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'notebook',
      title: 'Mistake Notebook',
      stat: `${state.englishLab.mistakes.length} Logged`,
      summary: 'Save wrong vs clean sentences and 1-line grammar rules',
      icon: <NotebookPen className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  const bookCards: {
    id: BookFilter;
    title: string;
    count: number;
    caption: string;
  }[] = [
    {
      id: 'first_flight_prose',
      title: 'First Flight · Prose',
      count: 9,
      caption: 'Stories, character sketches & 5m long answers',
    },
    {
      id: 'first_flight_poetry',
      title: 'First Flight · Poetry',
      count: 10,
      caption: 'Poetic devices, stanza themes & extract prep',
    },
    {
      id: 'footprints',
      title: 'Footprints Without Feet',
      count: 9,
      caption: 'Supplementary lessons & twist endings',
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Clean Header + 2-Section Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
            Language Mastery &amp; Literature Framing
            {isSunday ? ' · Sunday Intensive' : ''}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-[#181715] dark:text-[#F3EFE7] sm:text-3xl">
            04. English Studio
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="English Studio subsections"
          className="glass-surface grid grid-cols-2 gap-1 p-1 sm:w-auto shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={primaryTab === 'language'}
            onClick={() => {
              soundEngine.play('tap');
              setPrimaryTab('language');
            }}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              primaryTab === 'language'
                ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                : 'text-[#5C5447] dark:text-[#9D9384]'
            }`}
          >
            1. Language Study
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={primaryTab === 'curriculum'}
            onClick={() => {
              soundEngine.play('tap');
              setPrimaryTab('curriculum');
            }}
            className={`min-h-[42px] rounded-xl px-4 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              primaryTab === 'curriculum'
                ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                : 'text-[#5C5447] dark:text-[#9D9384]'
            }`}
          >
            2. Curriculum Study
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 1. LANGUAGE STUDY — CLEAN SUB-SECTION CARDS OR FOCUSED WORKSPACE  */}
      {/* ================================================================= */}
      {primaryTab === 'language' && (
        <>
          {activeLangCard === null ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {langCardsMeta.map((card) => (
                <article
                  key={card.id}
                  className="glass-surface luminous-card subject-aura-english flex flex-col justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white shadow-sm">
                        {card.icon}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                        {card.stat}
                      </span>
                    </div>

                    <div>
                      <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                        {card.title}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#6B6254] dark:text-[#9D9384]">
                        {card.summary}
                      </p>
                    </div>
                  </div>

                  {card.id === 'diagnostic' ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleLaunchDiagnostic}
                        className="stone-btn-primary min-h-[40px] flex-1 px-3 text-xs whitespace-nowrap cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {englishProfile.diagnosticTakenAt ? 'Retake Test' : 'Start 15-Q Test'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openLanguageCard('diagnostic')}
                        className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap cursor-pointer"
                      >
                        Pillars
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openLanguageCard(card.id)}
                      className="stone-btn-ghost min-h-[40px] w-full text-xs whitespace-nowrap cursor-pointer"
                    >
                      Open {card.title}
                    </button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Clean Back & Quick-Switch Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setActiveLangCard(null);
                  }}
                  className="stone-btn-ghost min-h-[42px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>All Language Cards</span>
                </button>

                <div className="flex flex-wrap gap-1.5">
                  {langCardsMeta.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openLanguageCard(c.id)}
                      className={`min-h-[36px] rounded-xl px-3 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        activeLangCard === c.id
                          ? 'stone-btn-primary'
                          : 'stone-btn-ghost'
                      }`}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              </div>

              {/* CARD 1: DIAGNOSTIC */}
              {activeLangCard === 'diagnostic' && (
                <section className="glass-surface p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                        5-Pillar Grammar Skill Diagnostic
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
                        {englishProfile.diagnosticTakenAt
                          ? `Latest: ${englishProfile.diagnosticScore}/${englishProfile.diagnosticMax} · ${englishProfile.diagnosticTakenAt}`
                          : '15 CBSE questions testing Tenses, Modals, Determiners, Concord & Reported Speech'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleLaunchDiagnostic}
                      className="stone-btn-primary min-h-[44px] px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {englishProfile.diagnosticTakenAt
                          ? 'Retake Diagnostic'
                          : 'Start 15-Q Test'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                    {(
                      Object.keys(ENGLISH_PILLAR_META) as EnglishGrammarPillar[]
                    ).map((pillar) => {
                      const stats = englishProfile.pillarScores[pillar];
                      const hasData = stats && stats.total > 0;
                      const pct = hasData
                        ? Math.round((stats.correct / stats.total) * 100)
                        : 0;
                      return (
                        <div
                          key={pillar}
                          className="glass-surface-subtle p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                              {ENGLISH_PILLAR_META[pillar].shortLabel}
                            </span>
                            <span className="font-mono text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                              {hasData ? `${stats.correct}/${stats.total}` : '—'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1C19]/10 dark:bg-[#DCD3C4]/15">
                            <div
                              className="h-full rounded-full bg-[#181715] dark:bg-[#DCD3C4]"
                              style={{ width: `${hasData ? pct : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {weakestPillar && (
                    <div className="glass-surface-subtle flex flex-wrap items-center justify-between gap-2 p-3">
                      <p className="text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                        Weakest area detected:{' '}
                        <span className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                          {ENGLISH_PILLAR_META[weakestPillar].label}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPillar(weakestPillar);
                          setCustomTopic(
                            `Fix my ${ENGLISH_PILLAR_META[weakestPillar].shortLabel} errors`
                          );
                          openLanguageCard('custom_ai');
                        }}
                        className="stone-btn-ghost min-h-[36px] px-3 text-xs whitespace-nowrap cursor-pointer"
                      >
                        Build Custom Repair Lesson
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* CARD 2: CORE GRAMMAR LESSONS */}
              {activeLangCard === 'lessons' && (
                <section className="glass-surface p-4 sm:p-5 space-y-3">
                  <div className="border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
                    <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                      Core CBSE Grammar Lessons ({englishProfile.completedLessonIds.length}/
                      {ENGLISH_GRAMMAR_LESSONS.length} Done)
                    </h2>
                  </div>

                  <div className="space-y-2.5">
                    {ENGLISH_GRAMMAR_LESSONS.map((lesson) => {
                      const isOpen = expandedLessonId === lesson.id;
                      const isDone =
                        englishProfile.completedLessonIds.includes(lesson.id);
                      return (
                        <article
                          key={lesson.id}
                          className="glass-surface-subtle overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.play('tap');
                              setExpandedLessonId(isOpen ? '' : lesson.id);
                            }}
                            className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-display text-sm font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                {lesson.title}
                              </p>
                              <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                                {lesson.quickFormula}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isDone && (
                                <CheckCircle2
                                  className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4]"
                                  aria-hidden="true"
                                />
                              )}
                              {isOpen ? (
                                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                              )}
                            </div>
                          </button>

                          {isOpen && (
                            <div className="space-y-3 border-t border-[#1E1C19]/10 px-4 py-3.5 text-xs dark:border-[#DCD3C4]/10">
                              <div className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/70 px-3 py-2 font-mono text-[11px] font-semibold text-[#181715] dark:border-[#DCD3C4]/15 dark:bg-[#0B0B0C]/70 dark:text-[#F3EFE7]">
                                {lesson.quickFormula}
                              </div>

                              <div>
                                <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                  Rules
                                </p>
                                <ul className="mt-1.5 space-y-1 text-[#4B453B] dark:text-[#CEC5B6]">
                                  {lesson.rules.map((r, i) => (
                                    <li key={i}>• {r}</li>
                                  ))}
                                </ul>
                              </div>

                              <div>
                                <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                  Board Traps
                                </p>
                                <ul className="mt-1.5 space-y-1 text-[#5C5447] dark:text-[#BFB4A0]">
                                  {lesson.boardTraps.map((t, i) => (
                                    <li key={i}>• {t}</li>
                                  ))}
                                </ul>
                              </div>

                              <div className="space-y-2">
                                {lesson.examples.map((ex, i) => (
                                  <div
                                    key={i}
                                    className="rounded-xl border border-[#1E1C19]/10 p-2.5 dark:border-[#DCD3C4]/12"
                                  >
                                    <p className="text-[#7B7265] line-through dark:text-[#8C8273]">
                                      Wrong: {ex.wrong}
                                    </p>
                                    <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                      Clean: {ex.clean}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                                      Why: {ex.why}
                                    </p>
                                  </div>
                                ))}
                              </div>

                              {renderLessonVideoBox(
                                `eng-lesson-${lesson.id}`,
                                `${lesson.title} Grammar`,
                                'Dear Sir Magnet Brains'
                              )}

                              <button
                                type="button"
                                onClick={() => toggleEnglishLessonComplete(lesson.id)}
                                className={`min-h-[40px] w-full text-xs cursor-pointer ${
                                  isDone ? 'stone-btn-ghost' : 'stone-btn-primary'
                                }`}
                              >
                                {isDone
                                  ? 'Completed · Tap to Unmark'
                                  : 'Mark Lesson Completed'}
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* CARD 3: AI CUSTOM LESSONS & DRILLS */}
              {activeLangCard === 'custom_ai' && (
                <section className="glass-surface p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                        AI Custom Lessons &amp; Drills
                      </h2>
                      <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                        Tailored grammar rules + interactive 3-question mini-drills
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80">
                      <button
                        type="button"
                        onClick={() => setModelChoice('lite')}
                        className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium cursor-pointer ${
                          modelChoice === 'lite'
                            ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                            : 'text-[#5C5447] dark:text-[#9D9384]'
                        }`}
                      >
                        Flash Lite
                      </button>
                      <button
                        type="button"
                        onClick={() => setModelChoice('flash')}
                        className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium cursor-pointer ${
                          modelChoice === 'flash'
                            ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                            : 'text-[#5C5447] dark:text-[#9D9384]'
                        }`}
                      >
                        Gemini 4
                      </button>
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => void handleGenerateCustomLesson(e)}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        aria-label="Grammar focus pillar"
                        value={customPillar}
                        onChange={(e) =>
                          setCustomPillar(
                            e.target.value as
                              | EnglishGrammarPillar
                              | 'sentence_framing'
                          )
                        }
                        className="min-h-[42px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 text-xs text-[#181715] dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
                      >
                        {(
                          Object.keys(
                            ENGLISH_PILLAR_META
                          ) as EnglishGrammarPillar[]
                        ).map((p) => (
                          <option key={p} value={p}>
                            {ENGLISH_PILLAR_META[p].shortLabel}
                          </option>
                        ))}
                        <option value="sentence_framing">
                          Simple Sentence Framing
                        </option>
                      </select>

                      {weakestPillar && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('tap');
                            setCustomPillar(weakestPillar);
                            setCustomTopic(
                              `Fix my weak ${ENGLISH_PILLAR_META[weakestPillar].shortLabel} mistakes`
                            );
                          }}
                          className="stone-btn-ghost min-h-[42px] px-3 text-xs cursor-pointer"
                        >
                          Target Weak:{' '}
                          {ENGLISH_PILLAR_META[weakestPillar].shortLabel}
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={customTopic}
                      onChange={(e) => setCustomTopic(e.target.value)}
                      placeholder="Custom topic (e.g. Reported speech questions, Modals)..."
                      maxLength={140}
                      className="min-h-[44px] w-full rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                    />

                    {lessonError && (
                      <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
                        {lessonError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={generatingLesson}
                      className="stone-btn-primary min-h-[44px] w-full text-xs cursor-pointer"
                    >
                      {generatingLesson ? (
                        <>
                          <Loader2
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Building Custom Lesson...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                          <span>Generate Custom Lesson + 3-Q Drill</span>
                        </>
                      )}
                    </button>
                  </form>

                  {englishProfile.customLessons.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#6B6254] dark:text-[#9D9384]">
                      No custom lessons created yet. Generate one above.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {englishProfile.customLessons.map((cl) => {
                        const picks = drillSelections[cl.id] ?? {};
                        const allAnswered =
                          cl.drills.length > 0 &&
                          cl.drills.every((d) => picks[d.id] !== undefined);
                        return (
                          <article
                            key={cl.id}
                            className="glass-surface-subtle p-4 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                                  {cl.completed ? 'Drill Completed' : 'Custom AI Lesson'} ·{' '}
                                  {cl.createdAt}
                                </p>
                                <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                                  {cl.title}
                                </h3>
                              </div>
                              <button
                                type="button"
                                onClick={() => deleteEnglishCustomLesson(cl.id)}
                                aria-label={`Delete ${cl.title}`}
                                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>

                            <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                              {cl.summary}
                            </p>

                            {cl.rules.length > 0 && (
                              <ul className="space-y-1 text-xs text-[#181715] dark:text-[#EDE8DF]">
                                {cl.rules.map((r, i) => (
                                  <li key={i}>• {r}</li>
                                ))}
                              </ul>
                            )}

                            {cl.examples.length > 0 && (
                              <div className="space-y-1.5 text-xs">
                                {cl.examples.map((ex, i) => (
                                  <div
                                    key={i}
                                    className="rounded-lg border border-[#1E1C19]/10 p-2 dark:border-[#DCD3C4]/12"
                                  >
                                    <p className="text-[#7B7265] line-through">
                                      {ex.wrong}
                                    </p>
                                    <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                      {ex.clean}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}

                            {cl.drills.length > 0 && (
                              <div className="space-y-3 border-t border-[#1E1C19]/10 pt-3 dark:border-[#DCD3C4]/12">
                                <p className="text-[11px] font-semibold text-[#181715] dark:text-[#F5F1EA]">
                                  Mini-Drill ({cl.drills.length} Qs)
                                </p>
                                {cl.drills.map((dr, dIdx) => {
                                  const picked = picks[dr.id];
                                  return (
                                    <div key={dr.id} className="space-y-2">
                                      <p className="font-exam text-[17px] font-medium text-[#181715] dark:text-[#F5F1EA]">
                                        {dIdx + 1}. {dr.questionText}
                                      </p>
                                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                        {dr.options.map((opt, oIdx) => {
                                          const isChosen = picked === oIdx;
                                          const isRight = oIdx === dr.correctIndex;
                                          return (
                                            <button
                                              key={oIdx}
                                              type="button"
                                              onClick={() => {
                                                soundEngine.play(
                                                  isRight ? 'progress' : 'tap'
                                                );
                                                setDrillSelections((prev) => ({
                                                  ...prev,
                                                  [cl.id]: {
                                                    ...(prev[cl.id] ?? {}),
                                                    [dr.id]: oIdx,
                                                  },
                                                }));
                                              }}
                                              className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-left font-exam-option text-[14px] cursor-pointer transition-colors ${
                                                isChosen
                                                  ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                                                  : 'border-[#1E1C19]/12 text-[#4B453B] dark:border-[#DCD3C4]/14 dark:text-[#CEC5B6]'
                                              }`}
                                            >
                                              {['A', 'B', 'C', 'D'][oIdx]}. {opt}
                                            </button>
                                          );
                                        })}
                                      </div>
                                      {picked !== undefined && (
                                        <p className="text-[11px] text-[#5C5447] dark:text-[#BFB4A0]">
                                          {picked === dr.correctIndex
                                            ? 'Correct! '
                                            : `Correct: ${dr.options[dr.correctIndex]}. `}
                                          {dr.explanation}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}

                                {allAnswered && !cl.completed && (
                                  <button
                                    type="button"
                                    onClick={() => markCustomLessonCompleted(cl.id)}
                                    className="stone-btn-primary min-h-[38px] w-full text-xs cursor-pointer"
                                  >
                                    Mark Custom Lesson Mastered
                                  </button>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* CARD 4: UNSEEN PASSAGE 4-STEP */}
              {activeLangCard === 'passage' && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <section className="glass-surface space-y-4 p-4 sm:p-5 lg:col-span-6">
                    <div className="flex items-center justify-between gap-2 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/10">
                      <div>
                        <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                          4-Step Passage Method
                        </h2>
                        <p className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                          {completedSteps}/4 steps checked
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={resetPassageSteps}
                        className="stone-btn-ghost min-h-[42px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>

                    <div className="divide-y divide-[#1E1C19]/10 dark:divide-[#DCD3C4]/10">
                      {PASSAGE_STEPS_GUIDE.map((item, idx) => {
                        const checked = state.englishLab.passageSteps[idx];
                        return (
                          <div
                            key={item.step}
                            className="flex items-start gap-2.5 py-3 first:pt-1 last:pb-1"
                          >
                            <button
                              type="button"
                              onClick={() => togglePassageStep(idx)}
                              aria-label={`Mark step ${item.step} complete`}
                              className="flex min-h-[44px] min-w-[44px] -ml-2 items-center justify-center rounded-xl shrink-0 cursor-pointer text-[#7B7265] hover:text-[#181715] dark:hover:text-[#F3EFE7]"
                            >
                              {checked ? (
                                <CheckCircle2
                                  className="h-5 w-5 text-[#181715] dark:text-[#DCD3C4]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle className="h-5 w-5" aria-hidden="true" />
                              )}
                            </button>
                            <div className="pt-2">
                              <p
                                className={`font-display text-sm font-semibold ${
                                  checked
                                    ? 'line-through text-[#7B7265]'
                                    : 'text-[#181715] dark:text-[#F3EFE7]'
                                }`}
                              >
                                Step {item.step}: {item.title}
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-[#5C5447] dark:text-[#9D9384]">
                                {item.detail}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="glass-surface space-y-4 p-4 sm:p-5 lg:col-span-6">
                    <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      Summary &amp; Draft Workspace
                    </h2>

                    <div>
                      <label
                        htmlFor="passage-topic"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        Passage Topic
                      </label>
                      <input
                        id="passage-topic"
                        type="text"
                        value={state.englishLab.passageTopic}
                        onChange={(e) =>
                          updatePassageField('passageTopic', e.target.value)
                        }
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 py-2 text-sm text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="passage-summary-lines"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        5-Word Summary per Paragraph
                      </label>
                      <textarea
                        id="passage-summary-lines"
                        rows={4}
                        value={state.englishLab.passageSummaryLines}
                        onChange={(e) =>
                          updatePassageField('passageSummaryLines', e.target.value)
                        }
                        placeholder="Para 1: Plastic waste harms ocean life..."
                        className="mt-1.5 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-3 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="passage-answers-draft"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                        >
                          Short Answers (12–18 words each)
                        </label>
                        <span className="font-mono text-xs text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                          {countWords(state.englishLab.passageAnswersDraft)} words
                        </span>
                      </div>
                      <textarea
                        id="passage-answers-draft"
                        rows={4}
                        value={state.englishLab.passageAnswersDraft}
                        onChange={(e) =>
                          updatePassageField('passageAnswersDraft', e.target.value)
                        }
                        placeholder="Write short Subject + Verb + Object sentences..."
                        className="mt-1.5 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-3 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>
                  </section>
                </div>
              )}

              {/* CARD 5: WRITING TEMPLATES */}
              {activeLangCard === 'writing' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {(Object.keys(WRITING_TEMPLATES) as WritingTemplateKey[]).map(
                      (key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTemplateKey(key)}
                          className={`min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            templateKey === key
                              ? 'stone-btn-primary'
                              : 'stone-btn-ghost'
                          }`}
                        >
                          {WRITING_TEMPLATES[key].title}
                        </button>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <section className="glass-surface p-4 sm:p-5 lg:col-span-4">
                      <p className="text-xs font-medium text-[#6B6254] dark:text-[#BFB4A0]">
                        {activeTemplate.marks}
                      </p>
                      <h2 className="font-display mt-1 text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                        {activeTemplate.title} Format
                      </h2>
                      <ul className="mt-4 space-y-2.5 text-sm text-[#4B453B] dark:text-[#CEC5B6]">
                        {activeTemplate.structureChecklist.map((rule, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="font-mono text-xs font-semibold text-[#7B7265] dark:text-[#9D9384] tabular-nums mt-0.5">
                              0{i + 1}.
                            </span>
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </section>

                    <section className="glass-surface p-4 sm:p-5 lg:col-span-8">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/10">
                        <div>
                          <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                            Editable Draft
                          </h2>
                          <p className={`mt-0.5 text-xs font-medium ${wordStatus.tone}`}>
                            <span className="font-mono font-bold tabular-nums">
                              {wordCount}
                            </span>{' '}
                            words · {wordStatus.label}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => resetWritingDraft(templateKey)}
                          className="stone-btn-ghost min-h-[42px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                      </div>

                      <textarea
                        aria-label={`${activeTemplate.title} draft`}
                        rows={12}
                        value={activeDraft}
                        onChange={(e) =>
                          updateWritingDraft(templateKey, e.target.value)
                        }
                        className="mt-4 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-3.5 font-sans text-sm leading-relaxed text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </section>
                  </div>

                  {renderLessonVideoBox(
                    `eng-writing-${templateKey}`,
                    `${activeTemplate.title} Format`,
                    'Dear Sir Educational Bhaiya'
                  )}
                </div>
              )}

              {/* CARD 6: MISTAKE NOTEBOOK */}
              {activeLangCard === 'notebook' && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <form
                    onSubmit={handleAddMistake}
                    className="glass-surface space-y-4 p-4 sm:p-5 lg:col-span-4"
                  >
                    <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                      Log Mistake &amp; Clean Rewrite
                    </h2>

                    <div>
                      <label
                        htmlFor="mistake-category"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        Error Type
                      </label>
                      <select
                        id="mistake-category"
                        value={newCategory}
                        onChange={(e) =>
                          setNewCategory(
                            e.target.value as EnglishMistakeEntry['category']
                          )
                        }
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 py-2 text-sm text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
                      >
                        <option value="Grammar">Grammar</option>
                        <option value="Sentence Framing">Sentence Framing</option>
                        <option value="Spelling">Spelling</option>
                        <option value="Format">Format</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="wrong-sentence"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        Wrong Sentence
                      </label>
                      <textarea
                        id="wrong-sentence"
                        rows={2}
                        value={wrongSentence}
                        onChange={(e) => setWrongSentence(e.target.value)}
                        placeholder="e.g. He did not wrote the letter."
                        className="mt-1.5 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-2.5 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="clean-sentence"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        Clean Rewrite
                      </label>
                      <textarea
                        id="clean-sentence"
                        rows={2}
                        value={cleanSentence}
                        onChange={(e) => setCleanSentence(e.target.value)}
                        placeholder="e.g. He did not write the letter."
                        className="mt-1.5 w-full rounded-xl border border-[#1E1C19]/15 bg-transparent p-2.5 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rule-note"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#BFB4A0]"
                      >
                        1-Line Rule
                      </label>
                      <input
                        id="rule-note"
                        type="text"
                        value={ruleNote}
                        onChange={(e) => setRuleNote(e.target.value)}
                        placeholder="e.g. Use V1 verb after did not."
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 py-2 text-sm text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7]"
                      />
                    </div>

                    {formError && (
                      <p className="text-xs font-medium text-[#181715] dark:text-[#DCD3C4]">
                        {formError}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="stone-btn-primary min-h-[44px] w-full cursor-pointer"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Save Rewrite</span>
                    </button>
                  </form>

                  <section className="glass-surface space-y-4 p-4 sm:p-5 lg:col-span-8">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/10">
                      <h2 className="font-display text-base font-semibold text-[#181715] dark:text-[#F3EFE7]">
                        Saved Rewrites
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            'All',
                            'Grammar',
                            'Sentence Framing',
                            'Spelling',
                            'Format',
                          ] as const
                        ).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategoryFilter(cat)}
                            className={`min-h-[38px] rounded-xl px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              categoryFilter === cat
                                ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                                : 'text-[#5C5447] hover:bg-[#1E1C19]/5 dark:text-[#9D9384] dark:hover:bg-[#DCD3C4]/10'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredMistakes.length === 0 ? (
                      <p className="py-6 text-center text-sm text-[#6B6254] dark:text-[#9D9384]">
                        No mistakes logged in this category yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#1E1C19]/10 dark:divide-[#DCD3C4]/10">
                        {filteredMistakes.map((entry) => (
                          <li
                            key={entry.id}
                            className="py-3.5 first:pt-1 last:pb-1"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 text-xs text-[#6B6254] dark:text-[#9D9384]">
                                  <span className="font-semibold text-[#181715] dark:text-[#DCD3C4]">
                                    {entry.category}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {entry.createdAt}
                                  </span>
                                </div>
                                <p className="text-sm text-[#7B7265] line-through dark:text-[#8C8273]">
                                  {entry.wrongSentence}
                                </p>
                                <p className="text-sm font-medium text-[#181715] dark:text-[#F3EFE7]">
                                  {entry.cleanSentence}
                                </p>
                                <p className="text-xs text-[#5C5447] dark:text-[#BFB4A0]">
                                  Rule: {entry.ruleNote}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => deleteMistakeEntry(entry.id)}
                                aria-label="Delete mistake entry"
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#7B7265] hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-[#F3EFE7] cursor-pointer shrink-0"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* 2. CURRICULUM STUDY — BOOK FILTER CARDS + CHAPTER BLUEPRINTS       */}
      {/* ================================================================= */}
      {primaryTab === 'curriculum' && (
        <div className="space-y-4">
          {/* 3 Clean Book Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {bookCards.map((bk) => {
              const isSelected = bookFilter === bk.id;
              return (
                <button
                  key={bk.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('tap');
                    setBookFilter(isSelected ? 'all' : bk.id);
                    setExpandedLitId('');
                  }}
                  className={`flex min-h-[96px] flex-col justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#181715] bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                      : 'glass-surface text-[#181715] hover:border-[#181715]/30 dark:text-[#F5F1EA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold">
                      {bk.title}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSelected
                          ? 'text-[#DCD3C4] dark:text-[#3A352E]'
                          : 'text-[#6B6254] dark:text-[#BFB4A0]'
                      }`}
                    >
                      {bk.count} Ch
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-xs ${
                      isSelected
                        ? 'text-[#DCD3C4] dark:text-[#3A352E]'
                        : 'text-[#6B6254] dark:text-[#9D9384]'
                    }`}
                  >
                    {bk.caption}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Search & Show All Filter */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7B7265]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={litQuery}
                onChange={(e) => setLitQuery(e.target.value)}
                placeholder="Search chapter, poet, or theme..."
                aria-label="Search English curriculum"
                className="min-h-[42px] w-full rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4]/70 pl-9 pr-3 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#141311]/70 dark:text-[#F3EFE7]"
              />
            </div>

            {bookFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setBookFilter('all')}
                className="stone-btn-ghost min-h-[40px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Show All {ENGLISH_LITERATURE_ENTRIES.length} Chapters
              </button>
            )}
          </div>

          {/* Literature Chapters */}
          <div className="space-y-2.5">
            {filteredLiterature.map((entry) => {
              const isOpen = expandedLitId === entry.id;
              const pyqList = getBankPyqs('english', entry.linkedChapterId);
              const mcqList = getBankMcqs('english', entry.linkedChapterId);
              const totalQs = pyqList.length + mcqList.length;

              return (
                <article
                  key={entry.id}
                  className="glass-surface overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setExpandedLitId(isOpen ? '' : entry.id);
                    }}
                    className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#6B6254] dark:text-[#9D9384]">
                        {entry.chapterNumber} · {entry.authorOrPoet}
                      </p>
                      <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                        {entry.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {totalQs > 0 && (
                        <span className="hidden sm:inline font-mono text-[11px] text-[#6B6254] dark:text-[#BFB4A0] tabular-nums">
                          {totalQs} Qs
                        </span>
                      )}
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-[#1E1C19]/10 px-4 py-4 dark:border-[#DCD3C4]/12">
                      <div className="glass-surface-subtle p-3.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                          Central Theme
                        </p>
                        <p className="text-xs leading-relaxed text-[#181715] dark:text-[#F5F1EA]">
                          {entry.centralTheme}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <h3 className="font-display text-xs font-bold text-[#181715] dark:text-[#F5F1EA]">
                            Key Story / Stanza Points
                          </h3>
                          <ul className="space-y-1.5 text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                            {entry.summaryPoints.map((pt, idx) => (
                              <li key={idx}>• {pt}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="space-y-3">
                          <div>
                            <h3 className="font-display text-xs font-bold text-[#181715] dark:text-[#F5F1EA]">
                              Value Keywords &amp; Quotes
                            </h3>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {entry.keyQuotes.map((q, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-lg border border-[#1E1C19]/15 bg-[#FAF8F4]/70 px-2.5 py-1 text-[11px] font-medium text-[#181715] dark:border-[#DCD3C4]/18 dark:bg-[#0B0B0C]/65 dark:text-[#F3EFE7]"
                                >
                                  {q}
                                </span>
                              ))}
                            </div>
                          </div>

                          {entry.poeticDevices &&
                            entry.poeticDevices.length > 0 && (
                              <div>
                                <h3 className="font-display text-xs font-bold text-[#181715] dark:text-[#F5F1EA]">
                                  Poetic Devices
                                </h3>
                                <ul className="mt-1 space-y-1 text-xs text-[#4B453B] dark:text-[#CEC5B6]">
                                  {entry.poeticDevices.map((pd, idx) => (
                                    <li key={idx}>• {pd}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                        </div>
                      </div>

                      <div className="glass-surface-subtle p-4 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <BookOpen
                            className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4]"
                            aria-hidden="true"
                          />
                          <h3 className="font-display text-xs font-bold text-[#181715] dark:text-[#F5F1EA]">
                            How to Answer Board Questions
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                          <div className="rounded-xl border border-[#1E1C19]/10 p-2.5 dark:border-[#DCD3C4]/12">
                            <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                              Extract (5m)
                            </p>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#5C5447] dark:text-[#BFB4A0]">
                              {entry.answerBlueprint.extractTip}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#1E1C19]/10 p-2.5 dark:border-[#DCD3C4]/12">
                            <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                              Short (40–50w)
                            </p>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#5C5447] dark:text-[#BFB4A0]">
                              {entry.answerBlueprint.short40Words}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#1E1C19]/10 p-2.5 dark:border-[#DCD3C4]/12">
                            <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                              Long (100–120w)
                            </p>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#5C5447] dark:text-[#BFB4A0]">
                              {entry.answerBlueprint.long100Words}
                            </p>
                          </div>
                        </div>
                      </div>

                      {renderLessonVideoBox(
                        `eng-lit-${entry.id}`,
                        `${entry.title} ${entry.authorOrPoet}`,
                        'Simran Sahni Magnet Brains Educational Bhaiya'
                      )}

                      {totalQs > 0 && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handlePracticeChapter(entry, 'all')}
                            className="stone-btn-primary min-h-[42px] flex-1 px-4 text-xs whitespace-nowrap cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Practice Chapter Questions ({totalQs})</span>
                          </button>
                          {pyqList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handlePracticeChapter(entry, 'pyq')}
                              className="stone-btn-ghost min-h-[42px] px-4 text-xs whitespace-nowrap cursor-pointer"
                            >
                              Written PYQs ({pyqList.length})
                            </button>
                          )}
                          {mcqList.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handlePracticeChapter(entry, 'mcq')}
                              className="stone-btn-ghost min-h-[42px] px-4 text-xs whitespace-nowrap cursor-pointer"
                            >
                              MCQs ({mcqList.length})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
