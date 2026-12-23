export interface Stage {
  key: string;
  title: string;
  count: number;
  /** Under the title, such as the goods in it. */
  note?: string;
  href?: string;
}

/**
 * The stages of an order as stops on one route, each with how many orders stand there (round 5).
 * `new` is live green, the stage that waits for a first answer. On the green ground, as on the
 * board, it runs the width of the board's columns.
 */
export function StageRoute({ stages, ground }: { stages: Stage[]; ground: "sheet" | "deep" }) {
  const deep = ground === "deep";
  return (
    <ol className={`grid grid-cols-4 ${deep ? "lg:gap-x-4 xl:gap-x-5" : ""}`} aria-label="Orders by stage">
      {stages.map((s, i) => {
        const inside = (
          <>
            <span
              key={s.count}
              className={`count-pop shrink-0 rounded-full flex items-center justify-center font-display font-extrabold tabular-nums w-12 h-12 text-[19px] ${
                deep ? "bg-live text-ink lg:w-[54px] lg:h-[54px] lg:text-[23px]" : s.key === "new" ? "orb-new text-ink" : "orb text-on-ink"
              }`}
            >
              {s.count}
            </span>
            <span>
              <span className={deep ? "block text-xs font-semibold lg:font-display lg:font-extrabold lg:text-[18px] lg:tracking-[-0.02em] lg:leading-tight" : "block text-[13px] text-muted"}>{s.title}</span>
              {s.note ? <span className="hidden lg:block text-[13px] text-on-deep-muted tabular-nums">{s.note}</span> : null}
            </span>
          </>
        );
        const layout = `flex flex-col items-center gap-2.5 text-center ${deep ? "lg:flex-row lg:gap-3.5 lg:text-left" : ""}`;
        return (
          <li key={s.key} className={`relative ${deep ? "lg:flex lg:items-center lg:gap-3.5" : ""}`}>
            {s.href ? <a href={s.href} className={`press rounded-xl ${layout}`}>{inside}</a> : <div className={layout}>{inside}</div>}
            {/* The road to the next stop: between the circles, and on the wide board after the name. */}
            {i < stages.length - 1 ? (
              <span
                aria-hidden
                className={`absolute h-1 rounded-pill top-[22px] left-[calc(50%+31px)] w-[calc(100%-62px)] ${deep ? "bg-live lg:static lg:w-auto lg:flex-1 lg:h-[5px] lg:-mr-2" : i === 0 ? "route-new" : "route-on"}`}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
