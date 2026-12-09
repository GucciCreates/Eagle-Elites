import { describe, expect, it } from 'vitest';
import { nextInTrap } from '@/lib/ui/use-dialog';

describe('dialog Tab trap', () => {
  const items = ['close', 'field', 'save'];

  it('wraps from the last control to the first, and back with Shift+Tab', () => {
    expect(nextInTrap(items, 'save', false)).toBe('close');
    expect(nextInTrap(items, 'close', true)).toBe('save');
  });

  it('lets the browser move normally between inner controls', () => {
    expect(nextInTrap(items, 'close', false)).toBeNull();
    expect(nextInTrap(items, 'save', true)).toBeNull();
  });

  it('pulls focus back in when it is on the panel itself or outside', () => {
    expect(nextInTrap(items, null, false)).toBe('close');
    expect(nextInTrap(items, null, true)).toBe('save');
  });

  it('does nothing when the dialog has no controls', () => {
    expect(nextInTrap([], null, false)).toBeNull();
  });
});
