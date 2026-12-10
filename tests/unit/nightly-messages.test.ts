import { describe, expect, it } from 'vitest';
import { dailySummary, strikeNotice } from '@/lib/ops/nightly-messages';

describe('strikeNotice', () => {
  it('is friendly at the first strike and uses the first name', () => {
    const note = strikeNotice({ name: 'Ayesha Khan', kinds: ['kept_waiting'], date: '2026-12-02', points: 0.5 });
    expect(note.title).toBe('A quick reminder');
    expect(note.message).toContain('Hi Ayesha,');
    expect(note.message).toContain('kept the van waiting');
    expect(note.message).toContain('½ strikes');
    expect(note.message).toContain('Appeal');
  });

  it('follows the ladder', () => {
    expect(strikeNotice({ name: null, kinds: ['no_show'], date: '2026-12-02', points: 2 }).title).toBe('Strike warning');
    expect(strikeNotice({ name: null, kinds: ['no_show'], date: '2026-12-02', points: 3 }).message).toContain('clean-month reward');
    expect(strikeNotice({ name: null, kinds: ['no_show'], date: '2026-12-02', points: 5 }).message).toContain('paused for a week');
  });

  it('never has new lines (WhatsApp template rule)', () => {
    const note = strikeNotice({ name: '  Ali \n Raza ', kinds: ['no_show', 'no_show'], date: '2026-12-02', points: 1 });
    expect(note.message).not.toMatch(/\n|\s{2,}/);
    expect(note.message).toContain('1 strike ');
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
