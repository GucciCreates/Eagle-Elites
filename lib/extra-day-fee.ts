/**
 * Extra-day fees. The office charges for some extra days and not others, so
 * each request carries its own fee (null = no fee). The app never picks an
 * amount; staff type it in and mark it paid.
 */

export type FeeFields = { status: 'waiting' | 'given' | 'declined' | 'cancelled'; fee?: number | string | null; fee_paid_at?: string | null };

export const MAX_EXTRA_DAY_FEE = 100_000;

const rupees = (value: number) => `PKR ${Math.round(value).toLocaleString('en-PK')}`;

/** The fee as a number, or null when there is none. (Postgres numerics can arrive as strings.) */
export function feeAmount(request: Pick<FeeFields, 'fee'>): number | null {
  if (request.fee === null || request.fee === undefined || request.fee === '') return null;
  const value = Number(request.fee);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * What staff typed in the fee box. Empty means "no fee".
 * Returns the amount, null for no fee, or 'invalid'.
 */
export function parseFee(text: string): number | null | 'invalid' {
  const cleaned = text.replace(/pkr|rs\.?|,|\s/gi, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return 'invalid';
  const value = Number(cleaned);
  if (value <= 0 || value > MAX_EXTRA_DAY_FEE) return 'invalid';
  return value;
}

/** The line a student sees about their fee, or null when there's nothing to say. */
export function studentFeeNote(request: FeeFields): { tone: 'good' | 'gold' | 'muted'; text: string } | null {
  const fee = feeAmount(request);
  if (fee === null) return null;
  if (request.fee_paid_at) return { tone: 'good', text: `Fee ${rupees(fee)} paid` };
  if (request.status === 'given') return { tone: 'gold', text: `Fee ${rupees(fee)}. Please pay the office.` };
  if (request.status === 'waiting') return { tone: 'muted', text: `Fee ${rupees(fee)} if you get the seat` };
  return null;
}

/** Whether staff are still owed a fee for this request. */
export function feeOwed(request: FeeFields) {
  return request.status === 'given' && feeAmount(request) !== null && !request.fee_paid_at;
}
