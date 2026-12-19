/**
 * Orders per hour today, as lollipop bars (round 3, the dashboard reference's week chart). One
 * bar per hour from 06:00 to 21:00, South African time; each height is a count the server
 * returned. The hour now is marked in brand green; an hour with no orders is a dot on the line.
 */
export function HourBars({ counts, nowHour }: { counts: Record<number, number>; nowHour: number }) {
  const hours = Array.from({ length: 16 }, (_, i) => i + 6);
  const max = Math.max(1, ...hours.map((h) => counts[h] ?? 0));
  const total = hours.reduce((sum, h) => sum + (counts[h] ?? 0), 0);
  return (
    <figure className="m-0">
      <div className="flex items-end justify-between gap-1 h-36" role="img"
        aria-label={`Orders per hour today, ${total} in all`}>
        {hours.map((h, i) => {
          const n = counts[h] ?? 0;
          const height = n === 0 ? 0 : Math.max(10, Math.round((n / max) * 100));
          const now = h === nowHour;
          return (
            <div key={h} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
              {n > 0 ? <span className="text-[11px] font-semibold text-ink tabular-nums">{n}</span> : null}
              <div className="w-full flex justify-center items-end" style={{ height: `${height}%` }}>
                <div className={`bar-grow w-[3px] h-full rounded-full ${now ? "bg-brand" : "bg-ink-2"}`} style={{ animationDelay: `${i * 25}ms` }} />
              </div>
              <span className={`w-3 h-3 rounded-full border-2 ${now ? "bg-brand border-brand" : n > 0 ? "bg-canvas border-ink-2" : "bg-canvas border-line-strong"}`} />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between mt-2 text-[11px] text-muted tabular-nums">
        {hours.map((h) => <span key={h} className="flex-1 text-center">{h % 3 === 0 ? `${String(h).padStart(2, "0")}:00` : ""}</span>)}
      </div>
      <figcaption className="sr-only">Orders per hour today</figcaption>
    </figure>
  );
}
