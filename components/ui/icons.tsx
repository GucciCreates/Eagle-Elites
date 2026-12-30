import type { SVGProps } from 'react';

/** Consistent 24px line icons (inherit colour via `currentColor`). */
export type IconName =
  | 'ticket'
  | 'calendar'
  | 'chat'
  | 'receipt'
  | 'lifebuoy'
  | 'gift'
  | 'bus'
  | 'van'
  | 'car'
  | 'shield'
  | 'pin'
  | 'clock'
  | 'check'
  | 'home'
  | 'route'
  | 'wallet'
  | 'help'
  | 'user'
  | 'bell'
  | 'users'
  | 'chart'
  | 'settings'
  | 'megaphone'
  | 'gps'
  | 'clipboard'
  | 'copy'
  | 'trash'
  | 'logout'
  | 'sun'
  | 'moon'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up-right'
  | 'navigate'
  | 'phone'
  | 'mail'
  | 'search'
  | 'snow'
  | 'plus'
  | 'whatsapp'
  | 'seat'
  | 'fuel'
  | 'tyre'
  | 'bulb'
  | 'brake'
  | 'mirror'
  | 'alert'
  | 'wrench'
  | 'play'
  | 'close'
  | 'camera'
  | 'flag'
  | 'star'
  | 'lock'
  | 'swap'
  | 'minus-circle'
  | 'list'
  | 'menu'
  | 'layers'
  | 'minus'
  | 'expand'
  | 'filter'
  | 'wheel'
  | 'undo'
  | 'timer'
  | 'walk'
  | 'skip'
  | 'check-circle'
  | 'shifts'
  | 'van-log'
  | 'bolt'
  | 'refresh';

const PATHS: Record<IconName, string> = {
  ticket: 'M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4V8Zm11-2v12',
  calendar: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 4h16M8 3v4m8-4v4m-8 8h2m4 0h2',
  chat: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 3.5V17H6a2 2 0 0 1-2-2V6Zm4 4h8m-8 3h5',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3',
  lifebuoy: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-6.4 3.4 3.6-3.6m5.6-5.6 3.6-3.6m0 12.8-3.6-3.6M8.8 8.8 5.2 5.2',
  gift: 'M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Zm-1-4h18v4H3V7Zm9 0v14m0-14S10.5 3 8 3.5 7 7 12 7Zm0 0s1.5-4 4-3.5S17 7 12 7Z',
  bus: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12H5V5Zm0 7h14M8 17v3m8-3v3M8 14.5h.01M16 14.5h.01M5 7H3m18 0h-2',
  van: 'M3 7a2 2 0 0 1 2-2h10l5 5v6a1 1 0 0 1-1 1H3V7Zm0 4h17M15 5v6M7 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  car: 'M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11m-14 0h14a1 1 0 0 1 1 1v4H4v-4a1 1 0 0 1 1-1Zm2 5v2m10-2v2M7.5 13.5h.01m9 0h.01',
  shield: 'M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-4',
  pin: 'M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  home: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5Z',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12-10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16',
  wallet: 'M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2Zm12 7.5h.01',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.5-11.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6m0 3h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0-1-5.8M17 14a5 5 0 0 1 4 5',
  chart: 'M4 20h16M7 16v-4m5 4V8m5 8v-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.5 7.5 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4A7.4 7.4 0 0 0 7.8 6.7l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.4 7.4 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z',
  megaphone: 'M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1Zm4 5 1.5 5H12l-1-4.5M19 9.5a3 3 0 0 1 0 5',
  gps: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm0-4a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-12v2m0 14v2M3 12h2m14 0h2',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  clipboard: 'M9 4h6v3H9V4Zm-2 1H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1m-8 8 2 2 4-4',
  trash: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  logout: 'M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4m-4 4h10',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-13v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  'arrow-right': 'M5 12h14m-5-5 5 5-5 5',
  'arrow-left': 'M19 12H5m5-5-5 5 5 5',
  'arrow-up-right': 'M7 17 17 7m-8 0h8v8',
  navigate: 'M20.5 3.5 3.5 10.6l7 2.9 2.9 7 7.1-17Z',
  phone: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z',
  mail: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11Zm.5.5L12 12.5 19.5 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4',
  snow: 'M12 3v18m-7.8-4.5 15.6-9m-15.6 0 15.6 9M9.5 4.5 12 7l2.5-2.5m-5 15L12 17l2.5 2.5',
  plus: 'M12 5v14m-7-7h14',
  whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z',
  seat: 'M7 4h7a2 2 0 0 1 2 2v7H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 9v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3M8 17v3m8-3v3',
  fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10m0-2 3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3',
  tyre: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-12v6m0 6v6M3 12h6m6 0h6',
  bulb: 'M9 18h6m-5 3h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3Z',
  brake: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm0-4a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4.5 5.5a10 10 0 0 0 0 13m15-13a10 10 0 0 1 0 13',
  mirror: 'M5 9a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9Zm7 5v6m-3 0h6',
  alert: 'M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4m0 3.5h.01',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.4-.6-.6-2.4 2.4-2.4Z',
  play: 'M8 5v14l11-7L8 5Z',
  close: 'M6 6l12 12M18 6 6 18',
  camera: 'M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  swap: 'M7 5 3.5 8.5 7 12M3.5 8.5H18M17 12l3.5 3.5L17 19m3.5-3.5H6',
  'minus-circle': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-9h8',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  layers: 'M12 4 3.5 8.5 12 13l8.5-4.5L12 4Zm-8.5 9L12 17.5l8.5-4.5',
  minus: 'M5 12h14',
  expand: 'M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4',
  filter: 'M4 5h16l-6 8v6l-4-2v-4L4 5Z',
  wheel: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-6.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3.3 10.5 9.5 12m11.2-1.5L14.5 12M12 14.5V21',
  undo: 'M8.5 5 4 9.5 8.5 14M4.5 9.5H15a5 5 0 0 1 0 10h-3',
  timer: 'M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm0-11.5v4l2.5 1.5M9.5 2.5h5M12 2.5V6m6.5.5-1.4 1.4',
  walk: 'M13 5.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM9 22l2.2-6.5L9.5 13l1-5.5L7 9.5 6 13m4.5-5.5 2.5.5 2 3 3 1.2M11.2 15.5l3.3 2 1.5 4.5',
  skip: 'M4 6v12l7-6-7-6Zm8 0v12l7-6-7-6Zm8.5 0v12',
  'check-circle': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-8.8 2.8 2.8 5.2-5.5',
  shifts: 'M11 20H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3.5M4 10h16M8 3v4m8-4v4m1 14a4.25 4.25 0 1 0 0-8.5 4.25 4.25 0 0 0 0 8.5Zm0-6.3v2.1l1.4 1',
  'van-log': 'M11.5 17H4V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v3.5M4 10.5h9M7 17v2.5M7 13.8h.01M4 7H2.5m18 0H19m-4.5 5H20a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-5.5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Zm1.3-1.2h2.9V13h-2.9v-2.2Zm-.2 5.7 1.2 1.2 2-2.2',
  bolt: 'M13 3 5 13.5h6L10 21l9-11h-6.5L13 3Z',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4L20 9.2M20 4.5v4.7h-4.7',
  lock: 'M7 11h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Zm1.5 0V8a3.5 3.5 0 0 1 7 0v3',
  star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z',
};

export default function Icon({
  name,
  size = 20,
  className,
  ...props
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  // WhatsApp's own mark is a solid shape, so it is filled instead of outlined.
  if (name === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false" className={className} {...props}>
        <path d={PATHS.whatsapp} />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...props}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Rounded tile that frames an icon, used for feature lists and stat cards. */
export function IconTile({
  name,
  tone = 'gold',
  className = '',
}: {
  name: IconName;
  tone?: 'gold' | 'green' | 'blue' | 'red' | 'neutral';
  className?: string;
}) {
  const tones = {
    gold: 'border-[var(--p-sun)]/30 bg-[var(--p-sun-soft)] text-[var(--p-sun-ink)]',
    green: 'border-[var(--p-good)]/20 bg-[var(--p-good-soft)] text-[var(--p-good-ink)]',
    blue: 'border-[var(--p-river)]/20 bg-[var(--p-river-soft)] text-[var(--p-river)]',
    red: 'border-[var(--p-bad)]/20 bg-[var(--p-bad-soft)] text-[var(--p-bad)]',
    neutral: 'border-[var(--p-line)] bg-[var(--p-inset)] text-[var(--p-ink)]',
  } as const;
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone]} ${className}`}>
      <Icon name={name} size={20} />
    </span>
  );
}
