import Hills from '@/components/brand/hills';
import Skeleton, { type SkeletonVariant } from '@/components/ui/skeleton';
import { BRAND } from '@/lib/brand';

/**
 * Full-screen loading: the official seal in the logo’s sky, over a van's
 * line from your stop to campus. `preview` adds the outline of the page that
 * is coming, so a dashboard doesn't jump into place.
 */
export default function BrandLoader({
  label = 'Loading',
  detail = 'Just a moment',
  preview,
}: {
  label?: string;
  detail?: string;
  preview?: Exclude<SkeletonVariant, 'bar'>;
}) {
  return (
    <main aria-busy="true" aria-live="polite" className={`ee-loader relative isolate flex min-h-screen flex-1 flex-col items-center justify-center overflow-hidden px-5 py-10 text-[var(--p-ink)]`}>
      <div className="ee-enter flex w-full max-w-md flex-col items-center text-center">
        <span className={`relative rounded-full ${preview ? 'h-24 w-24' : 'h-32 w-32 sm:h-36 sm:w-36'}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the official seal, already sized */}
          <img src={preview ? BRAND.emblemSrc : BRAND.logoSrc} alt="" width={208} height={208} className="relative h-full w-full rounded-full bg-[#fff] object-contain shadow-[0_0_0_1px_rgba(16,20,24,0.08),0_20px_40px_-20px_rgba(16,20,24,0.3)]" />
        </span>
        <TransitLine className={preview ? 'mt-7' : 'mt-10'} />
        <p className={`font-bold tracking-[-0.025em] ${preview ? 'mt-5 text-lg' : 'mt-7 text-xl sm:text-[1.4rem]'}`}>{label}…</p>
        <p className="mt-1.5 text-[15px] text-[var(--p-mute)]">{detail}</p>
      </div>
      {preview && (
        <div className={`ee-enter mt-9 w-full ${preview === 'admin' ? 'max-w-4xl' : 'max-w-md'}`}>
          <Skeleton variant={preview} />
        </div>
      )}
      {!preview && <Hills wide className="-z-10" />}
    </main>
  );
}

const STOPS = [
  { x: 40, label: 'Your stop', short: 'Your stop' },
  { x: 260, label: 'GT Road / Kashmir Hwy', short: 'GT Road' },
  { x: 480, label: 'Campus', short: 'Campus' },
];

/** Three stations and a dot that rides between them. The dot waits at campus for people who prefer less motion. */
function TransitLine({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`w-full ${className}`}>
      <svg viewBox="0 0 520 28" className="w-full overflow-visible">
        <path d="M40 14H480" stroke="var(--p-line-strong)" strokeWidth="2" />
        <path d="M40 14H480" stroke="#f4b400" strokeWidth="2" className="ee-loader-fill" />
        {STOPS.map((stop) => (
          <g key={stop.x}>
            <circle cx={stop.x} cy="14" r="6.5" fill="var(--p-card)" stroke="#f4b400" strokeWidth="2.5" />
          </g>
        ))}
        <g className="ee-loader-dot">
          <circle cx="40" cy="14" r="11" fill="var(--p-ink)" opacity="0.1" />
          <circle cx="40" cy="14" r="5.5" fill="var(--p-ink)" />
        </g>
      </svg>
      <p className="mt-2.5 flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--p-mute)]">
        {STOPS.map((stop) => (
          <span key={stop.x} className="whitespace-nowrap">
            {stop.short !== stop.label ? (
              <>
                <span className="max-sm:hidden">{stop.label}</span>
                <span className="sm:hidden">{stop.short}</span>
              </>
            ) : stop.label}
          </span>
        ))}
      </p>
    </div>
  );
}
