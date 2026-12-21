import Landscape from '@/components/marketing/landscape';
import VehicleArt from '@/components/marketing/vehicle-art';

/**
 * The seal's hills along the bottom of a card or header, dimmed at night
 * (.ee-land, app/globals.css). `bus` puts a coaster on the road, that far
 * across in percent. `wide` is for a full page: the hills grow with the screen,
 * so the peaks and sun are never cut off. Decoration only: the words above it say the same.
 */
export default function Hills({ bus, wide = false, className = '' }: { bus?: number; wide?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={`ee-land pointer-events-none absolute inset-x-0 bottom-0 ${className}`}>
      <Landscape className={wide ? '' : '!aspect-auto !h-24'} />
      {bus !== undefined && (
        <div className="ee-land-bus absolute bottom-[7px] w-[86px]" style={{ left: `calc(${Math.min(Math.max(bus, 0), 100)}% - ${(Math.min(Math.max(bus, 0), 100) / 100) * 86}px)` }}>
          <div className="-scale-x-100">
            <VehicleArt kind="executive" idPrefix="hills" />
          </div>
        </div>
      )}
    </div>
  );
}
