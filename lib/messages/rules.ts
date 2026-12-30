/** How many times a failing phone alert is retried before it is marked failed. */
export const MAX_ATTEMPTS = 3;

/**
 * The messages that also go by email: the office approved a student, sent the whole
 * application back, or asked for one photo again (migration 20261226000000), and the
 * one reminder to finish signing up (migration 20270104000000). The database queues them. Other kinds, left from before, are never sent.
 */
export const JOINING_KINDS = ['approved', 'application_back', 'photo_back', 'unfinished'];

/** What reaches a phone: those, and answers about a payment, the fee day, changed times (migrations 20270103000000 and 20270107000000), and their van (migration 20270106000000). */
export const ALERT_KINDS = [...JOINING_KINDS, 'receipt_accepted', 'receipt_back', 'payment_recorded', 'fee_reminder', 'fee_day', 'times_changed', 'van', 'van_late', 'ride_moved'];

/** What an approved student reads. The database's own text still speaks of booking. */
export const APPROVED_TEXT = 'Welcome to Eagles Elite. Open your page to see your details.';

export const messageText = (row: { kind: string; body: string }) => (row.kind === 'approved' ? APPROVED_TEXT : row.body);
