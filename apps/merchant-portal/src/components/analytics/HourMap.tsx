"use client";

import { useState } from "react";

export interface HourMapView {
  key: "requests" | "unanswered" | "road";
  label: string;
  /** What darker means, under the squares. */
  note: string;
  /** Monday to Sunday, 24 hours each. Null: too few to show. */
  values: (number | null)[][];
  /** The tooltip of each square, after its day and hour. */
  words: string[][];
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** One hue each, light to dark (docs: a magnitude is one hue). */
const HUE = { requests: "bg-brand-strong", unanswered: "bg-warn", road: "bg-info" };
const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * One square an hour of the week, darker for more, with one thing shown at a time. A square shows
 * its figure on hover, tap or keyboard focus, and the same figures are in a table for a screen
 * reader. On a phone the squares scroll sideways and the days stay in view.
 */
export function HourMap({ views }: { views: HourMapView[] }) {
  const [shown, setShown] = useState(views[0]!.key);
  const [at, setAt] = useState<{ day: number; hour: number } | null>(null);
  const view = views.find((v) => v.key === shown) ?? views[0]!;
  const top = Math.max(0, ...view.values.flat().map((v) => v ?? 0));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex max-w-full overflow-x-auto rounded-pill border border-line bg-canvas p-1" role="group" aria-label="What the squares show">
          {views.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={v.key === shown}
              onClick={() => setShown(v.key)}
              className={`press shrink-0 rounded-pill px-4 h-11 xl:h-9 text-sm font-medium ${v.key === shown ? "bg-ink text-on-ink" : "text-ink-2 hover:bg-surface"}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        {/* One place for the figure, so it is never cut off at the edge of the scrolling squares. */}
        <p className="text-sm text-ink-2 min-h-5 tabular-nums" aria-live="polite">
          {at ? <><span className="font-semibold text-ink">{DAY_NAMES[at.day]}, {clock(at.hour)}</span> · {view.words[at.day]![at.hour]}</> : "Point at a square, or tap it."}
        </p>
      </div>
      <div className="mt-4 overflow-x-auto pb-1" onPointerLeave={() => setAt(null)}>
        <div className="min-w-[600px]" aria-hidden>
          {DAYS.map((name, day) => (
            <div key={name} className="flex items-center gap-[3px] mb-[3px]">
              <span className="w-10 shrink-0 text-xs font-medium text-muted">{name}</span>
              {view.values[day]!.map((v, hour) => (
                <span
                  key={hour}
                  onPointerEnter={() => setAt({ day, hour })}
                  onPointerDown={() => setAt({ day, hour })}
                  className={`relative flex-1 h-8 rounded-md bg-ink/[0.05] ${at?.day === day && at.hour === hour ? "ring-2 ring-ink" : ""}`}
                >
                  {v ? <span className={`absolute inset-0 rounded-md ${HUE[view.key]}`} style={{ opacity: 0.12 + 0.88 * (v / top) }} /> : null}
                </span>
              ))}
            </div>
          ))}
          <div className="flex gap-[3px] text-[11px] text-muted tabular-nums">
            <span className="w-10 shrink-0" />
            {Array.from({ length: 24 }, (_, h) => <span key={h} className="flex-1 min-w-0 whitespace-nowrap">{h % 3 === 0 ? clock(h) : ""}</span>)}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted mt-3 border-t border-line pt-3">{view.note}</p>
      <div className="relative"><div className="sr-only"><table>
        <caption>{view.label} by weekday and hour</caption>
        <thead><tr><th scope="col">Day</th>{Array.from({ length: 24 }, (_, h) => <th key={h} scope="col">{clock(h)}</th>)}</tr></thead>
        <tbody>{DAY_NAMES.map((name, day) => <tr key={name}><th scope="row">{name}</th>{view.words[day]!.map((w, h) => <td key={h}>{w}</td>)}</tr>)}</tbody>
      </table></div></div>
    </div>
  );
}
