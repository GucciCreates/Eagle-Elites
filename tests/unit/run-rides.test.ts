import { describe, expect, it } from 'vitest';
import { activeRide, rateableRide, runLive, toRunRides, type RunEvent, type RunRide, type RunRideRow } from '@/lib/student/run-rides';
import { rideMessage } from '@/lib/whatsapp/run-message';

const ride = (patch: Partial<RunRide> & { leg: RunRide['leg'] }): RunRide => ({
  id: patch.leg, status: 'booked', confirmed: false, campusId: 'nust', stopId: 'p1', stop: 'G-11', time: patch.leg === 'morning' ? '07:10:00' : '15:30:00', arrivedAt: null, droppedAt: null,
  trip: { id: `t-${patch.leg}`, vehicle: 'EE-12', driverId: 'd1', driverName: 'Imran', driverPhone: null, started: false, finished: false }, ...patch,
});
const on = (item: RunRide, state: { started?: boolean; finished?: boolean }) => ({ ...item, trip: { ...item.trip!, ...state } });
const event = (leg: RunRide['leg'], kind: RunEvent['kind'], at: string, route: string | null = null): RunEvent => ({ trip_id: `t-${leg}`, route_id: route, leg, kind, problem_type: null, created_at: at, resolved_at: null });

describe('a student’s rides on runs', () => {
  it('the morning ends at their own campus, not the van’s last one', () => {
    const boarded = on(ride({ leg: 'morning', status: 'boarded' }), { started: true });
    const first = event('morning', 'campus', '1', 'air');
    expect(runLive(boarded, [first]).stage).toBe('onboard');
    expect(runLive(boarded, [first, event('morning', 'campus', '2', 'nust')]).stage).toBe('done');
  });

  it('the return goes: coming, at the gate, on board, home', () => {
    const back = on(ride({ leg: 'evening' }), { started: true });
    expect(runLive(ride({ leg: 'evening' }), []).stage).toBe('waiting');
    expect(runLive(back, []).text).toBe('Van is coming to your campus');
    expect(runLive({ ...back, arrivedAt: 'x' }, []).text).toBe('Van is at your gate');
    expect(runLive(back, [event('evening', 'campus', '1', 'nust')]).text).toBe('Van has left your campus');
    expect(runLive({ ...back, status: 'boarded' }, []).text).toBe('You’re on board');
    expect(runLive({ ...back, status: 'boarded', droppedAt: 'x' }, []).stage).toBe('done');
  });

  it('another trip’s updates never show', () => {
    expect(runLive(ride({ leg: 'morning' }), [{ ...event('morning', 'arriving', '1'), trip_id: 'other' }]).stage).toBe('waiting');
  });

  it('shows the morning first, then the return once the morning is over', () => {
    const [out, back] = [ride({ leg: 'morning' }), ride({ leg: 'evening' })];
    const leg = (rides: RunRide[], now: string, events: RunEvent[] = []) => activeRide(rides, events, now)?.leg;
    expect(leg([out, back], '07:00')).toBe('morning');
    expect(leg([out, back], '09:30')).toBe('evening');
    expect(leg([on(out, { started: true }), back], '09:30')).toBe('morning');
    expect(leg([{ ...out, status: 'missed' }, back], '07:30')).toBe('evening');
    expect(leg([{ ...out, time: '13:20:00' }, back], '13:00')).toBe('morning');
    expect(leg([back], '07:00')).toBe('evening');
    expect(activeRide([], [], '07:00')).toBeNull();
  });

  it('asks for a rating only after a ride they were on', () => {
    const out = on(ride({ leg: 'morning', status: 'boarded' }), { finished: true });
    const back = on(ride({ leg: 'evening', status: 'missed' }), { finished: true });
    expect(rateableRide([out, back], [], [])).toBe('morning');
    expect(rateableRide([out, back], [], ['morning'])).toBeNull();
  });

  it('reads a ride with no van yet', () => {
    const row: RunRideRow = { id: 'r', leg: 'morning', status: 'booked', seat_confirmed: false, route_id: null, pickup_point_id: null, stop_name: 'G-11', stop_time: '07:10:00', van_arrived_at: null, dropped_at: null, run_trips: null };
    expect(toRunRides([row])[0]).toMatchObject({ stop: 'G-11', trip: null });
    expect(runLive(toRunRides([row])[0], []).stage).toBe('waiting');
  });
});

describe('the WhatsApp about tomorrow’s rides', () => {
  const out = { leg: 'morning' as const, time: '07:10:00', van: 'EE-12', driver: 'Imran', contact: '0300' };
  it('puts both rides in one message, naming the return apart only when it differs', () => {
    expect(rideMessage('Ali', 'Mon, 14 Dec', [out, { ...out, leg: 'evening', time: '15:30:00' }])).toEqual(['Ali', 'Mon, 14 Dec (pickup 7:10 AM, return 3:30 PM)', 'EE-12', 'Imran', '0300']);
    expect(rideMessage(null, 'Mon, 14 Dec', [out, { leg: 'evening', time: '15:30:00', van: 'EE-07', driver: 'Saleem', contact: '0311' }]).slice(0, 4)).toEqual(['Student', 'Mon, 14 Dec (pickup 7:10 AM, return 3:30 PM)', 'EE-12 (return EE-07)', 'Imran (return Saleem)']);
    expect(rideMessage('Ali', 'Mon, 14 Dec', [{ ...out, driver: null }])).toEqual(['Ali', 'Mon, 14 Dec (pickup 7:10 AM)', 'EE-12', '-', '0300']);
  });
});
