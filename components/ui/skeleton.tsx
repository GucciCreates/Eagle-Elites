export type SkeletonVariant = 'default' | 'boarding-pass' | 'admin' | 'bar';

/**
 * The outline of what is loading, with a soft light passing over it. Colours
 * are variables (--sk-…, app/globals.css) so it fits the office's light screen too.
 */
export default function Skeleton({ variant = 'default' }: { variant?: SkeletonVariant }) {
  if (variant === 'boarding-pass') return <BoardingPass />;
  if (variant === 'admin') return <AdminPanels />;
  return <Cards />;
}

const Line = ({ className = '' }: { className?: string }) => <span className={`ee-sk-line ${className}`} />;

/** The student's ride card: who, the route with its stops, a seat, and the code to show. */
function BoardingPass() {
  return (
    <div aria-hidden="true" className="ee-sk-card p-4">
      <div className="ee-sk-box">
        <div className="flex">
          <div className="min-w-0 flex-1 space-y-3.5 p-4">
            <div className="flex items-center gap-3">
              <span className="h-11 w-11 shrink-0 rounded-full border-2 border-[var(--sk-line)]" />
              <span className="flex-1 space-y-2.5"><Line className="w-4/5" /><Line className="w-1/2" /></span>
            </div>
            <Line className="w-11/12" />
            <Line className="w-2/3" />
          </div>
          <div className="grid w-[6.75rem] shrink-0 place-items-center border-l border-[var(--sk-line)]">
            <svg viewBox="0 0 7 7" className="h-[4.6rem] w-[4.6rem] text-[var(--sk-block)]" fill="currentColor">
              <path d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 4h1v1H6zM5 5h1v1H5zM4 6h1v1H4zM6 6h1v1H6z" />
              <path d="M1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z" fill="var(--sk-bg)" />
            </svg>
          </div>
        </div>
        <div className="border-t border-dashed border-[var(--sk-line)]" />
        <div className="flex items-center gap-4 p-4">
          <div className="relative flex flex-1 items-center justify-between">
            <span className="absolute inset-x-1 h-0.5 bg-[var(--sk-line)]" />
            {[0, 1, 2].map((stop) => <span key={stop} className="relative h-4 w-4 rounded-full border-[3px] border-[var(--sk-block)] bg-[var(--sk-bg)]" />)}
          </div>
          <span className="h-9 w-20 rounded-lg border border-[var(--sk-line)] bg-[var(--sk-soft)]" />
        </div>
      </div>
    </div>
  );
}

/** The office's pages: four numbers, a map and a table. */
function AdminPanels() {
  return (
    <div aria-hidden="true" className="ee-sk-card p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-[1.15fr_1fr]">
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((tile) => (
            <div key={tile} className="ee-sk-box space-y-3 p-3.5 sm:p-4"><Line className="h-3.5 w-2/5" /><Line className="w-3/4" /></div>
          ))}
        </div>
        <div className="ee-sk-box hidden sm:block">
          <svg viewBox="0 0 240 130" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" fill="none">
            <path d="M0 40 240 92M0 98 150 0M40 130 120 0M96 130 216 0M180 130 240 60M0 10 90 130" stroke="var(--sk-line)" strokeWidth="2" />
            <path d="M34 104 80 62h74l48-38" stroke="var(--sk-block)" strokeWidth="4" strokeLinejoin="round" />
            <circle cx="34" cy="104" r="6" fill="var(--sk-block)" /><circle cx="202" cy="24" r="6" fill="var(--sk-block)" />
          </svg>
        </div>
      </div>
      <div className="ee-sk-box mt-3 divide-y divide-[var(--sk-line)]">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className={`grid grid-cols-[1.6fr_1.2fr_1fr] gap-4 px-4 py-3.5 sm:grid-cols-[1.6fr_1.2fr_1fr_0.7fr] ${row === 0 ? 'bg-[var(--sk-soft)]' : ''}`}>
            <Line className={row % 2 ? 'w-2/3' : 'w-4/5'} /><Line className={row % 3 ? 'w-3/4' : 'w-1/2'} /><Line className="w-1/2" /><Line className="hidden w-2/3 sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Anything else: two plain section cards. */
function Cards() {
  return (
    <div aria-hidden="true" className="space-y-4">
      {[0, 1].map((card) => (
        <div key={card} className="ee-sk-card space-y-4 p-5">
          <Line className="h-3.5 w-1/3" />
          <Line className="w-2/3" />
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            {[0, 1].map((box) => <div key={box} className="ee-sk-box space-y-3 p-4"><Line className="w-1/2" /><Line className="w-5/6" /></div>)}
          </div>
        </div>
      ))}
    </div>
  );
}
