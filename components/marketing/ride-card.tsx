import RoadCard from '@/components/brand/road-card';

/** The next ride, as the student's Rides page shows it. Sample day and times. */
export default function RideCard({ compact = false }: { compact?: boolean }) {
  return (
    <RoadCard
      className={compact ? 'text-[12px]' : 'text-[15px] sm:text-[16px]'}
      day={<><b>Tomorrow</b>, Thursday</>}
      stops={[
        { name: <>Be at Qaiser Karyana<span className="sr-only"> by </span></>, time: '6:40 AM', pickup: true },
        { name: 'Arrival', time: '8:30 AM' },
        { name: 'Departure', note: 'The office will arrange your van home', time: '2:30 PM' },
      ]}
    />
  );
}
