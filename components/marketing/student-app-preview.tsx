import Icon from '@/components/ui/icons';

/**
 * Pure decorative phone preview of the Student App Home screen styled in the
 * Eagles Elite Brand Landscape palette: river-blue route, forest ETA pill,
 * sun-gold campus pin, and sky/forest map tints.
 */
export default function StudentAppPreview({ campus }: { campus: string }) {
  return (
    <div
      aria-label={`Example live tracking screen for ${campus}`}
      className="relative mx-auto w-full max-w-[19.5rem] select-none"
    >
      {/* Subtle sun glow behind the phone */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(244,180,0,0.2),transparent)]"
      />

      {/* Phone chassis */}
      <div className="overflow-hidden rounded-[2.6rem] border-[8px] border-[#101418] bg-[#FBFAF6] shadow-[0_28px_70px_-24px_rgba(16,20,24,0.34)] ring-1 ring-black/10">
        {/* Dynamic island */}
        <div className="relative flex items-center justify-center bg-[#FBFAF6] pb-1 pt-2.5">
          <span aria-hidden="true" className="h-[18px] w-[76px] rounded-full bg-[#101418]" />
        </div>

        {/* App top bar */}
        <div className="flex items-center justify-between border-b border-[#E4E2DC] bg-[#FBFAF6] px-4 pb-2.5 pt-2">
          <div className="min-w-0">
            <p className="text-[17px] font-bold leading-tight tracking-tight text-[#101418]">Home</p>
            <p className="truncate text-[11px] font-medium text-[#56606B]">{campus}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1E9B47]/25 bg-[#E8F6EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#15703A]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1E9B47]" />
            Live
          </span>
        </div>

        {/* Vector street map */}
        <div className="relative h-[19.5rem] overflow-hidden bg-[#F3F5F2]">
          <svg
            viewBox="0 0 300 320"
            aria-hidden="true"
            className="h-full w-full"
            preserveAspectRatio="xMidYMid slice"
          >
            <rect x="0" y="0" width="300" height="320" fill="#FBFAF6" />
            {/* Sky-soft and forest-soft blocks */}
            <rect x="18" y="24" width="66" height="58" rx="6" fill="#E8F6EC" />
            <rect x="206" y="180" width="76" height="64" rx="6" fill="#E8F6EC" />
            <rect x="104" y="42" width="74" height="44" rx="4" fill="#EAF6FD" />
            <rect x="108" y="112" width="72" height="52" rx="4" fill="#EAF6FD" />
            <rect x="16" y="128" width="68" height="72" rx="4" fill="#F0EEE8" />
            <rect x="202" y="34" width="72" height="68" rx="4" fill="#EAF6FD" />
            <rect x="106" y="196" width="78" height="68" rx="4" fill="#F0EEE8" />

            {/* Crisp white daylight roads */}
            <g stroke="#FFFFFF" strokeLinecap="round" fill="none">
              <path d="M-10 98 H310" strokeWidth="10" />
              <path d="M-10 176 H310" strokeWidth="8" />
              <path d="M-10 258 H310" strokeWidth="6" />
              <path d="M92 -10 V330" strokeWidth="10" />
              <path d="M192 -10 V330" strokeWidth="10" />
              <path d="M18 14 L290 296" strokeWidth="3.5" opacity="0.7" />
              <path d="M276 8 L12 292" strokeWidth="3.5" opacity="0.7" />
            </g>

            {/* Remaining route to campus (ink) */}
            <path
              d="M92 214 L92 176 L146 176 L146 98 L62 98 L62 72"
              fill="none"
              stroke="#101418"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Active approaching van route (river blue) */}
            <path
              d="M234 72 L192 98 L192 176 L146 176 L146 214 L92 214"
              fill="none"
              stroke="#2FA6DE"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Campus destination pin with sun-gold dot */}
            <g transform="translate(62, 68)">
              <path
                d="M0 -18 C-7 -18 -12 -13 -12 -6 C-12 2 0 12 0 12 C0 12 12 2 12 -6 C12 -13 7 -18 0 -18 Z"
                fill="#101418"
              />
              <circle cx="0" cy="-6" r="4.2" fill="#F4B400" />
            </g>

            {/* Student stop dot (river blue) */}
            <circle cx="92" cy="214" r="9" fill="#2FA6DE" opacity="0.22" />
            <circle cx="92" cy="214" r="5" fill="#2FA6DE" stroke="#FFFFFF" strokeWidth="2.5" />

            {/* Moving van marker */}
            <g transform="translate(226, 76) rotate(-32)">
              <circle cx="0" cy="0" r="18" fill="#FFFFFF" opacity="0.95" stroke="#E4E2DC" strokeWidth="1.5" />
              <rect x="-10" y="-5.5" width="20" height="11" rx="3.5" fill="#101418" />
              <rect x="-6.5" y="-3.5" width="13" height="7" rx="1.5" fill="#FBFAF6" />
              <rect x="4.5" y="-3.5" width="3" height="7" rx="0.8" fill="#F4B400" />
            </g>
          </svg>

          {/* Floating forest ETA pill */}
          <div className="absolute bottom-[5.8rem] left-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#1E9B47] px-3 py-1 text-[11.5px] font-semibold text-white shadow-[0_8px_20px_-6px_rgba(30,155,71,0.55)]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white" />
            Van 6 min away
          </div>

          {/* Driver & vehicle card */}
          <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-[#E4E2DC] bg-white p-3 shadow-[0_12px_28px_-14px_rgba(16,20,24,0.2)]">
            <div className="flex items-center justify-between gap-2">
              <span className="ee-mono rounded-md border border-[#E4E2DC] bg-[#EAF6FD] px-2 py-0.5 text-[11px] font-semibold text-[#101418]">
                LEB-4412
              </span>
              <span className="ee-mono text-[12px] font-semibold text-[#56606B]">7:15 AM</span>
            </div>
            <p className="mt-1.5 text-[13.5px] font-semibold text-[#101418]">Tariq Mahmood</p>
          </div>
        </div>

        {/* Bottom app navigation bar */}
        <div className="grid grid-cols-4 border-t border-[#E4E2DC] bg-white px-2 pb-3 pt-2 text-[10.5px] font-medium">
          <div className="flex flex-col items-center gap-0.5 text-[#101418]">
            <Icon name="home" size={16} strokeWidth={2.2} />
            <span>Home</span>
          </div>
          <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
            <Icon name="calendar" size={16} />
            <span>Book</span>
          </div>
          <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
            <Icon name="receipt" size={16} />
            <span>Fees</span>
          </div>
          <div className="flex flex-col items-center gap-0.5 text-[#56606B]/70">
            <Icon name="user" size={16} />
            <span>Me</span>
          </div>
        </div>
      </div>
    </div>
  );
}
