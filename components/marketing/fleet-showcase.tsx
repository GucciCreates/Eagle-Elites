import Icon from '@/components/ui/icons';
import VehicleArt, { type VehicleKind } from '@/components/marketing/vehicle-art';
import { Eyebrow } from '@/components/marketing/sections';

const FLEET_SIZE = '35+';

const VEHICLES: { kind: VehicleKind; name: string; seats: string; points: string[]; featured?: boolean }[] = [
  {
    kind: 'executive',
    name: 'Executive AC Coaster',
    seats: '26–28 reclining seats · Dual-zone AC',
    points: ['Extra legroom & curtains', 'Live GPS tracking', 'Dedicated university corridor', 'Fixed personal seat'],
    featured: true,
  },
  {
    kind: 'hiace',
    name: 'Toyota Hiace Grand Cabin',
    seats: '14–15 captain seats · High-roof AC',
    points: ['Fast express sector pickups', 'Dual rear AC vents', 'Live GPS & attendance', 'Ideal for B-17, Bahria & DHA'],
  },
  {
    kind: 'coaster',
    name: 'Standard Coaster Shuttle',
    seats: '28–30 seats · Standard fare',
    points: ['Included in the base monthly fare', 'Fixed personal seat', 'Morning 5-point safety check', 'Named regular driver'],
  },
];

const ASSURANCES = [
  'Every seat reserved — zero standing riders',
  'Daily 5-point brake & tyre check',
  'Backup rescue coaster on standby',
  'Clean interiors',
];

/** "Our vehicles": three crisp cards with sky-tinted studio vehicle frames. */
export default function FleetShowcase({ className = '' }: { className?: string }) {
  return (
    <section id="fleet" aria-labelledby="fleet-title" className={`scroll-mt-24 px-5 py-14 sm:px-8 sm:py-20 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <div className="ee-reveal max-w-2xl">
          <Eyebrow>{`Our vehicles · ${FLEET_SIZE} GPS-tracked fleet`}</Eyebrow>
          <h2 id="fleet-title" className="ee-display mt-2.5 text-balance text-[1.95rem] leading-[1.12] tracking-tight text-[#101418] sm:text-[2.4rem]">
            Ride in comfort, not a crowded wagon.
          </h2>
          <p className="mt-3.5 max-w-xl text-[16px] leading-7 text-[#56606B]">
            Run by an SECP-registered company, inspected every morning, and assigned a named driver before you leave home.
          </p>
        </div>

        <ul className="mt-9 grid gap-4 md:grid-cols-3 lg:gap-5">
          {VEHICLES.map((vehicle) => (
            <li
              key={vehicle.name}
              className={`relative flex flex-col rounded-2xl border bg-white p-5 transition hover:shadow-[0_14px_34px_-22px_rgba(16,20,24,0.18)] ${
                vehicle.featured ? 'border-[#F4B400] ring-2 ring-[#F4B400]/30' : 'border-[#E4E2DC]'
              }`}
            >
              <div className="relative overflow-hidden rounded-xl bg-[#EAF6FD] px-4 py-6">
                {vehicle.featured && (
                  <span className="absolute right-3 top-3 rounded-full bg-[#F4B400] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#101418]">
                    Most popular
                  </span>
                )}
                <VehicleArt kind={vehicle.kind} />
              </div>
              <h3 className="mt-5 text-[18.5px] font-semibold tracking-tight text-[#101418]">{vehicle.name}</h3>
              <p className="ee-mono mt-2 w-fit rounded-full border border-[#D6ECF8] bg-[#EAF6FD]/60 px-2.5 py-0.5 text-[12px] text-[#1F6F99]">
                {vehicle.seats}
              </p>
              <ul className="mt-4 space-y-2.5">
                {vehicle.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[14.5px] leading-6 text-[#56606B]">
                    <Icon name="check" size={16} strokeWidth={2.4} className="mt-1 shrink-0 text-[#1E9B47]" />
                    <span className="text-[#101418]/85">{point}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>

        <ul aria-label="On every vehicle" className="mt-6 flex flex-wrap justify-center gap-2.5 lg:mt-8">
          {ASSURANCES.map((item) => (
            <li
              key={item}
              className="flex items-center gap-2 rounded-full border border-[#E4E2DC] bg-white px-4 py-2 text-[13.5px] font-medium text-[#101418] max-sm:w-full max-sm:rounded-xl"
            >
              <Icon name="shield" size={16} className="shrink-0 text-[#1E9B47]" /> {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
