import { describe, expect, it } from 'vitest';
import { rideRules } from '@/lib/ride-agreement';

describe('ride agreement', () => {
  it('uses the office settings', () => {
    const rules = rideRules({ waitMinutes: 3, graceDays: 4 });
    expect(rules[0].text).toContain('3 minutes');
    expect(rules[2].text).toContain('4 days');
  });
  it('says nothing about points, a fixed deadline or SOS: the new dashboard has none of them', () => {
    expect(JSON.stringify(rideRules({ waitMinutes: 3, graceDays: 4 }))).not.toMatch(/points|score|SOS|\d ?[AP]M/i);
  });
});
