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
