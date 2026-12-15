/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';

function format12HourClock(date: Date): string {
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const hh = String(hours12).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} ${period}`;
}

export const LiveClockSync: React.FC = () => {
  const { isDateSyncedToToday, syncDateToToday } = useStudyStore();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    window.addEventListener('focus', updateClock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', updateClock);
    };
  }, []);

  const timeString = format12HourClock(now);
  const dateString = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="flex items-center gap-2 sm:gap-2.5 rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/80 px-2.5 py-1 text-[11px] sm:text-xs text-[#181715] shadow-xs backdrop-blur-md dark:border-[#DCD3C4]/14 dark:bg-[#0B0B0C]/80 dark:text-[#EDE8DF]">
      <div className="flex items-center gap-1.5 font-medium whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 text-[#8E8473] shrink-0" aria-hidden="true" />
        <span className="tabular-nums font-mono font-semibold">{timeString}</span>
      </div>

      <div className="hidden sm:flex items-center gap-1.5 border-l border-[#1E1C19]/12 pl-2.5 dark:border-[#DCD3C4]/14 whitespace-nowrap">
        <Calendar className="h-3.5 w-3.5 text-[#8E8473] shrink-0" aria-hidden="true" />
        <span>{dateString}</span>
      </div>

      {isDateSyncedToToday ? (
        <div
          title="App schedule is synced to today's real date"
          className="hidden md:flex items-center gap-1 border-l border-[#1E1C19]/12 pl-2.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 dark:border-[#DCD3C4]/14 whitespace-nowrap"
        >
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Live Today</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={syncDateToToday}
          title="Schedule is previewing another date. Click to sync back to today."
          className="flex items-center gap-1 border-l border-[#1E1C19]/12 pl-2 text-[10px] font-semibold text-amber-700 hover:text-amber-900 dark:border-[#DCD3C4]/14 dark:text-amber-300 dark:hover:text-amber-200 cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Sync Today</span>
        </button>
      )}
    </div>
  );
};
