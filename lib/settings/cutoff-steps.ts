import type { OperationsSettings } from '@/lib/settings/operations';

export type CutoffStep = { kind: 'return' | 'rider' | 'publish'; time: string; label: string };

/** When the nightly job publishes tomorrow's plan (vercel.json, Pakistan time). */
export const AUTO_PUBLISH_AT = '21:30';

/** The day's cutoffs from first to last; two that close together share one step. */
export function cutoffSteps(settings: Pick<OperationsSettings, 'skip_cutoff' | 'pickup_cutoff' | 'return_cutoff' | 'late_return_cutoff' | 'auto_plan'>): CutoffStep[] {
  const together = settings.skip_cutoff === settings.pickup_cutoff;
  const steps: CutoffStep[] = [
    { kind: 'return', time: settings.return_cutoff, label: 'Early returns' },
    { kind: 'return', time: settings.late_return_cutoff, label: 'Later returns' },
    { kind: 'rider', time: settings.pickup_cutoff, label: together ? 'Tomorrow’s riders' : 'Tomorrow’s pickup' },
    ...(together ? [] : [{ kind: 'rider', time: settings.skip_cutoff, label: 'Not riding' } as const]),
    ...(settings.auto_plan ? [{ kind: 'publish', time: AUTO_PUBLISH_AT, label: 'Plan goes out' } as const] : []),
  ];
  return steps.sort((a, b) => a.time.localeCompare(b.time));
}
