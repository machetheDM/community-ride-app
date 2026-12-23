import { DOOR, GRID, HEAD, HOME, NODE, PIN, ROUTE, SIDE_ROAD, START, STREET } from "./k-route";

/**
 * The K route, Kasi Move's logo, for the green ground: a white street, and the live route that
 * turns off it to a home. The parts are the customer app's (`k-route.ts` is the same file, held
 * so by scripts/check-app-look.mjs). Decoration: the product's name is always written beside it.
 */
export function KMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} fill="none" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden>
      <path d={STREET} className="stroke-canvas" strokeWidth={112} strokeLinecap="round" />
      <path d={SIDE_ROAD} className="stroke-canvas" strokeWidth={112} />
      <path d={ROUTE} className="stroke-deep" strokeWidth={152} strokeLinecap="round" />
      <path d={ROUTE} className="stroke-live" strokeWidth={112} strokeLinecap="round" />
      <path d={ROUTE} className="stroke-brand-strong" strokeWidth={16} />
      <circle cx={NODE.x} cy={NODE.y} r={20} className="fill-brand-strong" />
      <circle cx={START.x} cy={START.y} r={34} className="fill-deep" />
      <circle cx={START.x} cy={START.y} r={15} className="fill-canvas" />
      <path d={PIN} className="fill-live stroke-live" strokeWidth={16} />
      <circle cx={HEAD.x} cy={HEAD.y} r={110} className="fill-deep" />
      <path d={HOME} className="fill-canvas stroke-canvas" strokeWidth={10} />
      <path d={DOOR} className="fill-spark" />
    </svg>
  );
}
