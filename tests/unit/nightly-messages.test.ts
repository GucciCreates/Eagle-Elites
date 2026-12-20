import { describe, expect, it } from 'vitest';
import { dailySummary, eveningWarning, scoreNotice } from '@/lib/ops/nightly-messages';

describe('scoreNotice', () => {
  it('is friendly while the score is fine, and uses the first name', () => {
    const note = scoreNotice({ name: 'Ayesha Khan', kinds: ['kept_waiting'], date: '2026-12-02', lost: 5, score: 95 });
    expect(note.title).toBe('A quick reminder');
    expect(note.message).toContain('Hi Ayesha, Eagles Elite here.');
    expect(note.message).toContain('kept the van waiting (-5 points). Your December score is now 95 out of 100');
    expect(note.message).toContain('No problem this time');
    expect(note.message).toContain('Appeal');
  });

  it('warns under 70 and mentions the call under 50', () => {
    const at = (score: number) => scoreNotice({ name: null, kinds: ['no_show'], date: '2026-12-02', lost: 10, score });
    expect(at(70).title).toBe('A quick reminder');
    expect(at(65).title).toBe('Your score is getting low');
    expect(at(45).message).toContain('The office will call you');
    expect(at(45).message).not.toMatch(/strike|paused/i);
  });

  it('stays on one line, as WhatsApp needs', () => {
    const note = scoreNotice({ name: '  Ali \n Raza ', kinds: ['no_show', 'no_show'], date: '2026-12-02', lost: 10, score: 90 });
    expect(note.message).not.toMatch(/\n|\s{2,}/);
    expect(note.message.match(/not at the stop/g)).toHaveLength(1);
  });
});

describe('dailySummary', () => {
  const base = { date: '2026-12-04', planned: true, holiday: null, riders: 40, vans: 3, unplaced: 0, noShowsToday: 2, waiting: [] };
  it('summarises tomorrow and what is waiting', () => {
    const text = dailySummary({ ...base, unplaced: 1, waiting: [{ label: 'receipts', count: 2 }, { label: 'appeals', count: 0 }] });
    expect(text.message).toContain('40 riders in 3 vans');
    expect(text.message).toContain('1 without a seat');
    expect(text.message).toContain('2 no-shows');
    expect(text.message).toContain('Waiting on you: 2 receipts.');
    expect(text.message).not.toContain('appeals');
  });
  it('mentions holidays and auto-plan being off', () => {
    expect(dailySummary({ ...base, holiday: 'Quaid Day' }).message).toContain('no service (Quaid Day)');
    expect(dailySummary({ ...base, repeatAbsent: 2 }).message).toContain('2 riders keep missing the van');
    expect(dailySummary({ ...base, repeatAbsent: 0 }).message).not.toContain('missing the van');
    expect(dailySummary({ ...base, appErrors: 4 }).message).toContain('4 app errors today, see Insights.');
    expect(dailySummary({ ...base, appErrors: 0 }).message).not.toContain('app error');
    expect(dailySummary({ ...base, riders: 0, planned: false }).message).toContain('auto-plan is off');
  });
});

describe('eveningWarning', () => {
  it('formats a single-line 8 PM warning with shift names', () => {
    const one = eveningWarning({ date: '2026-12-22', shifts: 1, names: ['Morning 7:30'] });
    expect(one.title).toBe('Shifts need a look');
    expect(one.message).toContain('1 shift for');
    expect(one.message).toContain('Morning 7:30');
    expect(one.message).toContain('9:30 PM');
    expect(one.message).not.toMatch(/\n|\s{2,}/);

    const many = eveningWarning({ date: '2026-12-22', shifts: 4, names: ['A', 'B', 'C', 'D'] });
    expect(many.message).toContain('4 shifts for');
    expect(many.message).toContain('A, B, C…');
  });
});
