/** A spaza shop's awning, how the customer app shows a store: green and white, grey while it is closed. */
export function Awning({ stripes = 14, open, className = "" }: { stripes?: number; open: boolean; className?: string }) {
  return (
    <svg className={`block w-full ${className}`} viewBox={`0 0 ${stripes * 24} 26`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={open ? "awning-open" : "awning-closed"} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={open ? "[stop-color:var(--color-brand-strong)]" : "[stop-color:var(--color-line-strong)]"} />
          <stop offset="1" className={open ? "[stop-color:var(--color-brand-light)]" : "[stop-color:var(--color-line)]"} />
        </linearGradient>
      </defs>
      {Array.from({ length: stripes }, (_, i) => (
        <path key={i} d={`M${i * 24} 0H${i * 24 + 24.3}V16A12 9 0 0 1 ${i * 24} 16Z`} className={i % 2 ? "fill-canvas" : ""} fill={i % 2 ? undefined : `url(#${open ? "awning-open" : "awning-closed"})`} />
      ))}
    </svg>
  );
}
