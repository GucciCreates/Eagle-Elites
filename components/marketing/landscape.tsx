/**
 * Layered landscape silhouette echoing the Eagles Elite seal:
 * gold sun, sky-blue snow peaks, earth hill, forest hill, and blue river.
 */
export default function Landscape({
  tone = 'light',
  className = '',
}: {
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const dark = tone === 'dark';
  return (
    <svg
      viewBox="0 0 1440 160"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none block h-20 w-full sm:h-28 ${dark ? 'opacity-35' : ''} ${className}`}
    >
      {/* Warm gold sun rising behind the peaks */}
      <circle cx="1090" cy="126" r="88" fill="#F4B400" opacity={dark ? 0.85 : 0.9} />

      {/* Sky-blue mountain peaks */}
      <path
        d="M680 160 L820 56 L930 112 L1030 28 L1170 118 L1280 58 L1440 132 V160 Z"
        fill="#8FD0F2"
        opacity={dark ? 0.65 : 0.78}
      />
      {/* Subtle white snow caps */}
      <path d="M1030 28 L992 60 L1022 52 L1034 65 L1054 50 L1076 62 Z" fill="#FFFFFF" opacity={dark ? 0.45 : 0.85} />
      <path d="M820 56 L792 77 L812 72 L822 81 L838 71 Z" fill="#FFFFFF" opacity={dark ? 0.35 : 0.72} />
      <path d="M1280 58 L1256 75 L1272 72 L1284 80 L1302 68 Z" fill="#FFFFFF" opacity={dark ? 0.35 : 0.72} />

      {/* Earth-brown hill */}
      <path
        d="M420 160 C560 96, 760 88, 960 124 C1120 152, 1290 108, 1440 128 V160 Z"
        fill="#A4583C"
        opacity={dark ? 0.7 : 0.88}
      />

      {/* Forest-green hill */}
      <path
        d="M0 132 C160 92, 340 94, 520 126 C680 152, 820 112, 990 134 C1140 152, 1290 124, 1440 140 V160 H0 Z"
        fill="#1E9B47"
        opacity={dark ? 0.75 : 0.92}
      />

      {/* Winding river band along the bottom */}
      <path
        d="M0 148 C240 136, 420 156, 680 144 C940 132, 1180 152, 1440 142 V160 H0 Z"
        fill="#2FA6DE"
        opacity={dark ? 0.8 : 0.9}
      />
    </svg>
  );
}
