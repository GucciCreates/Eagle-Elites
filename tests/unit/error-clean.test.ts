import { describe, expect, it } from 'vitest';
import { cleanMessage, cleanPath, cleanStack, isNoise, messageOf, sourceOf } from '@/lib/errors/clean';

describe('app error cleaning', () => {
  it('masks anything personal', () => {
    expect(cleanMessage('No rider ali.raza@gmail.com with phone 0300-1234567, CNIC 37405-1234567-1')).toBe('No rider <email> with phone <number>, CNIC <number>');
    expect(cleanMessage('Strike 0f8fad5b-d9cb-469f-a165-70867728950e not found')).toBe('Strike <id> not found');
    expect(cleanMessage('bad jwt eyJhbGciOi.eyJzdWIi.c2ln here')).toBe('bad jwt <token> here');
  });

  it('keeps short numbers and trims', () => {
    expect(cleanMessage('  Step 2 of 3\n failed  ')).toBe('Step 2 of 3 failed');
    expect(cleanMessage('x'.repeat(400))).toHaveLength(300);
  });

  it('drops query strings from paths and stacks', () => {
    expect(cleanPath('/auth/callback?code=secret#x')).toBe('/auth/callback');
    expect(cleanStack('TypeError: x\n    at a (https://ee.app/_next/a.js?dpl=123:1:2)')).toBe('TypeError: x\nat a (https://ee.app/_next/a.js:1:2)');
    expect(cleanStack(undefined)).toBeNull();
  });

  it('names the app from the page', () => {
    expect(sourceOf('/dashboard')).toBe('rider');
    expect(sourceOf('/driver/trip')).toBe('driver');
    expect(sourceOf('/admin/dashboard')).toBe('admin');
    expect(sourceOf('/signup')).toBe('site');
  });

  it('ignores lost connections, extensions and browser noise', () => {
    expect(isNoise('TypeError: Failed to fetch')).toBe(true);
    expect(isNoise('Load failed')).toBe(true);
    expect(isNoise('Script error.')).toBe(true);
    expect(isNoise('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
    expect(isNoise('x is undefined', 'at f (chrome-extension://abc/x.js:1:1)')).toBe(true);
    expect(isNoise("Cannot read properties of undefined (reading 'name')")).toBe(false);
  });

  it('reads any thrown value', () => {
    expect(messageOf(new TypeError('bad'))).toBe('TypeError: bad');
    expect(messageOf(new Error('plain'))).toBe('plain');
    expect(messageOf('text')).toBe('text');
    expect(messageOf({ code: 1 })).toBe('{"code":1}');
  });
});

import { groupAppErrors } from '@/lib/admin/app-errors';

describe('groupAppErrors', () => {
  it('adds up the same error across days, most frequent first', () => {
    const groups = groupAppErrors([
      { error_day: '2026-12-09', source: 'rider', message: 'A', hits: 2, last_at: '2026-12-09T05:00:00Z', last_path: '/dashboard' },
      { error_day: '2026-12-10', source: 'rider', message: 'A', hits: 3, last_at: '2026-12-10T05:00:00Z', last_path: '/dashboard/week' },
      { error_day: '2026-12-10', source: 'driver', message: 'A', hits: 1, last_at: '2026-12-10T06:00:00Z', last_path: '/driver' },
      { error_day: '2026-12-10', source: 'admin', message: 'B', hits: 9, last_at: '2026-12-10T04:00:00Z', last_path: null },
    ]);
    expect(groups.map((group) => `${group.source}:${group.message}:${group.hits}:${group.days}`)).toEqual(['admin:B:9:1', 'rider:A:5:2', 'driver:A:1:1']);
    expect(groups[1].lastPath).toBe('/dashboard/week');
  });
});
