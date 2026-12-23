/** A spaza shop's awning, how the customer app shows a store: green and white, grey while it is closed. */
export function Awning({ stripes = 14, open, className = "" }: { stripes?: number; open: boolean; className?: string }) {
  return (
    <svg className={`block w-full ${className}`} viewBox={`0 0 ${stripes * 24} 26`} preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: stripes }, (_, i) => (
        <path key={i} d={`M${i * 24} 0H${i * 24 + 24.3}V16A12 9 0 0 1 ${i * 24} 16Z`} className={i % 2 ? "fill-canvas" : open ? "fill-brand-strong" : "fill-line-strong"} />
      ))}
    </svg>
  );
}
