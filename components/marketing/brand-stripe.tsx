/** Four-color signature bar echoing the Eagles Elite seal: sun, sky, forest, earth. */
export default function BrandStripe({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-1 w-full overflow-hidden rounded-full ${className}`}>
      <span className="flex-1 bg-[#F4B400]" />
      <span className="flex-1 bg-[#8FD0F2]" />
      <span className="flex-1 bg-[#1E9B47]" />
      <span className="flex-1 bg-[#A4583C]" />
    </div>
  );
}
