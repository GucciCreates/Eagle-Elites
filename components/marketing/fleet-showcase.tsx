import Icon, { type IconName } from '@/components/ui/icons';
import VehicleArt, { type VehicleKind } from '@/components/marketing/vehicle-art';
import { SectionHeading } from '@/components/marketing/sections';

/* Seat numbers from the business, 2026-12-22. Fleet size and a standby coaster are not confirmed, so they stay out. */
const VEHICLES: { kind: VehicleKind; name: string; seats: string; note: string; art: string }[] = [
  { kind: 'executive', name: 'Coaster', seats: '27–28', note: 'Our biggest ride. Executive Coasters add extra legroom.', art: 'md:w-[90%]' },
  { kind: 'hiace', name: 'Toyota Hiace', seats: '17–18', note: 'Grand Cabin models have a high roof and AC.', art: 'md:w-[76%]' },
  { kind: 'panther', name: 'Mercedes Panther', seats: '17–18', note: 'The same seats as a Hiace, in a Mercedes.', art: 'md:w-[78%]' },
];

/** What the student's Rides page does. */
const PROMISES: { icon: IconName; title: string; body: string }[] = [
  { icon: 'calendar', title: 'Your own times', body: 'Choose your arrival and departure for each day.' },
  { icon: 'pin', title: 'Your stop', body: 'See where to be, and by what time.' },
  { icon: 'close', title: 'Not going?', body: 'Press “Not coming” and the office sees it.' },
];

/** The fleet parked along one road, and what comes with every seat. */
export default function FleetShowcase({ className = '' }: { className?: string }) {
  return (
    <section id="fleet" aria-labelledby="fleet-title" className={`scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <SectionHeading
          id="fleet-title"
          title="Ride in comfort, not a crowded wagon."
          body="Three kinds of vehicle, one road to campus. The office picks the one that suits your ride."
        />

        <ul className="mt-8 overflow-hidden rounded-[20px] border border-[#E4E2DC] bg-white max-md:divide-y max-md:divide-[#E4E2DC] md:grid md:grid-cols-3">
          {VEHICLES.map((vehicle) => (
            <li key={vehicle.kind} className="group flex items-center gap-4 p-4 md:flex md:flex-col md:items-stretch md:gap-0 md:p-0">
              <div className="w-[42%] max-w-[180px] shrink-0 md:w-auto md:max-w-none md:bg-gradient-to-b md:from-[#EAF6FD] md:to-white md:flex md:h-[12.5rem] md:flex-col md:justify-end lg:h-[15rem]">
                <div className={`md:relative md:z-10 md:mx-auto md:translate-y-[9%] md:transition-transform md:duration-500 md:ease-[var(--ease)] md:group-hover:-translate-x-1.5 ${vehicle.art}`}>
                  <VehicleArt kind={vehicle.kind} />
                </div>
                <div aria-hidden="true" className="ee-road hidden shrink-0 md:block" />
              </div>
              <div className="md:px-7 md:pb-7 md:pt-5">
                <h3 className="text-[16px] font-semibold leading-6 tracking-[-0.015em] text-[#101418] md:text-[17px]">{vehicle.name}</h3>
                <p className="flex flex-wrap items-baseline gap-x-1.5 text-[14.5px] font-medium text-[#56606B]">
                  <span className="whitespace-nowrap text-[1.6rem] font-bold tabular-nums leading-tight tracking-[-0.04em] text-[#101418] md:text-[2.1rem]">{vehicle.seats}</span> seats
                </p>
                <p className="mt-0.5 text-pretty text-[14.5px] leading-6 text-[#56606B]">{vehicle.note}</p>
              </div>
            </li>
          ))}
        </ul>

        <ul aria-label="With every seat" className="mt-7 grid gap-5 md:mt-8 md:grid-cols-3 md:gap-0">
          {PROMISES.map((item) => (
            <li key={item.title} className="flex items-start gap-3 md:px-7">
              <Icon name={item.icon} size={20} className="mt-0.5 shrink-0 text-[#15703A]" />
              <p className="text-pretty text-[14.5px] leading-6 text-[#56606B]">
                <span className="block font-semibold text-[#101418]">{item.title}</span>
                {item.body}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
