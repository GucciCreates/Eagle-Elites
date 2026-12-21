import { useId } from 'react';
import Icon from '@/components/ui/icons';

/**
 * Animated standalone titanium iPhone cutout showcasing the live Student App:
 * morphing Dynamic Island, curved Margalla/Islamabad sector vector map with an
 * auto-rotating gliding Coaster van, dual GPS radar pulses, animated ETA bar,
 * and floating verified-driver / live-telemetry pills.
 * Pure SVG/CSS (zero Supabase or heavy client libs).
 */
export default function StudentAppPreview({
  campus,
  pickupTime = '7:15 AM',
}: {
  campus: string;
  pickupTime?: string | null;
}) {
  const uid = useId().replace(/:/g, '');
  const timeLabel = pickupTime || '7:15 AM';
  const activePath = 'M 278 242 C 238 228, 224 188, 198 164 C 174 142, 144 150, 118 128';
  const remainingPath = 'M 118 128 C 94 108, 86 78, 66 56';

  return (
    <div
      aria-label={`Example live tracking screen for ${campus}`}
      className="relative mx-auto flex w-full max-w-[23.5rem] select-none items-center justify-center py-2"
    >
      {/* Subtle warm sun halo behind the floating cutout */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(244,180,0,0.2),transparent)]"
      />

      {/* Mid-left floating driver verification pill (clear of header, island & map pins) */}
      <div
        aria-hidden="true"
        className="ee-float-a absolute -left-10 bottom-[196px] z-30 hidden items-center gap-2 rounded-2xl border border-[#E4E2DC] bg-white/95 px-3 py-2 shadow-[0_14px_30px_-14px_rgba(16,20,24,0.24)] backdrop-blur-md xl:flex"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-[#E8F6EC] text-[#15703A]">
          <Icon name="check" size={14} strokeWidth={2.6} />
        </span>
        <div className="leading-tight">
          <p className="text-[11.5px] font-bold text-[#101418]">Driver verified</p>
          <p className="text-[10.5px] text-[#56606B]">SECP · Daily check OK</p>
        </div>
      </div>

      {/* Upper-right floating live GPS telemetry pill (clear of driver card & progress bar) */}
      <div
        aria-hidden="true"
        className="ee-float-b absolute -right-8 top-[108px] z-30 hidden items-center gap-2 rounded-2xl border border-[#D6ECF8] bg-white/95 px-3 py-2 shadow-[0_14px_30px_-14px_rgba(31,111,153,0.26)] backdrop-blur-md xl:flex"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#1E9B47] opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#1E9B47]" />
        </span>
        <div className="leading-tight">
          <p className="ee-mono text-[11.5px] font-bold text-[#101418]">38 km/h</p>
          <p className="text-[10px] font-medium text-[#1F6F99]">Live GPS feed</p>
        </div>
      </div>

      {/* Standalone Titanium iPhone Cutout */}
      <div className="relative">
        <div aria-hidden="true" className="ee-cutout-shadow" />
        <div className="ee-phone-frame ee-phone-tilt w-[288px]">
          <div className="ee-phone-screen">
            <div aria-hidden="true" className="ee-phone-glare" />

            {/* iOS Status Bar + Morphing Dynamic Island */}
            <div className="relative z-20 flex items-center justify-between bg-[#FBFAF6]/95 px-5 pb-1.5 pt-2.5 text-[11px] font-semibold text-[#101418]">
              <span className="ee-mono w-9">7:09</span>
              <div className="flex-1 px-1">
                <div className="ee-island-pulse mx-auto flex h-[22px] items-center justify-between overflow-hidden rounded-full bg-[#101418] px-2.5 text-[10px] font-semibold text-white">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#1E9B47]" />
                    <span className="ee-island-text">Van · 6m</span>
                  </span>
                  <span className="ee-island-text ee-mono whitespace-nowrap text-[#F4B400]">LEB-4412</span>
                </div>
              </div>
              <div aria-hidden="true" className="flex w-9 items-center justify-end gap-1 text-[#101418]">
                <svg width="13" height="10" viewBox="0 0 14 10" fill="currentColor">
                  <rect x="0" y="6" width="2.2" height="4" rx="0.6" />
                  <rect x="3.5" y="4" width="2.2" height="6" rx="0.6" />
                  <rect x="7" y="2" width="2.2" height="8" rx="0.6" />
                  <rect x="10.5" y="0" width="2.2" height="10" rx="0.6" />
                </svg>
                <svg width="17" height="10" viewBox="0 0 18 10" fill="none">
                  <rect x="0.7" y="1" width="14" height="8" rx="2.2" stroke="currentColor" strokeWidth="1.2" />
                  <rect x="2.3" y="2.6" width="9.8" height="4.8" rx="1" fill="currentColor" />
                  <path d="M16 3.5v3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </div>
            </div>

            {/* App Header */}
            <div className="flex items-center justify-between border-b border-[#E4E2DC] bg-[#FBFAF6] px-4 pb-2.5 pt-1">
              <div className="min-w-0">
                <p className="text-[15.5px] font-bold leading-tight tracking-tight text-[#101418]">Morning Ride</p>
                <p className="truncate text-[11px] font-medium text-[#56606B]">{campus}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#1E9B47]/25 bg-[#E8F6EC] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#15703A]">
                <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1E9B47]" />
                Live
              </span>
            </div>

            {/* Curved Margalla / Islamabad Sector Map */}
            <div className="relative h-[238px] overflow-hidden bg-[#F4F2EC]">
              <svg viewBox="0 0 320 275" aria-hidden="true" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
                <defs>
                  <linearGradient id={`routeGrad-${uid}`} x1="1" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#8FD0F2" />
                    <stop offset="45%" stopColor="#2FA6DE" />
                    <stop offset="100%" stopColor="#1E9B47" />
                  </linearGradient>
                  <filter id={`vanShadow-${uid}`} x="-40%" y="-40%" width="180%" height="180%">
                    <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#101418" floodOpacity="0.28" />
                  </filter>
                </defs>

                <rect width="320" height="275" fill="#F4F2EC" />

                {/* Margalla foothill contour lines */}
                <path d="M 190 -10 C 210 38, 255 62, 330 70" fill="none" stroke="#DFDCD2" strokeWidth="1.2" />
                <path d="M 225 -10 C 242 26, 276 44, 330 50" fill="none" stroke="#DFDCD2" strokeWidth="1.2" />
                <path d="M 258 -10 C 272 14, 294 26, 330 30" fill="none" stroke="#DFDCD2" strokeWidth="1.2" />

                {/* Greenbelts & sector blocks */}
                <path d="M 12 18 C 36 8, 72 16, 84 40 C 90 54, 72 74, 48 76 C 24 78, 4 58, 12 18 Z" fill="#DCEFE1" />
                <path d="M 218 170 C 246 154, 292 164, 308 194 C 316 218, 286 248, 252 246 C 224 244, 200 192, 218 170 Z" fill="#DCEFE1" />
                <rect x="132" y="24" width="66" height="44" rx="10" fill="#E3F2FB" />
                <rect x="28" y="152" width="62" height="54" rx="10" fill="#EBE8DF" />
                <rect x="148" y="192" width="52" height="48" rx="8" fill="#EBE8DF" />

                {/* Secondary streets */}
                <g stroke="#FFFFFF" strokeLinecap="round" fill="none">
                  <path d="M -10 112 Q 90 104, 170 116 T 330 108" strokeWidth="6" />
                  <path d="M -10 198 Q 110 190, 210 202 T 330 184" strokeWidth="5.5" />
                  <path d="M 118 -10 Q 114 90, 122 165 T 112 285" strokeWidth="6" />
                  <path d="M 222 -10 Q 214 95, 224 185 T 236 285" strokeWidth="5.5" />
                  <path d="M 16 270 C 56 214, 96 176, 154 148 C 204 124, 256 96, 315 56" strokeWidth="9" />
                </g>

                {/* Margalla Ave casing */}
                <path d="M -10 74 C 82 64, 174 86, 330 46" fill="none" stroke="#E2DFD5" strokeWidth="13" strokeLinecap="round" />
                <path d="M -10 74 C 82 64, 174 86, 330 46" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" />

                {/* Subtle sector & avenue labels */}
                <text x="148" y="50" fontSize="8.5" fontWeight="600" fill="#78828E" letterSpacing="0.06em">CAMPUS</text>
                <text x="184" y="102" fontSize="8" fontWeight="600" fill="#8A939E" letterSpacing="0.04em">Margalla Ave</text>
                <text x="44" y="182" fontSize="8.5" fontWeight="600" fill="#8A939E" letterSpacing="0.06em">F-10</text>
                <text x="234" y="142" fontSize="8.5" fontWeight="600" fill="#8A939E" letterSpacing="0.06em">G-13</text>

                {/* Remaining leg to campus (animated dashed ink) */}
                <path d={remainingPath} fill="none" stroke="#101418" strokeWidth="3" strokeLinecap="round" opacity="0.2" />
                <path d={remainingPath} fill="none" stroke="#101418" strokeWidth="3" strokeLinecap="round" className="ee-dash-flow" />

                {/* Active approaching van route (river-to-forest gradient) */}
                <path d={activePath} fill="none" stroke="#2FA6DE" strokeWidth="9" strokeLinecap="round" opacity="0.16" />
                <path id={`vanPath-${uid}`} d={activePath} fill="none" stroke={`url(#routeGrad-${uid})`} strokeWidth="4.5" strokeLinecap="round" />

                {/* Campus destination pin */}
                <g transform="translate(66, 54)">
                  <circle cx="0" cy="0" r="14" fill="#F4B400" opacity="0.22" />
                  <path
                    d="M0 -18 C-7.5 -18 -13 -12.5 -13 -5.5 C-13 2.5 0 13 0 13 C0 13 13 2.5 13 -5.5 C13 -12.5 7.5 -18 0 -18 Z"
                    fill="#101418"
                  />
                  <circle cx="0" cy="-5.5" r="4.2" fill="#F4B400" />
                </g>

                {/* Student pickup stop pin with dual emerald radar pulses */}
                <g transform="translate(118, 128)">
                  <circle cx="0" cy="0" r="10" fill="#1E9B47" className="ee-radar" />
                  <circle cx="0" cy="0" r="10" fill="#1E9B47" className="ee-radar-delay" />
                  <circle cx="0" cy="0" r="6.5" fill="#1E9B47" stroke="#FFFFFF" strokeWidth="2.5" />
                </g>

                {/* Smoothly gliding auto-rotating top-down Coaster van */}
                <g filter={`url(#vanShadow-${uid})`}>
                  <animateMotion
                    dur="9s"
                    repeatCount="indefinite"
                    rotate="auto"
                    keyPoints="0;0.92;0.92"
                    keyTimes="0;0.88;1"
                    calcMode="spline"
                    keySplines="0.4 0 0.2 1; 0 0 1 1"
                  >
                    <mpath href={`#vanPath-${uid}`} />
                  </animateMotion>
                  <circle cx="0" cy="0" r="16" fill="#2FA6DE" opacity="0.22" className="ee-radar" />
                  <circle cx="0" cy="0" r="15" fill="#FFFFFF" stroke="#2FA6DE" strokeWidth="1.8" />
                  <rect x="-10.5" y="-5.5" width="21" height="11" rx="3.8" fill="#101418" />
                  <rect x="-7.5" y="-3.8" width="12.5" height="7.6" rx="1.6" fill="#FBFAF6" />
                  <rect x="4.5" y="-3.6" width="3.5" height="7.2" rx="1" fill="#8FD0F2" />
                  <circle cx="9.6" cy="-3.2" r="1" fill="#F4B400" />
                  <circle cx="9.6" cy="3.2" r="1" fill="#F4B400" />
                </g>
              </svg>

              {/* Floating forest ETA pill */}
              <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#1E9B47] px-3 py-1 text-[11px] font-semibold text-white shadow-[0_8px_18px_-6px_rgba(30,155,71,0.65)]">
                <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                Van 6 min away
              </div>
            </div>

            {/* Elevated Driver Sheet + Live Progress Bar */}
            <div className="border-t border-[#E4E2DC] bg-white px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#101418] text-[12px] font-bold text-[#F4B400]">
                    TM
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[13px] font-bold text-[#101418]">Tariq Mahmood</p>
                    <p className="ee-mono mt-0.5 truncate text-[11px] text-[#56606B]">
                      LEB-4412 · {timeLabel}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-[#EAF6FD] px-2.5 py-1 text-[11px] font-semibold text-[#1F6F99]">
                  Call
                </span>
              </div>
              <div aria-hidden="true" className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E2DC]/75">
                <div className="ee-eta-bar h-full rounded-full bg-gradient-to-r from-[#2FA6DE] to-[#1E9B47]" />
              </div>
            </div>

            {/* Bottom Navigation + iOS Home Indicator */}
            <div className="border-t border-[#E4E2DC] bg-white px-2 pb-2 pt-2">
              <div className="grid grid-cols-4 text-[10px] font-semibold">
                <div className="flex flex-col items-center gap-0.5 text-[#101418]">
                  <Icon name="home" size={15} strokeWidth={2.2} />
                  <span>Home</span>
                </div>
                <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
                  <Icon name="calendar" size={15} />
                  <span>Book</span>
                </div>
                <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
                  <Icon name="receipt" size={15} />
                  <span>Fees</span>
                </div>
                <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
                  <Icon name="user" size={15} />
                  <span>Me</span>
                </div>
              </div>
              <div aria-hidden="true" className="mx-auto mt-2 h-1 w-24 rounded-full bg-[#101418]/20" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
