import Skeleton, { type SkeletonVariant } from '@/components/ui/skeleton';

/**
 * Shown while part of a dashboard loads. `bar` is the slim line for when the
 * page before it is still on screen; the others outline what is coming.
 */
export default function SectionLoading({ variant = 'default' }: { variant?: SkeletonVariant }) {
  return (
    <div role="status" aria-live="polite" className={variant === 'bar' ? 'relative mb-4 h-0.5 overflow-hidden rounded-full bg-white/[0.06]' : 'ee-sk-late'}>
      <span className="sr-only">Loading section…</span>
      {variant === 'bar' ? <span aria-hidden="true" className="ee-section-bar absolute inset-0" /> : <Skeleton variant={variant} />}
    </div>
  );
}
