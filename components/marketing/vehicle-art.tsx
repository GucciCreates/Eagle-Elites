export type VehicleKind = 'executive' | 'hiace' | 'coaster' | 'panther';

const PAINT = {
  executive: { top: '#f3e3bf', mid: '#d9bd83', low: '#a98a4d', trim: '#3a2d14' },
  hiace: { top: '#ffffff', mid: '#dfe4ea', low: '#a9b2bd', trim: '#1a212b' },
  panther: { top: '#7f93a8', mid: '#4a5d72', low: '#2a3847', trim: '#0f1720' },
  coaster: { top: '#ffffff', mid: '#e3e7ec', low: '#adb6c1', trim: '#26313e' },
} as const;

/** Side-view drawings of our vehicles, facing left. Decoration: the words beside them say the same. */
export default function VehicleArt({ kind, idPrefix = 'veh' }: { kind: VehicleKind; /** Keeps gradient ids apart when a vehicle is drawn twice. */ idPrefix?: string }) {
  const paint = PAINT[kind];
  const id = `${idPrefix}-${kind}`;
  return (
    <svg viewBox="0 0 320 168" aria-hidden="true" className="mx-auto h-auto w-full max-w-[19rem]">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={paint.top} /><stop offset="0.55" stopColor={paint.mid} /><stop offset="1" stopColor={paint.low} />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a5a6c" /><stop offset="0.45" stopColor="#1b2531" /><stop offset="1" stopColor="#0d131b" />
        </linearGradient>
        <radialGradient id={`${id}-lamp`}>
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.95" /><stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop offset="0" stopColor="#111315" stopOpacity="0.22" /><stop offset="1" stopColor="#111315" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="162" cy="148" rx="148" ry="11" fill={`url(#${id}-shadow)`} />
      {kind === 'hiace' ? <Hiace id={id} trim={paint.trim} /> : kind === 'panther' ? <Panther id={id} trim={paint.trim} /> : <Coaster id={id} trim={paint.trim} executive={kind === 'executive'} />}
    </svg>
  );
}

function Wheel({ x }: { x: number }) {
  return (
    <g className="ee-wheel">
      <circle cx={x} cy="132" r="21" fill="#0a0e14" />
      <circle cx={x} cy="132" r="16.5" fill="#171c23" stroke="#2c343f" strokeWidth="1.5" />
      <circle cx={x} cy="132" r="9.5" fill="#c7ced7" stroke="#8b95a2" strokeWidth="1.5" />
      {[0, 60, 120, 180, 240, 300].map((turn) => <circle key={turn} cx={x} cy="126.5" r="1.5" fill="#4a5462" transform={`rotate(${turn} ${x} 132)`} />)}
      <circle cx={x} cy="132" r="2.6" fill="#596474" />
    </g>
  );
}

function Coaster({ id, trim, executive }: { id: string; trim: string; executive: boolean }) {
  return (
    <g>
      {/* Roof air conditioner */}
      <path d="M150 27h72a6 6 0 0 1 6 6v3h-84v-3a6 6 0 0 1 6-6Z" fill={`url(#${id}-body)`} opacity="0.85" />
      {/* Body */}
      <path d="M14 118c0-19 2-34 7-49 5-18 11-35 29-35h236c12 0 18 7 18 18v74c0 5-3 8-8 8H22c-5 0-8-3-8-8v-8Z" fill={`url(#${id}-body)`} />
      {/* Windscreen */}
      <path d="M26 76c4-15 9-31 22-31h11v37H30c-4 0-5-2-4-6Z" fill={`url(#${id}-glass)`} />
      <path d="M33 74c3-10 6-20 12-24" stroke="#8fa3b8" strokeWidth="2" strokeLinecap="round" opacity="0.55" fill="none" />
      {/* Passenger windows */}
      <path d="M66 45h224a6 6 0 0 1 6 6v31H66V45Z" fill={`url(#${id}-glass)`} />
      {[104, 142, 180, 218, 256].map((x) => <path key={x} d={`M${x} 45v37`} stroke="#0a0f15" strokeWidth="3" />)}
      {executive
        ? [72, 110, 148, 186, 224, 262].map((x) => <path key={x} d={`M${x} 47h9c0 12-2 22-5 32h-4V47Z`} fill="#e8bb40" opacity="0.5" />)
        : [74, 112, 150, 188, 226, 264].map((x) => <path key={x} d={`M${x} 60c0-5 14-5 14 0v21h-14V60Z`} fill="#33414f" opacity="0.75" />)}
      <path d="M78 48h26l-16 32H70l8-32Zm114 0h20l-16 32h-20l16-32Z" fill="#fff" opacity="0.07" />
      {/* Door */}
      <path d="M66 45h34v82H66z" fill="none" stroke={trim} strokeOpacity="0.4" strokeWidth="1.5" />
      <path d="M94 96v9" stroke={trim} strokeWidth="2.5" strokeLinecap="round" opacity="0.65" />
      {/* Waistline */}
      <path d="M22 92h282" stroke={executive ? '#e8bb40' : trim} strokeWidth={executive ? 4 : 2.5} opacity={executive ? 1 : 0.45} />
      {executive && <path d="M18 100h286" stroke={trim} strokeWidth="1.5" opacity="0.5" />}
      <path d="M15 118h289v8c0 5-3 8-8 8H22c-5 0-8-3-8-8l1-8Z" fill={trim} opacity="0.32" />
      <Lights id={id} />
      <path d="M25 58c-8-1-13 3-13 10v9c0 3 2 4 4 4s4-1 4-4V66l6-2" fill="#141a22" stroke="#3a4552" strokeWidth="1" />
      <Wheel x={74} /><Wheel x={246} />
    </g>
  );
}

function Hiace({ id, trim }: { id: string; trim: string }) {
  return (
    <g>
      {/* Body with the high roof and short nose */}
      <path d="M26 120c0-14 1-22 8-29 9-9 18-32 28-49 9-15 20-20 37-20h164c17 0 25 8 27 24l5 46v34c0 5-3 8-8 8H34c-5 0-8-3-8-8v-6Z" fill={`url(#${id}-body)`} />
      <path d="M78 33c6-5 13-7 23-7h160c12 0 19 4 22 13H72l6-6Z" fill="#fff" opacity="0.55" />
      {/* Windscreen */}
      <path d="M47 82c8-13 16-30 25-38h15v40H50c-4 0-5 0-3-2Z" fill={`url(#${id}-glass)`} />
      <path d="M58 78c6-11 11-21 18-29" stroke="#8fa3b8" strokeWidth="2" strokeLinecap="round" opacity="0.55" fill="none" />
      {/* Side glass */}
      <path d="M94 44h40v40H94zM141 44h66v40h-66zM214 44h60c4 0 6 2 7 6l4 34h-71V44Z" fill={`url(#${id}-glass)`} />
      {[148, 172].map((x) => <path key={x} d={`M${x} 62c0-5 14-5 14 0v21h-14V62Z`} fill="#33414f" opacity="0.75" />)}
      {[222, 248].map((x) => <path key={x} d={`M${x} 62c0-5 14-5 14 0v21h-14V62Z`} fill="#33414f" opacity="0.75" />)}
      <path d="M106 45h18l-17 38H94l12-38Zm56 0h18l-17 38h-18l17-38Z" fill="#fff" opacity="0.07" />
      {/* Doors and the sliding rail */}
      <path d="M90 40v86M137 40v86M210 40v86" stroke={trim} strokeOpacity="0.4" strokeWidth="1.5" />
      <path d="M140 101h138" stroke={trim} strokeOpacity="0.5" strokeWidth="2" />
      <path d="M124 95h8m10 0h8" stroke={trim} strokeWidth="3" strokeLinecap="round" opacity="0.65" />
      <path d="M27 120h268v6c0 5-3 8-8 8H34c-5 0-8-3-8-8l1-6Z" fill={trim} opacity="0.32" />
      <g transform="translate(11 1)"><Lights id={id} /></g>
      <path d="M82 76c-7 0-11 2-11 7v6c0 3 2 4 4 4h8c2 0 3-1 3-3v-11l-4-3Z" fill="#141a22" stroke="#3a4552" strokeWidth="1" />
      <Wheel x={86} /><Wheel x={240} />
    </g>
  );
}

/** The Mercedes van: a proper bonnet, a tall straight roof and a long glazed side. */
function Panther({ id, trim }: { id: string; trim: string }) {
  return (
    <g>
      <path d="M20 122c0-15 1-22 10-26l33-12c9-21 17-38 26-49 6-8 13-11 24-11h172c12 0 18 6 19 17l3 45v40c0 5-3 8-8 8H28c-5 0-8-3-8-8v-4Z" fill={`url(#${id}-body)`} />
      <path d="M95 33c5-5 11-6 19-6h170c10 0 15 3 17 11H90l5-5Z" fill="#fff" opacity="0.22" />
      <path d="M70 83c8-17 15-31 23-39h17v39H70Z" fill={`url(#${id}-glass)`} />
      <path d="M80 79c5-11 10-20 16-28" stroke="#8fa3b8" strokeWidth="2" strokeLinecap="round" opacity="0.55" fill="none" />
      <path d="M117 44h36v39h-36zM160 44h132c5 0 7 2 7 7l2 32H160V44Z" fill={`url(#${id}-glass)`} />
      {[207, 254].map((x) => <path key={x} d={`M${x} 44v39`} stroke="#0a0f15" strokeWidth="3" />)}
      {[168, 187, 215, 234, 262, 280].map((x) => <path key={x} d={`M${x} 63c0-5 12-5 12 0v20h-12V63Z`} fill="#33414f" opacity="0.8" />)}
      <path d="M126 45h15l-15 38h-9V68l9-23Zm52 0h16l-16 38h-16l16-38Z" fill="#fff" opacity="0.08" />
      <path d="M113 40v86M156 40v86M207 86v40" stroke={trim} strokeOpacity="0.55" strokeWidth="1.5" />
      <path d="M160 100h142" stroke={trim} strokeOpacity="0.6" strokeWidth="2" />
      <path d="M143 94h8m10 0h8" stroke="#c7ced7" strokeWidth="3" strokeLinecap="round" opacity="0.75" />
      <path d="M31 96l33-11" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
      <path d="M21 120h286v6c0 5-3 8-8 8H28c-5 0-8-3-8-8l1-6Z" fill={trim} opacity="0.5" />
      <g transform="translate(5 2)"><Lights id={id} /></g>
      <path d="M104 77c-7 0-11 2-11 7v6c0 3 2 4 4 4h8c2 0 3-1 3-3V80l-4-3Z" fill="#141a22" stroke="#3a4552" strokeWidth="1" />
      <Wheel x={74} /><Wheel x={254} />
    </g>
  );
}

function Lights({ id }: { id: string }) {
  return (
    <g>
      <circle cx="20" cy="106" r="22" fill={`url(#${id}-lamp)`} />
      <path d="M18 99h13c3 0 4 2 4 4v5c0 2-1 4-4 4H16l2-13Z" fill="#fff6d8" stroke="#8d97a4" strokeWidth="1" />
    </g>
  );
}
