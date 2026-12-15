import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Coffee,
  Flame,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SUBJECT_MAP } from '../data/curriculum';
import {
  CustomMentorNotification,
  DailyAuditRecord,
  MentorAction,
  MentorChatMessage,
} from '../types/study';
import {
  callMentorApi,
  dispatchMentorPopup,
  loadCustomNotifications,
  loadDailyAudit,
  loadMentorChat,
  MENTOR_UPDATED_EVENT,
  MentorSnapshot,
  requestMentorNotificationPermission,
  saveCustomNotifications,
  saveDailyAudit,
  saveMentorChat,
  sendBrowserOrSwNotification,
} from '../utils/mentorEngine';
import { soundEngine } from '../utils/soundEngine';
import { MarkdownText } from './MarkdownText';

interface AiMentorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: MentorSnapshot;
  onApplyAction: (action: MentorAction) => void;
  onRunDailyCheckNow: () => Promise<void>;
  runningDailyAudit: boolean;
}

const QUICK_PROMPTS = [
  'Check my progress today and call out what I’m avoiding.',
  'I’m short on time today — rebuild today + tomorrow with balanced blocks and 15m breaks.',
  'Replace my next 3 days with focused Maths & Science PYQ sprints and attach videos.',
  'Set a custom reminder at 20:00 to finish my pending block.',
];

export const AiMentorDrawer: React.FC<AiMentorDrawerProps> = ({
  isOpen,
  onClose,
  snapshot,
  onApplyAction,
  onRunDailyCheckNow,
  runningDailyAudit,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'chat' | 'alerts'>('chat');
  const [messages, setMessages] = useState<MentorChatMessage[]>(() => loadMentorChat());
  const [notifications, setNotifications] = useState<CustomMentorNotification[]>(() =>
    loadCustomNotifications()
  );
  const [dailyAudit, setDailyAudit] = useState<DailyAuditRecord | null>(() =>
    loadDailyAudit()
  );
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [appliedActionIds, setAppliedActionIds] = useState<Record<string, boolean>>({});
  const [confirmPendingActionId, setConfirmPendingActionId] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  // New custom notification fields
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newTime, setNewTime] = useState('19:30');
  const [newRepeat, setNewRepeat] = useState(true);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => {
      setMessages(loadMentorChat());
      setNotifications(loadCustomNotifications());
      setDailyAudit(loadDailyAudit());
    };
    window.addEventListener(MENTOR_UPDATED_EVENT, sync);
    return () => window.removeEventListener(MENTOR_UPDATED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (isOpen && activeSubTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, activeSubTab, messages.length]);

  if (!isOpen) return null;

  const handleSendChat = async (overrideText?: string) => {
    const msgText = (overrideText ?? inputText).trim();
    if (!msgText || sending) return;

    soundEngine.play('tap');
    setChatError(null);
    if (!overrideText) setInputText('');

    const userMsg: MentorChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: msgText,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    saveMentorChat(nextMessages);
    setSending(true);

    try {
      const historyPayload = nextMessages.slice(-12).map((m) => {
        if (m.role === 'mentor' && m.actions && m.actions.length > 0) {
          const actionSummary = m.actions
            .map((a) => `${a.label} (${appliedActionIds[a.id] || a.applied ? 'APPLIED' : 'pending'})`)
            .join('; ');
          return {
            role: m.role,
            text: `${m.text}\n[Actions offered: ${actionSummary}]`,
          };
        }
        return {
          role: m.role,
          text: m.text,
        };
      });

      const res = await callMentorApi({
        mode: 'chat',
        snapshot,
        userMessage: msgText,
        history: historyPayload,
      });

      const mentorMsg: MentorChatMessage = {
        id: `m-${Date.now()}`,
        role: 'mentor',
        text: res.reply,
        createdAt: new Date().toISOString(),
        slamLevel: res.slamLevel,
        modelUsed: res.modelUsed,
        actions: res.actions,
      };
      const updated = [...nextMessages, mentorMsg];
      setMessages(updated);
      saveMentorChat(updated);
      soundEngine.play(
        res.slamLevel === 'slam' || res.slamLevel === 'critical' ? 'error' : 'progress'
      );
    } catch (err) {
      soundEngine.play('error');
      setChatError(err instanceof Error ? err.message : 'Unable to reach Coach Arjun.');
    } finally {
      setSending(false);
    }
  };

  const handleEnableBrowserNotif = async () => {
    soundEngine.play('tap');
    const perm = await requestMentorNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      soundEngine.play('progress');
      await sendBrowserOrSwNotification(
        'Coach Arjun Active',
        'Daily checks and custom study alarms are now enabled — even in background.',
        'mentor-enabled'
      );
    }
  };

  const handleAddCustomNotification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newTime) return;
    soundEngine.play('progress');
    const item: CustomMentorNotification = {
      id: `custom-${Date.now()}`,
      title: newTitle.trim().slice(0, 70),
      body:
        newBody.trim().slice(0, 160) ||
        'Time to lock in your study block. No excuses.',
      timeHHMM: newTime,
      repeatDaily: newRepeat,
      enabled: true,
      createdBy: 'user',
    };
    const next = [item, ...notifications];
    setNotifications(next);
    saveCustomNotifications(next);
    setNewTitle('');
    setNewBody('');
  };

  const toggleNotifEnabled = (id: string) => {
    soundEngine.play('tap');
    const next = notifications.map((n) =>
      n.id === id ? { ...n, enabled: !n.enabled } : n
    );
    setNotifications(next);
    saveCustomNotifications(next);
  };

  const deleteNotif = (id: string) => {
    soundEngine.play('tap');
    const next = notifications.filter((n) => n.id !== id);
    setNotifications(next);
    saveCustomNotifications(next);
  };

  const testNotif = async (n: CustomMentorNotification) => {
    soundEngine.play('chime');
    dispatchMentorPopup({
      id: `test-${Date.now()}`,
      headline: n.title,
      message: n.body,
      slamLevel: 'nudge',
      createdAt: new Date().toISOString(),
      source: 'custom_alarm',
    });
    await sendBrowserOrSwNotification(n.title, n.body, `test-${n.id}`);
  };

  const handleApplyAndMark = (msgId: string, act: MentorAction) => {
    soundEngine.play('progress');
    onApplyAction(act);
    setAppliedActionIds((prev) => ({ ...prev, [act.id]: true }));
    setMessages((prev) => {
      const updated = prev.map((m) =>
        m.id === msgId && m.actions
          ? {
              ...m,
              actions: m.actions.map((a) =>
                a.id === act.id ? { ...a, applied: true } : a
              ),
            }
          : m
      );
      saveMentorChat(updated);
      return updated;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Board Mentor Coach Arjun"
      className="fixed inset-0 z-[72] flex justify-end bg-black/60 backdrop-blur-xs"
    >
      <div className="glass-surface flex h-full w-full max-w-lg flex-col rounded-none border-l border-[#1E1C19]/15 dark:border-[#DCD3C4]/15">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#1E1C19]/12 px-4 py-3.5 dark:border-[#DCD3C4]/14 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]">
                Coach Arjun · AI Mentor
              </h2>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
              {snapshot.todayCompletedCount}/{snapshot.todayTotalCount} today ·{' '}
              {snapshot.focusMinutesToday}m focus · {snapshot.overdueCount} overdue
              {snapshot.activeChapterName ? ` · Viewing ${snapshot.activeChapterName}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              onClose();
            }}
            aria-label="Close AI Mentor"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#6B6254] hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Sub-Tabs + Quick Daily Check Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E1C19]/10 px-4 py-2.5 dark:border-[#DCD3C4]/12 sm:px-5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setActiveSubTab('chat');
              }}
              className={`min-h-[36px] px-3 text-xs whitespace-nowrap cursor-pointer ${
                activeSubTab === 'chat' ? 'stone-btn-primary' : 'stone-btn-ghost'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Talk &amp; Adjust Plan</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.play('tap');
                setActiveSubTab('alerts');
              }}
              className={`min-h-[36px] px-3 text-xs whitespace-nowrap cursor-pointer ${
                activeSubTab === 'alerts' ? 'stone-btn-primary' : 'stone-btn-ghost'
              }`}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Daily Check &amp; Alarms</span>
            </button>
          </div>

          <button
            type="button"
            disabled={runningDailyAudit}
            onClick={() => void onRunDailyCheckNow()}
            className="stone-btn-ghost min-h-[36px] px-2.5 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            {runningDailyAudit ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{runningDailyAudit ? 'Checking...' : 'Check Today'}</span>
          </button>
        </div>

        {/* TAB 1: COACH CHAT + SCHEDULE ACTION CARDS */}
        {activeSubTab === 'chat' ? (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 sm:px-5">
              {messages.length === 0 && (
                <div className="glass-surface-subtle p-4 space-y-3">
                  <p className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                    Tough-Love Board Coach Ready
                  </p>
                  <p className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                    I check your progress every day, call out skipped blocks, and can directly adjust your <strong>Today’s Goals</strong>, shift your <strong>Weekly Roadmap</strong>, or schedule custom alarms.
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleSendChat(q)}
                        className="rounded-xl border border-[#1E1C19]/12 bg-[#FAF8F4]/80 px-3 py-2 text-left text-xs leading-snug text-[#181715] transition-colors hover:border-[#181715]/30 dark:border-[#DCD3C4]/14 dark:bg-[#141416] dark:text-[#F3EFE7] cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isSlam =
                  !isUser &&
                  (msg.slamLevel === 'slam' || msg.slamLevel === 'critical');

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-[#181715] text-[13px] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
                          : isSlam
                          ? 'border border-rose-500/35 bg-rose-500/10 text-[13px] text-[#181715] dark:text-[#F5F1EA]'
                          : 'border border-[#1E1C19]/12 bg-[#FAF8F4]/95 text-[13px] text-[#181715] dark:border-[#DCD3C4]/14 dark:bg-[#141416] dark:text-[#F5F1EA]'
                      }`}
                    >
                      <MarkdownText text={msg.text} inverted={isUser} />
                      {!isUser && msg.modelUsed && (
                        <p className="mt-2 font-mono text-[10px] text-[#6B6254] dark:text-[#9D9384]">
                          {msg.modelUsed} · 12-turn context
                        </p>
                      )}
                    </div>

                    {!isUser && msg.actions && msg.actions.length > 0 && (
                      <div className="mt-2 w-full max-w-[92%] space-y-2">
                        {msg.actions.map((act) => {
                          const applied = Boolean(appliedActionIds[act.id] || act.applied);
                          const isDestructive =
                            Boolean(act.requiresConfirm) ||
                            act.type === 'delete_blocks' ||
                            act.type === 'delete_date_schedule' ||
                            act.type === 'replace_multi_day_schedule';
                          const awaitingConfirm = confirmPendingActionId === act.id;
                          const affectedDatesList = Array.from(
                            new Set([
                              ...(act.targetDates ?? []),
                              ...(act.targetDate ? [act.targetDate] : []),
                              ...((act.plannedBlocks ?? [])
                                .map((pb) => pb.date)
                                .filter((d): d is string => Boolean(d))),
                            ])
                          );

                          return (
                            <div
                              key={act.id}
                              className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-2 ${
                                isDestructive && !applied
                                  ? 'border-amber-500/35 bg-amber-500/8 dark:border-amber-400/30 dark:bg-amber-950/20'
                                  : 'border-[#1E1C19]/12 bg-[#FAF8F4]/80 dark:border-[#DCD3C4]/14 dark:bg-[#141416]/90'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="font-display text-[13px] font-bold text-[#181715] dark:text-[#F5F1EA]">
                                    {act.label}
                                  </p>
                                  {act.reason && (
                                    <p className="mt-0.5 text-[11px] leading-snug text-[#6B6254] dark:text-[#9D9384]">
                                      {act.reason}
                                    </p>
                                  )}
                                  {isDestructive && !applied && (
                                    <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>
                                        Affects:{' '}
                                        {act.dateRangeStart && act.dateRangeEnd
                                          ? `${act.dateRangeStart} to ${act.dateRangeEnd}`
                                          : affectedDatesList.length > 0
                                          ? affectedDatesList.join(', ')
                                          : act.blockIds?.length
                                          ? `${act.blockIds.length} block(s)`
                                          : 'selected schedule'}{' '}
                                        (Undo available after applying)
                                      </span>
                                    </p>
                                  )}
                                </div>

                                {applied ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="stone-btn-ghost min-h-[36px] px-3 py-1 text-[11px] whitespace-nowrap shrink-0 opacity-65"
                                  >
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    <span>Applied</span>
                                  </button>
                                ) : awaitingConfirm ? (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.play('tap');
                                        setConfirmPendingActionId(null);
                                      }}
                                      className="stone-btn-ghost min-h-[34px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmPendingActionId(null);
                                        handleApplyAndMark(msg.id, act);
                                      }}
                                      className="min-h-[34px] rounded-xl bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
                                    >
                                      Confirm &amp; Apply
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isDestructive) {
                                        soundEngine.play('tap');
                                        setConfirmPendingActionId(act.id);
                                      } else {
                                        handleApplyAndMark(msg.id, act);
                                      }
                                    }}
                                    className="stone-btn-primary min-h-[36px] px-3 py-1 text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                                    <span>{isDestructive ? 'Review & Confirm' : 'Apply'}</span>
                                  </button>
                                )}
                              </div>

                              {act.plannedBlocks && act.plannedBlocks.length > 0 && (
                                <ul className="space-y-1.5 border-t border-[#1E1C19]/10 pt-2 text-[11px] text-[#4B453B] dark:border-[#DCD3C4]/12 dark:text-[#CEC5B6]">
                                  {act.plannedBlocks.map((pb, pIdx) => {
                                    const nextSameDay =
                                      act.plannedBlocks![pIdx + 1] &&
                                      (act.plannedBlocks![pIdx + 1].date || act.targetDate) ===
                                        (pb.date || act.targetDate);
                                    const breakMin = pb.breakAfterMinutes ?? 15;
                                    return (
                                      <React.Fragment key={pIdx}>
                                        <li className="rounded-lg bg-[#181715]/[0.03] px-2.5 py-1.5 dark:bg-white/[0.03]">
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <span className="font-medium text-[#181715] dark:text-[#F3EFE7]">
                                              {SUBJECT_MAP[pb.subjectId]?.name ?? pb.subjectId} ·{' '}
                                              <strong>{pb.title}</strong>
                                              {pb.stageLabel ? ` (${pb.stageLabel})` : ''}
                                            </span>
                                            <span className="font-mono text-[10px] text-[#6B6254] dark:text-[#9D9384] tabular-nums">
                                              {pb.date || act.targetDate || snapshot.activeDate} ·{' '}
                                              {pb.timeSlot || 'Auto slot'} · {pb.durationMinutes}m
                                            </span>
                                          </div>
                                          {(pb.videoSliceLabel || pb.targetOutput) && (
                                            <p className="mt-0.5 text-[10px] leading-snug text-[#5C5447] dark:text-[#BFB4A0]">
                                              {pb.videoSliceLabel ? `${pb.videoSliceLabel} — ` : ''}
                                              {pb.targetOutput || ''}
                                            </p>
                                          )}
                                        </li>
                                        {nextSameDay && (
                                          <li className="flex items-center gap-1.5 px-2 text-[10px] font-mono text-[#6B6254] dark:text-[#9D9384]">
                                            <Coffee className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            <span>{breakMin}m Reset Break before next session</span>
                                          </li>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-[#6B6254] dark:text-[#9D9384]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Coach Arjun is inspecting your schedule...</span>
                </div>
              )}

              {chatError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {chatError}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="border-t border-[#1E1C19]/12 p-3 dark:border-[#DCD3C4]/14 sm:p-4"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  maxLength={500}
                  placeholder="Ask Coach or adjust Today's Goal / Roadmap..."
                  className="min-h-[42px] flex-1 rounded-xl border border-[#1E1C19]/15 bg-transparent px-3.5 py-2 text-xs text-[#181715] placeholder:text-[#7B7265] focus:border-[#181715] focus:outline-none dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7]"
                />
                <button
                  type="submit"
                  disabled={sending || !inputText.trim()}
                  aria-label="Send message to AI Mentor"
                  className="stone-btn-primary min-h-[42px] px-3.5 text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          /* TAB 2: DAILY AUDIT & CUSTOM NOTIFICATIONS */
          <div className="flex-1 overflow-y-auto p-4 space-y-4 sm:p-5">
            {/* Daily Audit Verdict */}
            <section className="glass-surface-subtle p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[#181715] dark:text-[#DCD3C4]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                    Automated Daily Check
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={runningDailyAudit}
                  onClick={() => void onRunDailyCheckNow()}
                  className="stone-btn-primary min-h-[34px] px-3 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-55"
                >
                  {runningDailyAudit ? 'Checking...' : 'Run Check Now'}
                </button>
              </div>

              {dailyAudit ? (
                <div className="text-xs leading-relaxed text-[#4B453B] dark:text-[#CEC5B6]">
                  <p className="font-semibold text-[#181715] dark:text-[#F5F1EA]">
                    {dailyAudit.headline}
                  </p>
                  <p className="mt-1">{dailyAudit.summary}</p>
                  <p className="mt-1.5 font-mono text-[10px] text-[#6B6254] dark:text-[#9D9384]">
                    Last checked: {new Date(dailyAudit.checkedAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#6B6254] dark:text-[#9D9384]">
                  No daily check logged yet today. Tap <strong>Run Check Now</strong> for an instant roast &amp; action plan.
                </p>
              )}
            </section>

            {/* Browser / Background Notification Permission */}
            <section className="glass-surface-subtle p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                    Browser &amp; Background Popups
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6B6254] dark:text-[#9D9384]">
                    Status: <strong className="uppercase">{notifPerm}</strong> · Alerts fire on screen and via Service Worker when permitted.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserNotif()}
                  className="stone-btn-ghost min-h-[38px] px-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{notifPerm === 'granted' ? 'Send Test Alert' : 'Enable Alerts'}</span>
                </button>
              </div>
            </section>

            {/* Add Custom Notification */}
            <section className="glass-surface-subtle p-4 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#181715] dark:text-[#F5F1EA]">
                Add Custom Study Notification
              </h3>
              <form onSubmit={handleAddCustomNotification} className="space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Reminder title (e.g. Science PYQ Sprint)"
                    maxLength={70}
                    className="min-h-[38px] flex-1 rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 text-xs text-[#181715] dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7]"
                  />
                  <input
                    type="time"
                    required
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 font-mono text-xs text-[#181715] dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7]"
                  />
                </div>
                <input
                  type="text"
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Custom message (optional)"
                  maxLength={160}
                  className="min-h-[38px] w-full rounded-xl border border-[#1E1C19]/15 bg-transparent px-3 text-xs text-[#181715] dark:border-[#DCD3C4]/20 dark:text-[#F3EFE7]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-[#4B453B] dark:text-[#CEC5B6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRepeat}
                      onChange={(e) => setNewRepeat(e.target.checked)}
                      className="h-4 w-4 rounded"
                    />
                    <span>Repeat daily</span>
                  </label>
                  <button
                    type="submit"
                    className="stone-btn-primary min-h-[38px] px-3.5 text-xs whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Alarm</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Scheduled Custom Notifications */}
            <section className="space-y-2">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                Active Alarms ({notifications.length})
              </h3>
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="glass-surface-subtle flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#181715] dark:text-[#F5F1EA] tabular-nums">
                        {n.timeHHMM}
                      </span>
                      <span className="text-xs font-semibold text-[#181715] dark:text-[#F5F1EA]">
                        {n.title}
                      </span>
                      <span className="text-[10px] text-[#6B6254] dark:text-[#9D9384]">
                        {n.repeatDaily ? 'Daily' : 'Once'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#5C5447] dark:text-[#BFB4A0]">
                      {n.body}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void testNotif(n)}
                      className="stone-btn-ghost min-h-[32px] px-2.5 text-[11px] cursor-pointer"
                    >
                      Test
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleNotifEnabled(n.id)}
                      className={`min-h-[32px] px-2.5 text-[11px] cursor-pointer ${
                        n.enabled ? 'stone-btn-primary' : 'stone-btn-ghost'
                      }`}
                    >
                      {n.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNotif(n.id)}
                      aria-label={`Delete ${n.title}`}
                      className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#6B6254] hover:text-rose-600 dark:text-[#9D9384] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
