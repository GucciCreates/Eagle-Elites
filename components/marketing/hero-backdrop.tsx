import Landscape from '@/components/marketing/landscape';

/**
 * Brand Landscape hero backdrop: soft sky-to-paper wash, subtle sun glow, and
 * the layered silhouette echoing the Eagles Elite seal along the bottom edge.
 */
export default function HeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#EAF6FD] via-[#F5FAFD] to-[#FBFAF6]"
    >
      <div className="absolute right-[6%] top-[-6%] h-[28rem] w-[36rem] rounded-full bg-[radial-gradient(closest-side,rgba(244,180,0,0.18),transparent)] blur-2xl" />
      <div className="absolute inset-x-0 bottom-0">
        <Landscape tone="light" />
      </div>
    </div>
  );
}
