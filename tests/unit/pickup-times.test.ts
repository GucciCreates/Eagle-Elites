import { describe, expect, it } from 'vitest';
import { institutionForRoute, pickupTimesByRoute } from '@/lib/public/pickup-times';

const groups = [
  { id: 'g-air', university: 'Air University' },
  { id: 'g-air2', university: 'Air University' },
  { id: 'g-fast', university: 'FAST-NUCES' },
  { id: 'g-nust', university: 'NUST' },
];

describe('institutionForRoute', () => {
  it('finds the institution in a route name, ignoring dashes and spaces', () => {
    const names = ['Air University', 'FAST-NUCES', 'NUST'];
    expect(institutionForRoute('Air University South (H-11 Campus)', names)).toBe('Air University');
    expect(institutionForRoute('FAST NUCES (H-11)', names)).toBe('FAST-NUCES');
    expect(institutionForRoute('NUST University (H-12)', names)).toBe('NUST');
    expect(institutionForRoute('Bahria University (E-9)', names)).toBeNull();
  });

  it('prefers the longest match', () => {
    expect(institutionForRoute('Air University (E-9)', ['Air', 'Air University'])).toBe('Air University');
  });
});

describe('pickupTimesByRoute', () => {
  const routes = [
    { id: 'air', name: 'Air University (E-9 Campus)' },
    { id: 'fast', name: 'FAST NUCES (H-11)' },
    { id: 'bahria', name: 'Bahria University (E-9)' },
  ];

  it('gives each route the general times plus its institution’s, sorted and without repeats', () => {
    const times = pickupTimesByRoute(
      routes,
      [
        { kind: 'arrival', time_value: '08:40:00', group_id: null },
        { kind: 'arrival', time_value: '07:10:00', group_id: null },
        { kind: 'departure', time_value: '16:30:00', group_id: null },
        { kind: 'arrival', time_value: '07:10:00', group_id: 'g-air' },
        { kind: 'arrival', time_value: '06:30:00', group_id: 'g-air2' },
        { kind: 'departure', time_value: '13:00:00', group_id: 'g-fast' },
      ],
      groups,
    );
    expect(times.air).toEqual({ pickup: ['06:30', '07:10', '08:40'], back: ['16:30'] });
    expect(times.fast).toEqual({ pickup: ['07:10', '08:40'], back: ['13:00', '16:30'] });
    // No group for Bahria: the general times only.
    expect(times.bahria).toEqual({ pickup: ['07:10', '08:40'], back: ['16:30'] });
  });

  it('leaves out routes with no times, so the page shows nothing', () => {
    expect(pickupTimesByRoute(routes, [], groups)).toEqual({});
    const onlyFast = pickupTimesByRoute(routes, [{ kind: 'arrival', time_value: '07:00:00', group_id: 'g-fast' }], groups);
    expect(Object.keys(onlyFast)).toEqual(['fast']);
  });
});
