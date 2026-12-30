import type { CSSProperties } from 'react';
import VehicleArt from '@/components/marketing/vehicle-art';
import './sunrise.css';

/**
 * The seal's morning along the bottom of its box: sun, peaks, hills and a coaster on the road. `progress` (0 to 1)
 * raises the sun and drives the coaster across. It is drawn far past both sides, so any width is filled and nothing
 * is cut off. Decoration only.
 */
export default function Sunrise({ progress }: { progress: number }) {
  return (
    <div aria-hidden="true" className="sr" style={{ '--sr': progress } as CSSProperties}>
      <svg viewBox="0 0 390 230" preserveAspectRatio="xMidYMax meet">
        <circle className="sr-sun" cx="278" cy="106" r="54" fill="#F4B400" />
        <path d="M-900 230V120L-820 78L-740 134L-650 62L-560 130L-470 84L-380 138L-290 70L-200 132L-120 88L-10 156L58 92L112 138L190 58L276 126L342 92L420 142L510 74L600 136L690 88L780 138L880 64L980 132L1070 86L1160 138L1300 80V230Z" fill="#A9DAF4" />
        <path d="M190 58l-29 30 22-7 10 12 15-14 19 11ZM58 92l-20 19 15-4 8 8 12-9ZM342 92l-22 11 14-1 8 7 10-7 8 3ZM510 74l-28 21 20-4 10 9 13-11 13 5ZM-120 88l-27 16 18-2 9 8 11-8 11 4ZM-290 70l-31 21 21-3 10 9 12-10 15 6ZM880 64l-28 21 19-3 10 9 12-10 15 6Z" fill="#fff" />
        <path d="M-900 230V160C-780 138-690 136-590 158S-420 172-300 152S-110 146-10 168C70 138 150 142 232 166S360 168 400 152C500 130 590 144 690 164S880 170 980 150S1180 148 1300 162V230Z" fill="#B5694D" />
        <path d="M-900 230V182C-760 160-650 168-540 182S-340 188-240 172S-90 172-10 184C60 160 150 168 220 180S340 186 400 172C500 158 600 174 700 184S900 184 1000 170S1200 172 1300 184V230Z" fill="#2FA356" />
      </svg>
      <div className="sr-road" />
      <div className="sr-drive"><div><VehicleArt kind="executive" idPrefix="sunrise" /></div></div>
    </div>
  );
}
