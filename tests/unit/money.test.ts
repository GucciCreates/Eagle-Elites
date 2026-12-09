import { describe, expect, it } from 'vitest';
import { formatPkr } from '@/lib/money';

describe('formatPkr', () => {
  it('writes whole rupees with PKR and thousands separators', () => {
    expect(formatPkr(14000)).toBe('PKR 14,000');
    expect(formatPkr(1250000)).toBe('PKR 1,250,000');
    expect(formatPkr(499.6)).toBe('PKR 500');
    expect(formatPkr(0)).toBe('PKR 0');
  });

  it('shows a dash when there is no amount', () => {
    expect(formatPkr(null)).toBe('—');
    expect(formatPkr(undefined)).toBe('—');
    expect(formatPkr(Number.NaN)).toBe('—');
  });
});
