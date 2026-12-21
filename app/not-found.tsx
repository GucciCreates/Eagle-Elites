import Link from 'next/link';
import type { Metadata } from 'next';
import Hills from '@/components/brand/hills';
import Logo from '@/components/brand/logo';
import Icon from '@/components/ui/icons';

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'The page you’re looking for could not be found.',
};

export default function NotFound() {
  return (
    <div className="ee-paper ee-sky relative isolate flex min-h-screen flex-1 flex-col">
      <header className="border-b border-[var(--p-line)] bg-[var(--p-card)] px-5 py-3.5 sm:px-8">
        <Link href="/" aria-label="Eagles Elite home" className="inline-block"><Logo size={46} /></Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-32 sm:pb-44 pt-12">
        <section className="ee-enter w-full max-w-xl rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] px-5 py-10 text-center sm:px-10 sm:py-12">
          <Detour />
          <h1 className="mt-8 text-balance text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[2rem]">This stop isn’t on our route.</h1>
          <p className="mx-auto mt-3 max-w-sm text-[16px] leading-7 text-zinc-300">
            The link may have moved or been mistyped. Hop back onto the main line below.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/" className="ee-btn ee-btn-primary px-6">
              Back to home <Icon name="arrow-right" size={18} />
            </Link>
            <Link href="/auth/login" className="ee-btn ee-btn-secondary px-6">Rider login</Link>
          </div>
        </section>
      </main>
      <Hills wide className="-z-10" />
    </div>
  );
}

/** The gold line, the break in it, and the sign over the road. */
function Detour() {
  return (
    <svg viewBox="0 0 360 150" role="img" aria-label="404, wrong turn" className="mx-auto w-full max-w-[24rem]" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {/* Sign on its posts */}
      <path d="M224 6v66M312 6v66" stroke="#8a959f" strokeWidth="5" />
      <rect x="190" y="14" width="156" height="34" rx="6" fill="#f4b400" />
      <rect x="194" y="18" width="148" height="26" rx="3.5" stroke="#15110a" strokeWidth="1.6" />
      <text x="268" y="35.5" textAnchor="middle" fill="#15110a" fontSize="12.5" fontWeight="700" letterSpacing="0.4" style={{ fontFamily: 'var(--font-archivo), Arial, sans-serif' }}>404 · WRONG TURN</text>
      {/* The road that should have been */}
      <path d="M76 92 124 66 172 90" stroke="#cfcbc0" strokeWidth="3" strokeDasharray="7 8" />
      {/* The way you came, broken in the middle, and on to the pin */}
      <path d="M22 118 76 92 130 122 168 102" stroke="#f4b400" strokeWidth="3.4" strokeDasharray="8 8" />
      <path d="M186 100 222 110 264 84" stroke="#f4b400" strokeWidth="3.4" strokeDasharray="8 8" />
      <path d="m174 91 4-9m2 15 10-6m-12 18 5 9" stroke="#f4b400" strokeWidth="2.6" />
      {[[22, 118], [76, 92], [130, 122]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" fill="#f4b400" stroke="#101418" strokeWidth="2" />)}
      <RoadShield x={124} y={64} /><RoadShield x={222} y={110} />
      <ellipse cx="264" cy="92" rx="13" ry="4" fill="#101418" opacity="0.14" />
      <path d="M264 90s11-11 11-20a11 11 0 1 0-22 0c0 9 11 20 11 20Z" fill="#f4b400" />
      <circle cx="264" cy="70" r="4" fill="#15110a" />
    </svg>
  );
}

function RoadShield({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-9-10C-5-8-3-8 0-10 3-8 5-8 9-10c2 8 1 16-9 20-10-4-11-12-9-20Z" fill="#2b3440" stroke="#8d97a4" strokeWidth="1.4" />
      <path d="M-8.6-4h17.2" stroke="#f4b400" strokeWidth="2.6" />
    </g>
  );
}
