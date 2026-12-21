import Icon, { type IconName } from '@/components/ui/icons';
import VehicleArt, { type VehicleKind } from '@/components/marketing/vehicle-art';
import { SectionHeading } from '@/components/marketing/sections';

/* Seat numbers from the business, 2026-12-22. Fleet size and a standby coaster are not confirmed, so they stay out. */
const VEHICLES: { kind: VehicleKind; name: string; seats: string; note: string; art: string }[] = [
  { kind: 'executive', name: 'Coaster', seats: '27–28', note: 'Our biggest ride. Executive Coasters add extra legroom.', art: 'md:w-[90%]' },
  { kind: 'hiace', name: 'Toyota Hiace', seats: '17–18', note: 'Grand Cabin models have a high roof and AC.', art: 'md:w-[76%]' },
  { kind: 'panther', name: 'Mercedes Panther', seats: '17–18', note: 'The same seats as a Hiace, in a Mercedes.', art: 'md:w-[78%]' },
];

/** The five checks are the driver app's own. */
const PROMISES: { icon: IconName; title: string; body: string }[] = [
  { icon: 'clipboard', title: 'Checked every morning', body: 'Fuel, tyres, lights, brakes, mirrors and horn.' },
  { icon: 'user', title: 'Driver named in advance', body: 'Their name and van are in your app before you leave.' },
  { icon: 'gps', title: 'Live on the map', body: 'Watch the van come to your stop.' },
];

/** The fleet parked along one road, and what comes with every vehicle. */
export default function FleetShowcase({ className = '' }: { className?: string }) {
  return (
    <section id="fleet" aria-labelledby="fleet-title" className={`scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <SectionHeading
          id="fleet-title"
          title="Ride in comfort, not a crowded wagon."
          body="Three kinds of vehicle, one road to campus. Your app shows which one is coming before you leave home."
        />

        <ul className="mt-8 overflow-hidden rounded-3xl border border-[#D6ECF8] bg-gradient-to-b from-[#DFF1FB] to-[#F4FAFD] max-md:divide-y max-md:divide-[#D6ECF8] md:grid md:grid-cols-3 md:bg-none md:bg-white">
          {VEHICLES.map((vehicle) => (
            <li key={vehicle.kind} className="group flex items-center gap-4 p-4 md:flex md:flex-col md:items-stretch md:gap-0 md:p-0">
              <div className="w-[42%] max-w-[180px] shrink-0 md:w-auto md:max-w-none md:bg-gradient-to-b md:from-[#DFF1FB] md:to-[#F4FAFD] md:flex md:h-[12.5rem] md:flex-col md:justify-end lg:h-[15rem]">
                <div className={`md:relative md:z-10 md:mx-auto md:translate-y-[9%] md:transition-transform md:duration-500 md:ease-out md:group-hover:-translate-x-2 ${vehicle.art}`}>
                  <VehicleArt kind={vehicle.kind} />
                </div>
                <div aria-hidden="true" className="ee-road hidden shrink-0 md:block" />
              </div>
              <div className="md:px-7 md:pb-7 md:pt-5">
                <h3 className="text-[17px] font-bold leading-6 tracking-tight text-[#101418] md:text-[20px]">{vehicle.name}</h3>
                <p className="flex items-baseline gap-1.5 text-[14.5px] font-semibold text-[#56606B]">
                  <span className="text-[1.6rem] font-extrabold tabular-nums leading-tight tracking-tight text-[#101418] md:text-[2.25rem]">{vehicle.seats}</span> seats
                </p>
                <p className="mt-0.5 text-pretty text-[14.5px] leading-6 text-[#56606B]">{vehicle.note}</p>
              </div>
            </li>
          ))}
        </ul>

        <ul aria-label="On every vehicle" className="mt-7 grid gap-5 md:mt-8 md:grid-cols-3 md:gap-0">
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
