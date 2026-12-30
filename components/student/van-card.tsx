import { later } from '@/lib/office/trips';
import { stopOf, timeById, vanOn, type Choice, type Kind, type RideData } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/** The student's own van for one ride, once the office has sent it. */
export default function VanCard({ data, date, choice, kind }: { data: RideData; date: string; choice: Choice | null; kind: Kind }) {
  const van = vanOn(data, date, choice?.[kind] ?? null);
  if (!van || !choice) return null;
  const stop = kind === 'arrival' ? stopOf(data, choice) : undefined;
  const time = timeById(data, choice[kind]);
  return (
    <section className="sd-card sd-van sd-appear" aria-label={kind === 'arrival' ? 'Van to the university' : 'Van home'}>
      <p className="sd-sub">{kind === 'arrival' ? 'Your van to the university' : `Your van home${time ? ` at ${formatClock(time.time)}` : ''}`}</p>
      <p className="sd-plate">{van.number}</p>
      <p>{[van.type, van.driver, van.road].filter(Boolean).join(', ')}</p>
      {van.note && <p className="sd-warn"><b>From the office:</b> {van.note}</p>}
      {van.late > 0 && <p className="sd-warn"><b>Running {van.late} minutes late.</b>{stop ? ` At ${stop.name} about ${formatClock(later(stop.time, van.late))}.` : ''}</p>}
      {van.phone && <a className="ee-btn ee-btn-secondary" href={`tel:${van.phone}`}>Call the driver</a>}
    </section>
  );
}
