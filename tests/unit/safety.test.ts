import { describe, expect, it } from 'vitest';
import { buildPlan, type PlanInput } from '@/lib/ops/plan';
import { distanceKm, etaMinutes, freshness, leaveAdvice, googleLink, isPlace, osmEmbed, parseCoordinates, shouldSend, worthSharing } from '@/lib/live-van';
import { rideRules } from '@/lib/ride-agreement';
import { feeAmount, feeOwed, parseFee, studentFeeNote } from '@/lib/extra-day-fee';

const plan: PlanInput = {
  date: '2026-12-08',
  holiday: null,
  routes: [{ id: 'r1', name: 'Route One' }],
  students: [
    { id: 's1', full_name: 'Ali', route_id: 'r1', status: 'active' },
    { id: 's2', full_name: 'Bina', route_id: 'r1', status: 'active' },
    { id: 'x1', full_name: 'Extra One', route_id: 'r1', status: 'active' },
    { id: 'x2', full_name: 'Extra Two', route_id: 'r1', status: 'active' },
  ],
  scheduledIds: ['s1', 's2'],
  skippedIds: [],
  existing: [],
  coasters: [{ id: 'c1', coaster_number: 'EE-12', seat_capacity: 3, default_route_id: 'r1', maintenance_status: 'active' }],
  drivers: [{ id: 'd1', full_name: 'Driver One', phone: null, usual_vehicle_id: 'c1', active: true }],
};

describe('extra rides in the plan', () => {
  it('gives a free seat to the first student who asked', () => {
    const result = buildPlan({ ...plan, extraIds: ['x2', 'x1'] });
    expect(result.extrasGiven).toEqual(['x2']);
    expect(result.rows.map((row) => row.student_id).sort()).toEqual(['s1', 's2', 'x2']);
    expect(result.routes[0].extras).toBe(1);
  });

  it('never pushes out a regular rider', () => {
    const result = buildPlan({ ...plan, scheduledIds: ['s1', 's2'], coasters: [{ ...plan.coasters[0], seat_capacity: 2 }], extraIds: ['x1'] });
    expect(result.extrasGiven).toEqual([]);
    expect(result.rows).toHaveLength(2);
  });

  it('uses a seat freed by a "not riding" day', () => {
    const result = buildPlan({ ...plan, coasters: [{ ...plan.coasters[0], seat_capacity: 2 }], skippedIds: ['s2'], extraIds: ['x1'] });
    expect(result.extrasGiven).toEqual(['x1']);
  });

  it('ignores students already riding or not riding that day', () => {
    expect(buildPlan({ ...plan, extraIds: ['s1'] }).extrasGiven).toEqual([]);
    expect(buildPlan({ ...plan, skippedIds: ['x1'], extraIds: ['x1'] }).extrasGiven).toEqual([]);
  });
});

describe('live van', () => {
  const faizabad = { lat: 33.6638, lng: 73.0841 };
  const saddar = { lat: 33.5973, lng: 73.0479 };

  it('measures distance and a rough arrival time', () => {
    const km = distanceKm(faizabad, saddar);
    expect(km).toBeGreaterThan(8);
    expect(km).toBeLessThan(8.5);
    expect(etaMinutes(km)).toBe(30);
    expect(etaMinutes(km, 50)).toBe(18);
    expect(etaMinutes(0.01)).toBe(1);
  });

  it('says when to leave', () => {
    expect(leaveAdvice(6, 5)).toMatchObject({ title: 'Leave now', alert: true });
    expect(leaveAdvice(12, 5)).toMatchObject({ title: 'Get ready', text: 'About 12 min away. Leave in 5 min.' });
    expect(leaveAdvice(30, 5)).toMatchObject({ title: 'Van on the way', alert: false });
  });

  it('flags an old location', () => {
    const now = Date.parse('2026-12-04T07:10:00Z');
    expect(freshness('2026-12-04T07:09:40Z', now)).toEqual({ seconds: 20, stale: false, label: 'just now' });
    expect(freshness('2026-12-04T07:05:00Z', now)).toMatchObject({ stale: true, label: '5 min ago' });
  });

  it('builds free map links', () => {
    expect(googleLink(saddar)).toBe('https://www.google.com/maps/search/?api=1&query=33.59730%2C73.04790');
    expect(osmEmbed(saddar, faizabad)).toContain('bbox=73.04390,33.59330,73.08810,33.66780');
  });

  it('reads coordinates from text and map links', () => {
    expect(parseCoordinates('33.6844, 73.0479')).toEqual({ lat: 33.6844, lng: 73.0479 });
    expect(parseCoordinates('https://www.google.com/maps/place/x/@33.6844,73.0479,15z')).toEqual({ lat: 33.6844, lng: 73.0479 });
    expect(parseCoordinates('https://maps.google.com/?q=33.6,73.1')).toEqual({ lat: 33.6, lng: 73.1 });
    expect(parseCoordinates('Saddar')).toBeNull();
    expect(parseCoordinates('95, 73')).toBeNull();
  });

  it('sends a position only when it moved or time passed', () => {
    const last = { point: saddar, at: 0 };
    expect(shouldSend(null, saddar, 0)).toBe(true);
    expect(shouldSend(last, saddar, 10_000)).toBe(false);
    expect(shouldSend(last, faizabad, 10_000)).toBe(true);
    expect(shouldSend(last, saddar, 31_000)).toBe(true);
  });
});

describe('positions worth showing', () => {
  it('refuses a place no map can draw', () => {
    expect(isPlace({ lat: 33.6, lng: 73 })).toBe(true);
    for (const bad of [null, undefined, { lat: Number.NaN, lng: 73 }, { lat: 0, lng: 0 }, { lat: 91, lng: 73 }, { lat: 33, lng: 181 }]) expect(isPlace(bad)).toBe(false);
  });

  it('shares a rough reading only when there is nothing better, and a wild guess never', () => {
    expect(worthSharing(12, null, 0)).toBe(true);
    expect(worthSharing(null, 0, 1000)).toBe(true);
    expect(worthSharing(400, null, 0)).toBe(true);
    expect(worthSharing(400, 1000, 20_000)).toBe(false);
    expect(worthSharing(400, 1000, 61_000)).toBe(true);
    expect(worthSharing(5000, null, 0)).toBe(false);
  });
});

describe('ride agreement', () => {
  it('uses the office settings', () => {
    const rules = rideRules({ waitMinutes: 3, cutoff: '9:00 PM', graceDays: 4 });
    expect(rules[0].text).toContain('3 minutes');
    expect(rules[1].text).toContain('9:00 PM');
    expect(rules[3].text).toContain('4 days');
  });
});

describe('extra-day fees', () => {
  it('reads what staff type, empty meaning no fee', () => {
    expect(parseFee('')).toBeNull();
    expect(parseFee('  ')).toBeNull();
    expect(parseFee('500')).toBe(500);
    expect(parseFee('PKR 1,500')).toBe(1500);
    expect(parseFee('Rs. 250.50')).toBe(250.5);
    expect(parseFee('0')).toBe('invalid');
    expect(parseFee('-5')).toBe('invalid');
    expect(parseFee('abc')).toBe('invalid');
    expect(parseFee('200000')).toBe('invalid');
  });

  it('accepts numeric strings from the database', () => {
    expect(feeAmount({ fee: '500.00' })).toBe(500);
    expect(feeAmount({ fee: null })).toBeNull();
    expect(feeAmount({})).toBeNull();
  });

  it('tells the student about their fee only when there is one', () => {
    expect(studentFeeNote({ status: 'given', fee: null })).toBeNull();
    expect(studentFeeNote({ status: 'waiting', fee: 300 })?.text).toBe('Fee PKR 300 if you get the seat');
    expect(studentFeeNote({ status: 'given', fee: '500.00' })).toEqual({ tone: 'gold', text: 'Fee PKR 500. Please pay the office.' });
    expect(studentFeeNote({ status: 'given', fee: 500, fee_paid_at: '2026-12-04T10:00:00Z' })).toEqual({ tone: 'good', text: 'Fee PKR 500 paid' });
    expect(studentFeeNote({ status: 'declined', fee: 500 })).toBeNull();
  });

  it('owes a fee only for a given, unpaid day', () => {
    expect(feeOwed({ status: 'given', fee: 500 })).toBe(true);
    expect(feeOwed({ status: 'given', fee: 500, fee_paid_at: '2026-12-04T10:00:00Z' })).toBe(false);
    expect(feeOwed({ status: 'waiting', fee: 500 })).toBe(false);
    expect(feeOwed({ status: 'given', fee: null })).toBe(false);
  });
});
