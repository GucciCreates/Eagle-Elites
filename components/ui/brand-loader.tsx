import Skeleton, { type SkeletonVariant } from '@/components/ui/skeleton';
import { BRAND } from '@/lib/brand';

/**
 * Full-screen loading: the official seal in a soft gold glow, over a van's
 * line from your stop to campus. `preview` adds the outline of the page that
 * is coming, so a dashboard doesn't jump into place.
 */
export default function BrandLoader({
  label = 'Loading',
  detail = 'Syncing live route & van status',
  preview,
}: {
  label?: string;
  detail?: string;
  preview?: Exclude<SkeletonVariant, 'bar'>;
}) {
  return (
    <main aria-busy="true" aria-live="polite" className="ee-loader flex min-h-screen flex-1 flex-col items-center justify-center overflow-hidden px-5 py-10 text-white">
      <div className="ee-enter flex w-full max-w-xl flex-col items-center text-center">
        <span className={`relative rounded-full ${preview ? 'h-28 w-28' : 'h-40 w-40 sm:h-52 sm:w-52'}`}>
          <span aria-hidden="true" className="ee-glow absolute -inset-5 rounded-full bg-yellow-400/35 blur-2xl" />
          {/* eslint-disable-next-line @next/next/no-img-element -- the official seal, already sized */}
          <img src={preview ? BRAND.emblemSrc : BRAND.logoSrc} alt="" width={208} height={208} className="relative h-full w-full rounded-full bg-white object-contain shadow-[0_0_0_3px_#e8bb40,0_0_34px_rgba(232,187,64,0.35)]" />
        </span>
        <TransitLine className={preview ? 'mt-7' : 'mt-11'} />
        <p className={`font-semibold tracking-tight ${preview ? 'mt-5 text-xl' : 'mt-8 text-2xl sm:text-[1.7rem]'}`}>{label}…</p>
        <p className="ee-mono mt-2 text-[13px] text-zinc-400 sm:text-[14px]">{detail}</p>
      </div>
      {preview && (
        <div className={`ee-enter mt-9 w-full ${preview === 'admin' ? 'max-w-4xl' : 'max-w-md'}`}>
          <Skeleton variant={preview} />
        </div>
      )}
    </main>
  );
}

const STOPS = [
  { x: 40, label: 'Your stop' },
  { x: 260, label: 'GT Road / Kashmir Hwy' },
  { x: 480, label: 'Campus' },
];

/** Three stations and a dot that rides between them. The dot waits at campus for people who prefer less motion. */
function TransitLine({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`w-full ${className}`}>
      <svg viewBox="0 0 520 28" className="w-full overflow-visible">
        <path d="M40 14H480" stroke="#4a3d1c" strokeWidth="3" strokeLinecap="round" />
        <path d="M40 14H480" stroke="#e8bb40" strokeWidth="3" strokeLinecap="round" pathLength="100" className="ee-loader-fill" />
        {STOPS.map((stop) => (
          <g key={stop.x}>
            <circle cx={stop.x} cy="14" r="10.5" fill="#0b0e13" stroke="#e8bb40" strokeWidth="2" />
            <circle cx={stop.x} cy="14" r="5.5" fill="#e8bb40" />
          </g>
        ))}
        <g className="ee-loader-dot">
          <circle cx="40" cy="14" r="13" fill="#e8bb40" opacity="0.22" />
          <circle cx="40" cy="14" r="6.5" fill="#fbe29a" />
        </g>
      </svg>
      <p className="ee-mono relative mt-2.5 h-5 text-[11.5px] text-zinc-300 sm:text-[13.5px]">
        {STOPS.map((stop) => (
          <span key={stop.x} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(stop.x / 520) * 100}%` }}>{stop.label}</span>
        ))}
      </p>
    </div>
  );
}
