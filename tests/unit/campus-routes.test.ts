import { describe, expect, it } from 'vitest';
import { campusSummary, routesToCampus, timeWindow } from '@/lib/public/campus-routes';
import type { LiveRoute } from '@/lib/public/landing-data';

const route = (name: string, price = 14000, pickup: string[] = []): LiveRoute => ({
  id: name, name, price, seatsLeft: null, times: pickup.length ? { pickup, back: [] } : null,
});

describe('campus routes', () => {
  const routes = [route('Air University (E-9 Campus)'), route('Air University South (H-11 Campus)', 15000), route('NUST University (H-12)', 14000, ['07:10', '08:40']), route('FAST NUCES (H-11)')];

  it('finds the routes that go to a campus', () => {
    expect(routesToCampus('Air University', routes)).toHaveLength(2);
    expect(routesToCampus('NUST', routes).map((r) => r.name)).toEqual(['NUST University (H-12)']);
    expect(routesToCampus('FAST-NUCES', routes)).toHaveLength(1);
  });

  it('matches the destination, not the starting area', () => {
    expect(routesToCampus('NUST', [route('NUST → Saddar')])).toHaveLength(0);
  });

  it('shows the pickup window when the office has set times, and the fare otherwise', () => {
    expect(campusSummary('NUST', routes)).toBe('1 route · 7:10 – 8:40 AM');
    expect(campusSummary('FAST-NUCES', routes)).toMatch(/^1 route · PKR\s14,000$/);
    expect(campusSummary('Air University', routes)).toMatch(/^2 routes · from PKR\s14,000$/);
    expect(campusSummary('Bahria University', routes)).toBe('Routes and fares');
  });

  it('writes time windows plainly', () => {
    expect(timeWindow([])).toBeNull();
    expect(timeWindow(['08:40'])).toBe('8:40 AM');
    expect(timeWindow(['12:20', '06:45'])).toBe('6:45 AM – 12:20 PM');
  });
});
