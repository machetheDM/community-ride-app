import type { DailyCount, Forecast } from "@ride/db/forecast";
import { niceTop } from "@/components/ui/ColumnChart";

const dayName = (day: string, weekday = false) =>
  new Intl.DateTimeFormat("en-ZA", { ...(weekday ? { weekday: "short" as const } : {}), day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/**
 * Requests a day: the last four weeks as they happened, then the two weeks expected, with the band
 * eight in ten days should fall inside. The key above names the lines, hover shows each day's
 * figures, and the same figures are in a table for a screen reader.
 */
export function ForecastChart({ recent, forecast }: { recent: DailyCount[]; forecast: Forecast }) {
  const days = [
    ...recent.map((d) => ({ day: d.day, happened: true, value: d.count, low: d.count, high: d.count })),
    ...forecast.days.map((d) => ({ day: d.day, happened: false, value: d.expected, low: d.low, high: d.high })),
  ];
  const now = recent.length;
  const top = niceTop(Math.max(...days.map((d) => d.high)));
  const x = (i: number) => ((i + 0.5) / days.length) * 100;
  const y = (v: number) => (1 - v / top) * 100;
  const line = (from: number, to: number) => days.slice(from, to).map((d, i) => `${i ? "L" : "M"}${x(from + i).toFixed(2)} ${y(d.value).toFixed(2)}`).join("");
  const band = [...forecast.days.map((d, i) => `${x(now + i).toFixed(2)} ${y(d.high).toFixed(2)}`), ...forecast.days.map((d, i) => `${x(now + i).toFixed(2)} ${y(d.low).toFixed(2)}`).reverse()].join("L");
  const words = (d: (typeof days)[number]) => (d.happened ? `${d.value} requests` : `about ${Math.round(d.value)}, likely ${Math.round(d.low)} to ${Math.round(d.high)}`);
  return (
    <figure className="m-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-2" aria-hidden>
        <span className="flex items-center gap-2"><span className="w-5 h-[3px] rounded-pill bg-ink" />Happened</span>
        <span className="flex items-center gap-2"><span className="w-5 h-[3px] rounded-pill bg-brand" />Expected</span>
        <span className="flex items-center gap-2"><span className="w-5 h-3 rounded-[4px] bg-brand/20" />Where 8 in 10 days should fall</span>
      </div>
      <div className="flex gap-3 mt-4" aria-hidden>
        <div className="relative w-8 shrink-0 h-56 text-right text-[11px] text-muted tabular-nums">
          {[1, 0.5, 0].map((s) => <span key={s} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - s) * 100}%` }}>{top * s}</span>)}
        </div>
        <div className="relative flex-1 min-w-0 h-56">
          {[1, 0.5, 0].map((s) => <span key={s} className={`absolute inset-x-0 border-t ${s === 0 ? "border-line-strong" : "border-line"}`} style={{ top: `${(1 - s) * 100}%` }} />)}
          <svg className="line-draw absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
            <path d={`M${band}Z`} className="fill-brand/20" />
            <path d={line(0, now)} className="stroke-ink" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            <path d={line(now - 1, days.length)} className="stroke-brand" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute inset-y-0 border-l border-dashed border-muted" style={{ left: `${(now / days.length) * 100}%` }}>
            <span className="absolute -top-1 right-1.5 text-[11px] font-semibold text-ink-2">Today</span>
          </span>
          {days.map((d, i) => (
            <span key={d.day} className="group absolute inset-y-0" style={{ left: `${(i / days.length) * 100}%`, width: `${100 / days.length}%` }}>
              <span className="absolute inset-y-0 left-1/2 border-l border-ink/30 opacity-0 group-hover:opacity-100" />
              <span className={`absolute left-1/2 -translate-1/2 w-2 h-2 rounded-full ring-2 ring-canvas opacity-0 group-hover:opacity-100 ${d.happened ? "bg-ink" : "bg-brand"}`} style={{ top: `${y(d.value)}%` }} />
              <span className={`pointer-events-none absolute z-20 top-0 rounded-xl bg-canvas text-ink shadow-card border border-line px-3 py-2 text-left whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity ${i < days.length / 2 ? "left-full ml-1" : "right-full mr-1"}`}>
                <span className="block text-[11px] text-muted">{dayName(d.day, true)}</span>
                <span className="block text-sm font-semibold tabular-nums">{words(d)}</span>
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="relative h-4 mt-2 ml-11 text-[11px] text-muted tabular-nums" aria-hidden>
        {days.map((d, i) => ((i - now) % 7 === 0 ? <span key={d.day} className={`absolute -translate-x-1/2 whitespace-nowrap ${(i - now) % 14 === 0 ? "" : "hidden sm:inline"}`} style={{ left: `${x(i)}%` }}>{dayName(d.day)}</span> : null))}
      </div>
      <div className="relative"><div className="sr-only"><table>
        <caption>Requests a day: the last four weeks and the next two</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Requests</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.day}><th scope="row">{dayName(d.day, true)}</th><td>{words(d)}</td></tr>)}</tbody>
      </table></div></div>
    </figure>
  );
}
