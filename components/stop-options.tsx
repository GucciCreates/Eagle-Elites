import { stopGroups, type StopLike } from '@/lib/sectors';

type Stop = StopLike & { id: string; name: string; home_route?: string | null; route_position?: number | null };

/** The stops inside a select, under their home route when there are several. */
export default function StopOptions({ stops }: { stops: Stop[] }) {
  return stopGroups(stops).map((group) => {
    const options = group.stops.map((stop) => (
      <option key={stop.id} value={stop.id}>
        {stop.name}
      </option>
    ));
    return group.title ? (
      <optgroup key={group.title} label={group.title}>
        {options}
      </optgroup>
    ) : (
      options
    );
  });
}
