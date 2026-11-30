import { describe, expect, it } from 'vitest';
import { phoneForField } from '@/lib/onboarding/picked-route';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';

describe('phone prefill', () => {
  it('shows a stored number in the local 03xx format, once', () => {
    expect(phoneForField('+923001234567')).toBe('03001234567');
    expect(phoneForField('923001234567')).toBe('03001234567');
    expect(phoneForField('03001234567')).toBe('03001234567'); // no doubled 0
    expect(phoneForField('3001234567')).toBe('03001234567');
    expect(phoneForField(null)).toBe('');
  });
});

describe('onboarding errors', () => {
  it('never shows raw database wording to a student', () => {
    expect(friendlyOnboardingError({ message: 'JSON object requested, multiple (or no) rows returned' }, 'Please try again.')).toBe('Please try again.');
    expect(friendlyOnboardingError({ message: 'PGRST205: relation not found' }, 'Please try again.')).toBe('Please try again.');
  });
});
