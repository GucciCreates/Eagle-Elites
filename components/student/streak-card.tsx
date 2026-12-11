'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { CLEAN_MONTH_MAX_STRIKES, countedPoints, formatPoints, type Strike } from '@/lib/punctuality';
import { monthProgress, rideStreak, type RideDay } from '@/lib/student/streak';
import { monthLabel } from '@/lib/student/trip-live';

type Data = { streak: number; points: number };

const DEMO: Data = { streak: 18, points: 0 };
const R = 34;
const C = 2 * Math.PI * R;

/**
 * The good side of the record: clean rides in a row, and a ring that fills
 * as the month goes by while it stays clean (under 3 strikes).
 */
export default function StreakCard({ supabase, demo, studentId }: { supabase: SupabaseClient; demo: boolean; studentId: string }) {
  const [data, setData] = useState<Data | null>(demo ? DEMO : null);
  const today = getPakistanDate();

  useEffect(() => {
    if (demo) return;
    const since = addDays(today, -120);
    void Promise.all([
      supabase.from('daily_assignments').select('assignment_date, attendance_status').eq('student_id', studentId).gte('assignment_date', since).lte('assignment_date', today).limit(400),
      supabase.from('student_strikes').select('strike_date, points, status').eq('student_id', studentId).gte('strike_date', since),
    ]).then(([rides, strikes]) => {
      if (rides.error || strikes.error) return;
      const days: RideDay[] = (rides.data ?? []).map((row) => ({ date: row.assignment_date as string, status: (row.attendance_status ?? null) as RideDay['status'] }));
      const list = (strikes.data ?? []) as Pick<Strike, 'strike_date' | 'points' | 'status'>[];
      const month = today.slice(0, 7);
      setData({
        streak: rideStreak(days, list, today),
        points: list.filter((row) => row.strike_date.startsWith(month)).reduce((sum, row) => sum + countedPoints(row), 0),
      });
    });
  }, [demo, studentId, supabase, today]);

  if (!data) return null;
  const month = monthProgress(today);
  const lost = data.points >= CLEAN_MONTH_MAX_STRIKES;
  const name = monthLabel(today).split(' ')[0];
  const ring = lost ? '#fca5a5' : 'var(--st-gold)';

  return (
    <section aria-labelledby="streak-title" className="st-card st-rise p-5 sm:p-6">
      <h2 id="streak-title" className="sr-only">
        My streak
      </h2>
      <div className="flex items-center gap-5">
        <div className="relative h-[84px] w-[84px] shrink-0">
          <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" role="img" aria-label={`${name}: day ${month.day} of ${month.days}, ${lost ? 'not clean' : 'clean so far'}`}>
            <circle cx="42" cy="42" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
            <circle
              cx="42"
              cy="42"
              r={R}
              fill="none"
              stroke={ring}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - month.fraction)}
              className="st-ring"
            />
          </svg>
          <div aria-hidden="true" className="absolute inset-0 grid place-content-center text-center leading-none">
            <span className="text-xl font-extrabold tabular-nums">{month.left}</span>
            <span className="mt-1 text-[10px] font-semibold text-[var(--st-muted)]">{month.left === 1 ? 'day left' : 'days left'}</span>
          </div>
        </div>
        <div className="min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="text-[40px] font-extrabold leading-none tracking-[-0.03em] text-[var(--st-gold-text)]">{data.streak}</span>
            <span className="text-[15px] font-semibold text-zinc-200">{data.streak === 1 ? 'clean ride' : 'clean rides'} in a row</span>
          </p>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-[var(--st-muted)]">
            <Icon name="check" size={15} className={`mt-0.5 shrink-0 ${lost ? 'text-[var(--st-bad-text)]' : 'text-[var(--st-good-text)]'}`} />
            <span>
              {lost
                ? `${name} isn't clean this time. A fresh start on the 1st.`
                : `${name} is clean so far${data.points > 0 ? ` · ${formatPoints(data.points)} of ${CLEAN_MONTH_MAX_STRIKES} strikes` : ''}.`}
            </span>
          </p>
        </div>
      </div>
      {data.streak === 0 && !lost && <p className="mt-3 text-sm text-zinc-300">Be at your stop on time and your streak starts with the next ride.</p>}
    </section>
  );
}
