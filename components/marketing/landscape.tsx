/**
 * Layered landscape silhouette echoing the Eagles Elite seal: gold sun, snow
 * peaks, earth hill, forest hill and river. It keeps its proportions at every
 * width; phones see the right-hand side, where the sun and peaks are.
 */
export default function Landscape({ tone = 'light', className = '' }: { tone?: 'light' | 'dark'; className?: string }) {
  return (
    <svg
      viewBox="0 0 1440 160"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
      className={`pointer-events-none block h-24 w-full sm:aspect-[9/1] sm:h-auto ${tone === 'dark' ? 'opacity-40' : ''} ${className}`}
    >
      <circle cx="1122" cy="92" r="66" fill="#F4B400" />

      <path d="M680 160 L820 56 L930 112 L1030 28 L1170 118 L1280 58 L1440 132 V160 Z" fill="#A9DAF4" />
      <path d="M1030 28 L992 60 L1022 52 L1034 65 L1054 50 L1076 62 Z" fill="#FFFFFF" />
      <path d="M820 56 L792 77 L812 72 L822 81 L838 71 Z" fill="#FFFFFF" />
      <path d="M1280 58 L1256 75 L1272 72 L1284 80 L1302 68 Z" fill="#FFFFFF" />

      <path d="M420 160 C560 96, 760 88, 960 124 C1120 152, 1290 108, 1440 128 V160 Z" fill="#B5694D" />
      <path d="M0 132 C160 92, 340 94, 520 126 C680 152, 820 112, 990 134 C1140 152, 1290 124, 1440 140 V160 H0 Z" fill="#2FA356" />
      <path d="M0 148 C240 136, 420 156, 680 144 C940 132, 1180 152, 1440 142 V160 H0 Z" fill="#45AFE1" />
    </svg>
  );
}
