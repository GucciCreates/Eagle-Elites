import Icon from '@/components/ui/icons';
import VehicleArt, { type VehicleKind } from '@/components/marketing/vehicle-art';
import { Eyebrow } from '@/components/marketing/sections';
import { AC_SURCHARGE, formatPkr } from '@/lib/onboarding/pricing';

/*
 * Claims about the fleet, in one place so the owner can check them: the fleet
 * size, seats and comforts of each vehicle, and the promises under the cards.
 * The five checks are the driver app's own: fuel, tyres, lights, brakes, mirrors and horn.
 */
const FLEET_SIZE = '35+';

const VEHICLES: { kind: VehicleKind; name: string; seats: string; points: string[]; featured?: boolean }[] = [
  {
    kind: 'executive',
    name: 'Executive AC Coaster',
    seats: '26–28 reclining seats · Dual-zone AC',
    points: ['Extra legroom & curtains', 'Live GPS tracking', 'Dedicated university corridor', `+ ${formatPkr(AC_SURCHARGE)} / mo AC upgrade`],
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

const ASSURANCES = ['Every seat reserved — zero standing riders', 'Daily 5-point brake & tyre check', 'Backup rescue coaster on standby', 'Clean interiors'];

/** "Inside our fleet": the three vehicles side by side, and what every one of them promises. */
export default function FleetShowcase({ className = '' }: { className?: string }) {
  return (
    <section id="fleet" aria-labelledby="fleet-title" className={`relative isolate scroll-mt-20 px-5 py-14 sm:px-8 sm:py-20 ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 mx-auto h-72 max-w-2xl bg-[radial-gradient(closest-side,rgba(232,187,64,0.13),transparent)]" />
      <div className="mx-auto max-w-6xl">
        <div className="ee-reveal mx-auto max-w-2xl text-center">
          <Eyebrow>{`Our vehicles · ${FLEET_SIZE} GPS-tracked fleet`}</Eyebrow>
          <h2 id="fleet-title" className="ee-display mt-3 text-balance text-[2rem] text-white sm:text-[2.5rem]">Ride in comfort, not a crowded wagon.</h2>
          <p className="mx-auto mt-4 max-w-xl text-[17px] leading-7 text-zinc-300">
            Run by an SECP-registered company, inspected every morning, and assigned a named driver before you leave home.
          </p>
        </div>

        <ul className="mt-9 grid gap-4 md:grid-cols-3 lg:mt-11 lg:gap-5">
          {VEHICLES.map((vehicle) => (
            <li
              key={vehicle.name}
              className={`relative flex flex-col rounded-2xl p-5 lg:p-6 ${vehicle.featured ? 'border-[1.5px] border-yellow-400 bg-[radial-gradient(90%_45%_at_50%_24%,rgba(232,187,64,0.16),transparent),linear-gradient(180deg,#121821,#101a26)]' : 'border border-white/12 bg-[linear-gradient(180deg,#0d1219,#101721)]'}`}
            >
              {vehicle.featured && <span className="absolute right-4 top-4 rounded-full bg-yellow-400 px-3 py-1 text-[13px] font-semibold text-[#15110a]">Most popular</span>}
              <div className="pt-9 md:pt-10"><VehicleArt kind={vehicle.kind} /></div>
              <h3 className="mt-5 text-[19px] font-semibold tracking-tight text-white lg:text-[20px]">{vehicle.name}</h3>
              <p className="ee-mono mt-2.5 w-fit rounded-2xl border border-white/12 bg-white/[0.04] px-3 py-1 text-[12.5px] leading-5 text-zinc-300">{vehicle.seats}</p>
              <ul className="mt-5 space-y-3">
                {vehicle.points.map((point) => (
                  <li key={point} className={`flex items-start gap-2.5 text-[15px] leading-6 ${point.startsWith('+') ? 'ee-mono text-[14px] text-yellow-300' : 'text-zinc-200'}`}>
                    <Icon name="check" size={18} strokeWidth={2.2} className={`mt-0.5 shrink-0 ${point.startsWith('+') ? 'text-yellow-400' : 'text-emerald-400'}`} />
                    {point}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>

        <ul aria-label="On every vehicle" className="mt-6 flex flex-wrap justify-center gap-2.5 lg:mt-8 lg:gap-3">
          {ASSURANCES.map((item) => (
            <li key={item} className="flex items-center gap-2.5 rounded-xl border border-white/12 bg-[#121821] px-3.5 py-2.5 text-[14.5px] text-zinc-100 max-sm:w-full">
              <Icon name="shield" size={18} className="shrink-0 text-emerald-400" /> {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
