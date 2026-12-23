export interface Column {
  key: string;
  /** Under the column; leave it empty to skip a label on a crowded axis. */
  label: string;
  value: number;
  /** The value as the reader should see it. */
  display: string;
  /** The first line of the tooltip and the row's name in the table. */
  name: string;
  /** A second line in the tooltip. */
  detail?: string;
  /** The day or hour now, still counting: its label is bold. */
  current?: boolean;
}

/** A round number at or above `max` for the top grid line, even, so the middle line of a count is whole. */
export function niceTop(max: number): number {
  if (max <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 3, 4, 6, 8, 10].find((m) => m * power >= max && (m * power) % 2 === 0) ?? 10) * power;
}

/** Two figures side by side would run into each other. */
const crowdedNear = (i: number, peak: number) => Math.abs(i - peak) < 2;

/**
 * Columns for one series over time (round 4). The day or hour now is brand green and the
 * earlier ones a paler green, so no legend; three quiet grid lines from zero; the highest column
 * and today's carry their figure and every column shows its own on hover or keyboard focus. The
 * same figures are in a table for a screen reader. Every value is a count or a sum the server
 * returned. `crowded`: every column has a label, so a tablet shows
 * every second one and a phone every fourth, counted back from the newest.
 */
export function ColumnChart({ columns, title, format, height = 230, unit, crowded = false }: { columns: Column[]; title: string; format: (value: number) => string; height?: number; unit: string; crowded?: boolean }) {
  const max = Math.max(0, ...columns.map((c) => c.value));
  const top = niceTop(max);
  const peak = columns.findIndex((c) => c.value === max && max > 0);
  return (
    <figure className="m-0">
      <div className="flex gap-3" aria-hidden>
        <div className="relative w-12 shrink-0 text-right text-[11px] text-muted tabular-nums" style={{ height }}>
          {[1, 0.5, 0].map((s) => (
            <span key={s} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - s) * 100}%` }}>{format(top * s)}</span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0" style={{ height }}>
          {[1, 0.5, 0].map((s) => (
            <span key={s} className={`absolute inset-x-0 border-t ${s === 0 ? "border-line-strong" : "border-line"}`} style={{ top: `${(1 - s) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end">
            {columns.map((c, i) => (
              <div key={c.key} tabIndex={0} className="group relative flex-1 min-w-0 h-full flex flex-col justify-end items-center rounded-md hover:bg-ink/[0.03]">
                {i === peak || (c.current && c.value > 0 && !crowdedNear(i, peak)) ? <span className="mb-1 text-[11px] font-semibold text-ink tabular-nums whitespace-nowrap group-hover:invisible">{c.display}</span> : null}
                <span
                  className={`bar-grow block w-3/5 max-w-8 rounded-t-lg ${c.current ? "bar-today" : "bar-earlier"} group-hover:brightness-90`}
                  style={{ height: c.value > 0 ? `max(3px, ${(c.value / top) * 100}%)` : 0, animationDelay: `${i * 20}ms` }}
                />
                <span
                  className={`pointer-events-none absolute z-10 top-0 rounded-xl bg-canvas border border-line shadow-[0_10px_30px_rgba(20,20,20,0.14)] px-3 py-2 text-left whitespace-nowrap opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity ${
                    i < columns.length / 2 ? "left-0" : "right-0"
                  }`}
                >
                  <span className="block text-[11px] text-muted">{c.name}</span>
                  <span className="block text-sm font-semibold text-ink tabular-nums">{c.display}</span>
                  {c.detail ? <span className="block text-[11px] text-muted">{c.detail}</span> : null}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex mt-2 pl-15 text-[11px] text-muted tabular-nums" aria-hidden>
        {columns.map((c, i) => {
          const back = columns.length - 1 - i;
          const shown = !crowded || back % 4 === 0 ? "" : back % 2 === 0 ? "hidden md:inline" : "hidden xl:inline";
          return (
            <span key={c.key} className={`flex-1 min-w-0 flex justify-center whitespace-nowrap ${c.current ? "font-semibold text-ink" : ""}`}><span className={shown}>{c.label}</span></span>
          );
        })}
      </div>
      {/* The wrapper is hidden, not the table: a table ignores a 1 px height and would lengthen the page. */}
      <div className="relative"><div className="sr-only"><table>
        <caption>{title}</caption>
        <thead><tr><th scope="col">When</th><th scope="col">{unit}</th></tr></thead>
        <tbody>
          {columns.map((c) => <tr key={c.key}><th scope="row">{c.name}</th><td>{c.display}{c.detail ? `, ${c.detail}` : ""}</td></tr>)}
        </tbody>
      </table></div></div>
    </figure>
  );
}
