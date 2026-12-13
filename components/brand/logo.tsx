import { BRAND } from '@/lib/brand';

/** The seal plus optional wordmark. Swap the image file, not this code. */
export default function Logo({
  size = 44,
  showWordmark = true,
  subtitle = BRAND.tagline,
}: {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}) {
  return (
    <span className="inline-flex items-center gap-3">
      <Emblem width={size} alt={showWordmark ? '' : BRAND.name} />
      {showWordmark && (
        <span className="leading-tight">
          <span className="block text-sm font-extrabold tracking-tight text-white">
            {BRAND.name}
          </span>
          {subtitle && (
            <span className="block text-[10px] uppercase tracking-[0.2em] text-zinc-400">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

/** The round seal on its own. The faint ring gives its white edge a line on light screens. */
export function Emblem({ width = 32, alt = '' }: { width?: number; alt?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small, already sized brand file
    <img src={BRAND.emblemSrc} alt={alt} width={width} height={width} className="shrink-0 rounded-full object-contain ring-1 ring-black/15" style={{ width, height: width }} />
  );
}
