import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  MessageSquarePlus,
  PanelLeft,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { CHAPTERS, CHAPTER_MAP, SUBJECTS, SUBJECT_MAP } from '../data/curriculum';
import { useStudyStore } from '../store/useStudyStore';
import {
  AiChatThread,
  AiHelperMessage,
  AiHelperMode,
  AiModelChoice,
  SubjectId,
} from '../types/study';
import { CompressedPhoto } from '../utils/imageCompress';
import { soundEngine } from '../utils/soundEngine';
import { MarkdownText } from './MarkdownText';
import { PhotoSnapModal } from './PhotoSnapModal';

const MAX_PROMPT_CHARS = 1200;
const THREADS_STORAGE_KEY = 'cbse10_ai_threads_v1';
const MAX_SAVED_THREADS = 24;

const MODE_LABELS: {
  id: AiHelperMode;
  label: string;
  placeholder: string;
  quickPrompt: string;
}[] = [
  {
    id: 'explain',
    label: 'Explain Simple',
    placeholder: 'Ask any NCERT topic to explain in simple steps...',
    quickPrompt:
      'Explain the hardest concept in this chapter in 5 simple bullets + 1 solved PYQ.',
  },
  {
    id: 'english_fix',
    label: 'Fix English',
    placeholder: 'Paste your sentence to rewrite into clean CBSE English...',
    quickPrompt: 'Check and simplify my sentence: ',
  },
  {
    id: 'grade_answer',
    label: 'Grade Answer',
    placeholder: 'Type or snap a photo of your 3m/5m handwritten answer...',
    quickPrompt:
      'Grade this answer out of 5 and highlight missing CBSE marking keywords.',
  },
  {
    id: 'ask',
    label: 'Ask Doubt',
    placeholder: 'Ask any CBSE Class 10 doubt or snap a problem...',
    quickPrompt: 'What are the top 3 recurring board questions from this chapter?',
  },
];

const GeminiStoneLogo: React.FC<{ className?: string }> = ({
  className = 'h-5 w-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M12 2.2C12.7 7.6 16.4 11.3 21.8 12C16.4 12.7 12.7 16.4 12 21.8C11.3 16.4 7.6 12.7 2.2 12C7.6 11.3 11.3 7.6 12 2.2Z"
      fill="currentColor"
    />
    <circle cx="18.6" cy="5.4" r="1.4" fill="currentColor" opacity="0.65" />
  </svg>
);

function loadThreads(): AiChatThread[] {
  try {
    const raw = localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_SAVED_THREADS) : [];
  } catch {
    return [];
  }
}

interface AiHelperViewProps {
  initialChapterId?: string | null;
}

export const AiHelperView: React.FC<AiHelperViewProps> = ({
  initialChapterId,
}) => {
  const { state } = useStudyStore();

  const defaultChapter = useMemo(() => {
    if (initialChapterId && CHAPTER_MAP[initialChapterId]) {
      return CHAPTER_MAP[initialChapterId];
    }
    const todayBlk = state.schedule.find(
      (b) => b.date === state.activeDate && b.chapterId
    );
    if (todayBlk?.chapterId) {
      return CHAPTERS.find((c) => c.id === todayBlk.chapterId) ?? CHAPTERS[0];
    }
    return CHAPTERS[0];
  }, [initialChapterId, state.schedule, state.activeDate]);

  const [threads, setThreads] = useState<AiChatThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(() => {
    const initial = loadThreads();
    return initial[0]?.id ?? null;
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [subjectId, setSubjectId] = useState<SubjectId>(defaultChapter.subjectId);
  const [chapterId, setChapterId] = useState<string>(defaultChapter.id);
  const [mode, setMode] = useState<AiHelperMode>('explain');
  const [modelChoice, setModelChoice] = useState<AiModelChoice>('lite');
  const [input, setInput] = useState('');
  const [attachedPhoto, setAttachedPhoto] = useState<CompressedPhoto | null>(null);
  const [snapModalOpen, setSnapModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        THREADS_STORAGE_KEY,
        JSON.stringify(threads.slice(0, MAX_SAVED_THREADS))
      );
    } catch {
      // Ignore storage quota warning
    }
  }, [threads]);

  // If launched from Mastery / Roadmap with a specific chapter, bind a fresh draft
  useEffect(() => {
    if (initialChapterId && CHAPTER_MAP[initialChapterId]) {
      const ch = CHAPTER_MAP[initialChapterId];
      setSubjectId(ch.subjectId);
      setChapterId(ch.id);
      setActiveThreadId(null);
      setErrorMsg(null);
    }
  }, [initialChapterId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages: AiHelperMessage[] = activeThread?.messages ?? [];

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, loading]);

  const subjectChapters = useMemo(
    () => CHAPTERS.filter((c) => c.subjectId === subjectId),
    [subjectId]
  );
  const activeChapter =
    subjectChapters.find((c) => c.id === chapterId) ?? subjectChapters[0];
  const currentModeConfig =
    MODE_LABELS.find((m) => m.id === mode) ?? MODE_LABELS[0];

  const handleStartNewChat = () => {
    soundEngine.play('tap');
    setActiveThreadId(null);
    setInput('');
    setAttachedPhoto(null);
    setErrorMsg(null);
    setSidebarOpen(false);
  };

  const handleSelectThread = (thread: AiChatThread) => {
    soundEngine.play('tap');
    setActiveThreadId(thread.id);
    setSubjectId(thread.subjectId);
    setChapterId(thread.chapterId);
    setMode(thread.mode);
    setErrorMsg(null);
    setSidebarOpen(false);
  };

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    soundEngine.play('tap');
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) {
      setActiveThreadId(null);
    }
  };

  const handleSend = async (promptText: string) => {
    const trimmed = promptText.trim().slice(0, MAX_PROMPT_CHARS);
    if ((!trimmed && !attachedPhoto) || loading) {
      soundEngine.play('error');
      return;
    }

    soundEngine.play('tap');
    setErrorMsg(null);

    const displayPrompt =
      trimmed ||
      (mode === 'grade_answer'
        ? 'Grade my handwritten answer photo'
        : 'Explain the question/notes in this photo');

    const userMsg: AiHelperMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      mode,
      text: displayPrompt,
      imageThumb: attachedPhoto?.thumbUrl,
    };

    const targetThreadId = activeThreadId ?? `thr-${Date.now()}`;
    const existingMsgs = activeThread?.messages ?? [];

    const autoTitle =
      trimmed.slice(0, 38) ||
      `${SUBJECT_MAP[subjectId].name} · ${activeChapter?.name.slice(0, 22) ?? 'Photo'}`;

    const nextThread: AiChatThread = activeThread
      ? {
          ...activeThread,
          subjectId,
          chapterId: activeChapter?.id ?? chapterId,
          mode,
          updatedAt: Date.now(),
          messages: [...existingMsgs, userMsg],
        }
      : {
          id: targetThreadId,
          title: autoTitle,
          subjectId,
          chapterId: activeChapter?.id ?? chapterId,
          mode,
          updatedAt: Date.now(),
          messages: [userMsg],
        };

    setThreads((prev) => [
      nextThread,
      ...prev.filter((t) => t.id !== targetThreadId),
    ]);
    setActiveThreadId(targetThreadId);

    const photoToSend = attachedPhoto;
    setInput('');
    setAttachedPhoto(null);
    setLoading(true);

    try {
      const res = await fetch('/api/ai/helper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          subjectName: SUBJECT_MAP[subjectId].name,
          chapterName: activeChapter?.name ?? 'General',
          prompt: trimmed,
          imageBase64: photoToSend?.base64,
          imageMimeType: photoToSend?.mimeType,
          history: existingMsgs
            .slice(-4)
            .map((m) => ({ role: m.role, text: m.text })),
          modelChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        soundEngine.play('error');
        setErrorMsg(data.error || 'Unable to get reply from AI Helper.');
        return;
      }
      soundEngine.play('progress');

      const assistantMsg: AiHelperMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        mode,
        text: data.reply,
        modelUsed: data.modelUsed,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                updatedAt: Date.now(),
                messages: [...t.messages, assistantMsg],
              }
            : t
        )
      );
    } catch {
      soundEngine.play('error');
      setErrorMsg('Network error reaching AI Helper.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="glass-surface relative overflow-hidden">
      {/* Top Gemini-Style Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 px-3.5 py-3 dark:border-[#DCD3C4]/12 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setSidebarOpen((v) => !v);
            }}
            aria-label={sidebarOpen ? 'Hide chat history' : 'Show chat history'}
            className="stone-btn-ghost min-h-[40px] min-w-[40px] px-2.5 text-xs shrink-0 cursor-pointer"
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">History ({threads.length})</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
              <GeminiStoneLogo className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display truncate text-sm font-bold text-[#181715] dark:text-[#F5F1EA] sm:text-base">
                CBSE AI Studio
              </h2>
              <p className="truncate text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                {activeThread ? activeThread.title : 'New Study Session'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/75 p-0.5 dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setModelChoice('lite');
              }}
              className={`min-h-[34px] rounded-lg px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                modelChoice === 'lite'
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'text-[#5C5447] dark:text-[#9D9384]'
              }`}
            >
              Flash Lite
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setModelChoice('flash');
              }}
              className={`min-h-[34px] rounded-lg px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                modelChoice === 'flash'
                  ? 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                  : 'text-[#5C5447] dark:text-[#9D9384]'
              }`}
            >
              Gemini 4
            </button>
          </div>

          <button
            type="button"
            onClick={handleStartNewChat}
            aria-label="New AI chat"
            className="stone-btn-ghost min-h-[38px] px-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">New</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace (Collapsible History Sidebar + Active Thread) */}
      <div className="relative flex min-h-[420px]">
        {sidebarOpen && (
          <aside
            aria-label="Saved AI chat threads"
            className="absolute inset-y-0 left-0 z-20 flex w-64 flex-col border-r border-[#1E1C19]/12 bg-[#FAF8F4]/95 p-3 backdrop-blur-2xl dark:border-[#DCD3C4]/14 dark:bg-[#0C0B0A]/95 md:static md:w-60 md:bg-[#EDE8DF]/45 md:dark:bg-[#0A0908]/60"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#6B6254] dark:text-[#BFB4A0]">
                Saved Chats ({threads.length})
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close history sidebar"
                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] md:hidden cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleStartNewChat}
              className="stone-btn-primary mb-2.5 min-h-[38px] w-full text-xs cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Chat</span>
            </button>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 max-h-[330px]">
              {threads.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-[#6B6254] dark:text-[#9D9384]">
                  Your past study chats auto-save here.
                </p>
              ) : (
                threads.map((thr) => {
                  const isActive = thr.id === activeThreadId;
                  return (
                    <div
                      key={thr.id}
                      onClick={() => handleSelectThread(thr)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectThread(thr);
                        }
                      }}
                      className={`group flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#181715]/25 bg-[#181715] text-[#F6F3EC] dark:border-[#DCD3C4]/30 dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                          : 'border-transparent hover:border-[#1E1C19]/12 hover:bg-[#FAF8F4]/65 dark:hover:border-[#DCD3C4]/15 dark:hover:bg-[#161513]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{thr.title}</p>
                        <p
                          className={`truncate text-[10px] ${
                            isActive
                              ? 'opacity-80'
                              : 'text-[#6B6254] dark:text-[#9D9384]'
                          }`}
                        >
                          {SUBJECT_MAP[thr.subjectId].name} · {thr.messages.length} msgs
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteThread(thr.id, e)}
                        aria-label={`Delete ${thr.title}`}
                        className="flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Active Conversation Canvas */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3.5 sm:p-4">
          {/* Subject & Chapter Context */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              aria-label="Helper subject"
              value={subjectId}
              onChange={(e) => {
                soundEngine.play('tap');
                const next = e.target.value as SubjectId;
                setSubjectId(next);
                const first = CHAPTERS.find((c) => c.subjectId === next);
                if (first) setChapterId(first.id);
              }}
              className="min-h-[40px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>

            <select
              aria-label="Helper chapter"
              value={activeChapter?.id ?? ''}
              onChange={(e) => {
                soundEngine.play('tap');
                setChapterId(e.target.value);
              }}
              className="min-h-[40px] rounded-xl border border-[#1E1C19]/15 bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#181715] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:bg-[#121110] dark:text-[#F3EFE7]"
            >
              {subjectChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* 4 Tutor Mode Sub-Tabs */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {MODE_LABELS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setMode(tab.id);
                }}
                className={`min-h-[38px] rounded-xl px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  mode === tab.id ? 'stone-btn-primary' : 'stone-btn-ghost'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Compact Bounded Chat Window */}
          <div className="glass-surface-subtle h-[235px] sm:h-[275px] overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center px-2">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#1E1C19]/12 bg-[#FAF8F4]/70 text-[#181715] dark:border-[#DCD3C4]/14 dark:bg-[#161513] dark:text-[#DCD3C4]">
                  <GeminiStoneLogo className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-sm font-semibold text-[#181715] dark:text-[#F5F1EA]">
                    Ready for {activeChapter?.name}
                  </p>
                  <p className="mt-0.5 max-w-sm text-xs text-[#5C5447] dark:text-[#BFB4A0]">
                    Ask a question or tap the camera button to snap & grade your handwritten answer.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSend(currentModeConfig.quickPrompt)}
                    className="stone-btn-ghost min-h-[38px] px-3 text-xs cursor-pointer"
                  >
                    Try starter prompt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setMode('grade_answer');
                      setSnapModalOpen(true);
                    }}
                    className="stone-btn-primary min-h-[38px] px-3 text-xs cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Snap Handwritten Answer</span>
                  </button>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                      isUser
                        ? 'ml-6 bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                        : 'mr-2 border border-[#1E1C19]/10 bg-[#FAF8F4]/85 text-[#181715] dark:border-[#DCD3C4]/12 dark:bg-[#141311]/90 dark:text-[#EDE8DF]'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] opacity-75">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {!isUser && <GeminiStoneLogo className="h-3 w-3" />}
                        <span>{isUser ? 'You' : 'CBSE AI Helper'}</span>
                      </span>
                      {msg.modelUsed && (
                        <span className="font-mono">{msg.modelUsed}</span>
                      )}
                    </div>

                    {msg.imageThumb && (
                      <img
                        src={msg.imageThumb}
                        alt="Attached handwritten study snap"
                        className="mb-2 max-h-32 rounded-xl border border-current/15 object-contain"
                      />
                    )}

                    <MarkdownText text={msg.text} inverted={isUser} />
                  </div>
                );
              })
            )}
            {loading && (
              <div className="inline-flex items-center gap-2 text-xs text-[#6B6254] dark:text-[#BFB4A0]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Analyzing & formatting clearly...</span>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-[#6B6254] dark:text-[#DCD3C4]">
              {errorMsg}
            </p>
          )}

          {/* Attached Photo Snap Preview */}
          {attachedPhoto && (
            <div className="glass-surface-subtle flex items-center justify-between gap-2.5 px-3 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={attachedPhoto.thumbUrl}
                  alt="Attached answer photo"
                  className="h-11 w-11 rounded-lg border border-[#1E1C19]/15 object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[#181715] dark:text-[#F5F1EA]">
                    Handwritten Photo Attached
                  </p>
                  <p className="font-mono text-[10px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                    {attachedPhoto.width}×{attachedPhoto.height} JPEG
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setAttachedPhoto(null);
                }}
                aria-label="Remove attached photo"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Composer Row: Photo Snap + Text Input + Send */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(input);
            }}
            className="space-y-1"
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('tap');
                  setSnapModalOpen(true);
                }}
                aria-label="Snap or upload answer photo"
                title="Snap Handwritten Answer"
                className="stone-btn-ghost min-h-[44px] min-w-[44px] px-3 shrink-0 cursor-pointer"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>

              <input
                type="text"
                maxLength={MAX_PROMPT_CHARS}
                value={input}
                onChange={(e) => {
                  soundEngine.play('key');
                  setInput(e.target.value.slice(0, MAX_PROMPT_CHARS));
                }}
                placeholder={currentModeConfig.placeholder}
                aria-label="AI Helper prompt"
                className="min-h-[44px] flex-1 rounded-xl border border-[#1E1C19]/15 bg-transparent px-3.5 py-2 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/18 dark:text-[#F3EFE7] dark:placeholder:text-[#847B6E] dark:focus:border-[#DCD3C4]"
              />

              <button
                type="submit"
                disabled={loading || (!input.trim() && !attachedPhoto)}
                aria-label="Send prompt"
                className="stone-btn-primary min-h-[44px] min-w-[44px] px-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>

            <div className="flex items-center justify-between px-1 font-mono text-[10px] text-[#7B7265] dark:text-[#9D9384] tabular-nums">
              <span>Saved locally · Photo Snap supported</span>
              <span>
                {input.length}/{MAX_PROMPT_CHARS}
              </span>
            </div>
          </form>
        </div>
      </div>

      <PhotoSnapModal
        isOpen={snapModalOpen}
        title="Snap Handwritten Work or Doubt"
        onClose={() => setSnapModalOpen(false)}
        onConfirm={(photo) => {
          setAttachedPhoto(photo);
          setSnapModalOpen(false);
        }}
      />
    </section>
  );
};
