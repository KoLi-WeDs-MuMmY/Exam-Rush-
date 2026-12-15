import React, { useEffect, useState } from 'react';
import {
  Check,
  Flame,
  MessageSquare,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { MentorAction, MentorPopupPayload } from '../types/study';
import { MENTOR_POPUP_EVENT } from '../utils/mentorEngine';
import { soundEngine } from '../utils/soundEngine';

interface MentorPopupHostProps {
  onApplyAction: (action: MentorAction) => void;
  onOpenMentorChat: () => void;
  onOpenTodayGoals: () => void;
}

export const MentorPopupHost: React.FC<MentorPopupHostProps> = ({
  onApplyAction,
  onOpenMentorChat,
  onOpenTodayGoals,
}) => {
  const [activePopup, setActivePopup] = useState<MentorPopupPayload | null>(null);
  const [appliedActionIds, setAppliedActionIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onPopup = (e: Event) => {
      const custom = e as CustomEvent<MentorPopupPayload>;
      if (custom.detail) {
        setActivePopup(custom.detail);
        setAppliedActionIds({});
        soundEngine.play(
          custom.detail.slamLevel === 'slam' || custom.detail.slamLevel === 'critical'
            ? 'error'
            : 'chime'
        );
      }
    };
    window.addEventListener(MENTOR_POPUP_EVENT, onPopup);
    return () => window.removeEventListener(MENTOR_POPUP_EVENT, onPopup);
  }, []);

  if (!activePopup) return null;

  const isSlam =
    activePopup.slamLevel === 'slam' || activePopup.slamLevel === 'critical';

  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-3.5 z-[65] w-[calc(100vw-1.75rem)] max-w-sm sm:bottom-6 sm:right-6"
    >
      <div
        className={`glass-surface p-4 shadow-2xl border ${
          isSlam
            ? 'border-rose-500/45 dark:border-rose-400/40'
            : 'border-[#1E1C19]/20 dark:border-[#DCD3C4]/25'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                isSlam
                  ? 'bg-rose-600 text-white dark:bg-rose-500'
                  : 'bg-[#181715] text-[#F6F3EC] dark:bg-[#DCD3C4] dark:text-[#0B0B0C]'
              }`}
            >
              {isSlam ? (
                <Flame className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6254] dark:text-[#BFB4A0]">
                {activePopup.source === 'custom_alarm'
                  ? 'Custom Study Reminder'
                  : isSlam
                  ? 'Coach Arjun · Wake-Up Call'
                  : 'Coach Arjun · Daily Check'}
              </p>
              <h3 className="font-display text-sm font-bold leading-snug text-[#181715] dark:text-[#F5F1EA]">
                {activePopup.headline}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setActivePopup(null);
            }}
            aria-label="Dismiss mentor popup"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#6B6254] hover:bg-[#1E1C19]/5 hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:bg-[#DCD3C4]/10 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-[#3F3A32] dark:text-[#D5CCC0]">
          {activePopup.message}
        </p>

        {/* Actionable Mentor Buttons */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {activePopup.actions?.slice(0, 2).map((act) => {
            const done = Boolean(appliedActionIds[act.id]);
            return (
              <button
                key={act.id}
                type="button"
                disabled={done}
                onClick={() => {
                  soundEngine.play('progress');
                  onApplyAction(act);
                  setAppliedActionIds((prev) => ({ ...prev, [act.id]: true }));
                }}
                className={`min-h-[34px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer ${
                  done ? 'stone-btn-ghost opacity-65' : 'stone-btn-primary'
                }`}
              >
                {done ? (
                  <Check className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{done ? 'Applied' : act.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setActivePopup(null);
              onOpenTodayGoals();
            }}
            className="stone-btn-ghost min-h-[34px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
          >
            <Play className="h-3 w-3" aria-hidden="true" />
            <span>Today’s Goals</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              setActivePopup(null);
              onOpenMentorChat();
            }}
            className="stone-btn-ghost min-h-[34px] px-2.5 py-1 text-[11px] whitespace-nowrap cursor-pointer"
          >
            <MessageSquare className="h-3 w-3" aria-hidden="true" />
            <span>Talk to Coach</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
