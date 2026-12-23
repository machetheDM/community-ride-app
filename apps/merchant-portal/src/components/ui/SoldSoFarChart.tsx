import { rand, saHour, type SoFar } from "@/lib/store-figures";
import { niceTop } from "./ColumnChart";

const clock = (at: Date) => at.toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" });

/**
 * Goods sold so far today against the same hours yesterday, a running total, on the green ground
 * (round 5). Today is the solid live line, yesterday a dashed pale one, named in the key above, so
 * neither colour nor a label at the end has to tell them apart. Hover shows both figures at an
 * hour; the same figures are in a table for a screen reader. Every point is a sum of deliveries.
 */
export function SoldSoFarChart({ points, className = "" }: { points: SoFar[]; className?: string }) {
  const last = points[points.length - 1];
  if (!last || points.length < 2) return null;
  const from = (points[0] as SoFar).at.getTime();
  const span = last.at.getTime() - from;
  const top = niceTop(Math.max(last.today, last.yesterday));
  const x = (p: SoFar) => ((p.at.getTime() - from) / span) * 100;
  const y = (v: number) => (1 - v / top) * 100;
  const path = (value: (p: SoFar) => number) => points.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(2)} ${y(value(p)).toFixed(2)}`).join("");
  const today = path((p) => p.today);
  // A label every hour, two or four, whichever leaves at most four before "Now".
  const every = [1, 2, 3, 4, 6].find((n) => span / 3_600_000 / n <= 4) ?? 6;
  return (
    <figure className={`m-0 ${className}`}>
      <div className="flex items-center gap-5 text-xs text-on-deep-muted" aria-hidden>
        <span className="flex items-center gap-2"><span className="w-5 h-[3px] rounded-pill bg-live" />Today</span>
        <span className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-on-deep-muted" />Yesterday, by the same time</span>
      </div>
      <div className="flex gap-3 mt-4" aria-hidden>
        <div className="relative flex-1 min-w-0 h-36">
          {[1, 0.5, 0].map((s) => <span key={s} className="absolute inset-x-0 border-t border-canvas/12" style={{ top: `${(1 - s) * 100}%` }} />)}
          <svg className="line-draw absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
            <path d={`${today}L100 100L0 100Z`} className="fill-live/12" />
            <path d={path((p) => p.yesterday)} className="stroke-on-deep-muted" strokeWidth={2} strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
            <path d={today} className="stroke-live" strokeWidth={3.5} vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute -right-1 w-2 h-2 -translate-y-1/2 rounded-full bg-on-deep-muted" style={{ top: `${y(last.yesterday)}%` }} />
          <span className="absolute -right-[7px] w-3.5 h-3.5 -translate-y-1/2 rounded-full bg-live ring-4 ring-live/25" style={{ top: `${y(last.today)}%` }} />
          {points.map((p, i) => {
            // Each point answers for the half-way to its neighbours.
            const left = i === 0 ? 0 : (x(points[i - 1] as SoFar) + x(p)) / 2;
            const right = i === points.length - 1 ? 100 : (x(p) + x(points[i + 1] as SoFar)) / 2;
            return (
              <span key={i} className="group absolute inset-y-0" style={{ left: `${left}%`, width: `${right - left}%` }}>
                <span className="absolute inset-y-0 border-l border-canvas/40 opacity-0 group-hover:opacity-100" style={{ left: `${right > left ? ((x(p) - left) / (right - left)) * 100 : 0}%` }} />
                <span className={`pointer-events-none absolute z-20 -top-2 rounded-xl bg-canvas text-ink shadow-card px-3 py-2 text-left whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity ${i < points.length / 2 ? "left-full ml-1" : "right-full mr-1"}`}>
                  <span className="block text-[11px] text-muted">By {clock(p.at)}</span>
                  <span className="block text-sm font-semibold tabular-nums">{rand(p.today)} today</span>
                  <span className="block text-xs text-muted tabular-nums">{rand(p.yesterday)} yesterday</span>
                </span>
              </span>
            );
          })}
        </div>
        <div className="relative w-14 shrink-0 h-36 text-[11px] text-on-deep-muted tabular-nums">
          {[1, 0.5, 0].map((s) => <span key={s} className="absolute left-0 -translate-y-1/2" style={{ top: `${(1 - s) * 100}%` }}>{rand(top * s)}</span>)}
        </div>
      </div>
      <div className="relative h-4 mt-2.5 mr-[68px] text-[11px] text-on-deep-muted tabular-nums" aria-hidden>
        {points.slice(0, -1).map((p, i) =>
          i % every === 0 && x(p) < 86 ? <span key={i} className={`absolute ${i ? "-translate-x-1/2" : ""}`} style={{ left: `${x(p)}%` }}>{String(saHour(p.at)).padStart(2, "0")}:00</span> : null
        )}
        <span className="absolute right-0 translate-x-1/2 font-semibold text-canvas">Now</span>
      </div>
      <div className="relative"><div className="sr-only"><table>
        <caption>Goods sold so far today, and yesterday by the same time</caption>
        <thead><tr><th scope="col">By</th><th scope="col">Today</th><th scope="col">Yesterday</th></tr></thead>
        <tbody>{points.map((p, i) => <tr key={i}><th scope="row">{clock(p.at)}</th><td>{rand(p.today)}</td><td>{rand(p.yesterday)}</td></tr>)}</tbody>
      </table></div></div>
    </figure>
  );
}
