import Landscape from '@/components/marketing/landscape';
import VehicleArt from '@/components/marketing/vehicle-art';

/**
 * Hero backdrop: sky fading to paper over the seal's landscape. As the page
 * opens, a coaster drives in across the hills and parks: the page's one
 * set-piece, and the only vehicle phones see before the fleet.
 */
export default function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#DFF1FB] via-[#F1F8FC] to-[#FBFAF6]">
      <div className="absolute inset-x-0 bottom-0">
        <Landscape />
        <div className="ee-drive-in absolute bottom-[7%] left-[7%] w-[92px] sm:bottom-[9%] sm:left-[30%] sm:w-[clamp(104px,9vw,150px)]">
          <div className="-scale-x-100">
            <VehicleArt kind="executive" idPrefix="hero" />
          </div>
        </div>
      </div>
    </div>
  );
}
