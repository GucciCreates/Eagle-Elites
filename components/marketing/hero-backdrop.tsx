/**
 * Behind every hero: a faint street grid and a warm glow. Decoration only.
 * Heroes start behind the floating header (negative top margin), so this has
 * no visible edge under it.
 */
export default function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <div className="ee-street-grid absolute inset-0" />
      <div className="absolute inset-[-20%] opacity-70 blur-[70px]">
        <span className="ee-aurora-a absolute left-[58%] top-[10%] h-[56%] w-[46%] rounded-full bg-[radial-gradient(circle,rgba(232,187,64,0.4),transparent_65%)]" />
        <span className="ee-aurora-b absolute left-[8%] top-[52%] h-[40%] w-[40%] rounded-full bg-[radial-gradient(circle,rgba(232,187,64,0.2),transparent_65%)]" />
      </div>
    </div>
  );
}
