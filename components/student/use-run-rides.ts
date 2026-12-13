'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RUN_RIDE_COLUMNS, toRunRides, type RunEvent, type RunRide, type RunRideRow } from '@/lib/student/run-rides';

/**
 * Today's rides on the office's runs, kept fresh while the page is open:
 * every 20 seconds with a van on the road, every 30 otherwise. Empty when the
 * rider has none (or before the database update), so the older list is used.
 */
export function useRunRides({ supabase, studentId, today }: { supabase: SupabaseClient; studentId: string | null; today: string }) {
  const [rides, setRides] = useState<RunRide[]>([]);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [off, setOff] = useState(false);

  const load = useCallback(async () => {
    if (!studentId) return;
    const { data, error } = await supabase.from('run_riders').select(RUN_RIDE_COLUMNS).eq('student_id', studentId).eq('run_date', today).order('leg', { ascending: false });
    if (error) {
      // No such table yet: stop asking. A dropped connection keeps what's shown.
      if (/does not exist|schema cache|could not find/i.test(error.message)) setOff(true);
      return;
    }
    const list = toRunRides((data ?? []) as unknown as RunRideRow[]);
    const trips = list.flatMap((ride) => (ride.trip ? [ride.trip.id] : []));
    if (trips.length) {
      const result = await supabase.from('trip_events').select('trip_id, route_id, leg, kind, problem_type, created_at, resolved_at').in('trip_id', trips).order('created_at');
      if (result.data) setEvents(result.data as RunEvent[]);
    }
    setRides(list);
  }, [studentId, supabase, today]);

  const moving = rides.some((ride) => ride.trip?.started && !ride.trip.finished);
  useEffect(() => {
    if (!studentId || off) return;
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const first = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, moving ? 20_000 : 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, moving, off, studentId]);

  return { rides, events, reload: load };
}
