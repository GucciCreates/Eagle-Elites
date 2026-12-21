/** Says when a route is full. How many seats are left is not shown to visitors or students. */
export function seatBadge(seatsLeft: number | null, theme: 'dark' | 'light' = 'dark') {
  if (seatsLeft !== 0) return null;
  return {
    text: 'Full · join waitlist',
    tone: theme === 'light' ? 'border-red-200 bg-red-50 text-red-700' : 'border-red-400/30 bg-red-500/10 text-red-200',
  };
}
