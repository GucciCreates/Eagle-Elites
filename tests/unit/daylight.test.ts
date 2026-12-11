import { describe, expect, it } from 'vitest';
import { brightScreen, NEXT_MODE, readScreenMode, sunTimes } from '@/lib/driver/daylight';

// Pakistan time is UTC+5: 12:00 PKT = 07:00Z.
const pkt = (iso: string) => new Date(`${iso}+05:00`);
const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

describe('sunTimes (Islamabad)', () => {
  it('mid-December: sunrise near 7:00, sunset near 17:00', () => {
    const { sunrise, sunset } = sunTimes(pkt('2026-12-11T12:00:00'));
    expect(clock(sunrise) >= '6:50' && clock(sunrise) <= '7:10').toBe(true);
    expect(clock(sunset) >= '16:55' && clock(sunset) <= '17:15').toBe(true);
  });

  it('late June: sunrise near 5:00, sunset near 19:20', () => {
    const { sunrise, sunset } = sunTimes(pkt('2026-06-21T12:00:00'));
    expect(clock(sunrise) >= '4:50' && clock(sunrise) <= '5:10').toBe(true);
    expect(clock(sunset) >= '19:10' && clock(sunset) <= '19:30').toBe(true);
  });
});

describe('brightScreen', () => {
  it('auto follows the sun', () => {
    expect(brightScreen('auto', pkt('2026-12-11T06:30:00'))).toBe(false);
    expect(brightScreen('auto', pkt('2026-12-11T08:00:00'))).toBe(true);
    expect(brightScreen('auto', pkt('2026-12-11T16:30:00'))).toBe(true);
    expect(brightScreen('auto', pkt('2026-12-11T17:45:00'))).toBe(false);
  });

  it('day and night ignore the clock', () => {
    expect(brightScreen('day', pkt('2026-12-11T23:00:00'))).toBe(true);
    expect(brightScreen('night', pkt('2026-12-11T12:00:00'))).toBe(false);
  });
});

describe('readScreenMode', () => {
  it('keeps the old bright flag and defaults to auto', () => {
    expect(readScreenMode('1')).toBe('day');
    expect(readScreenMode('night')).toBe('night');
    expect(readScreenMode(null)).toBe('auto');
    expect(NEXT_MODE.auto).toBe('day');
    expect(NEXT_MODE.night).toBe('auto');
  });
});
