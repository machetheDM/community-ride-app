/**
 * A ring gauge (round 3, the dashboard reference): how much of a whole is done, drawn rather
 * than typed. Both numbers come from the server; the percentage is only their ratio. With no
 * whole yet (nothing ordered today) the ring stays empty and says so instead of showing 0%.
 */
export function Ring({ value, total, label, caption, empty }: { value: number; total: number; label: string; caption: string; empty?: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <div className="flex items-center gap-4">
      <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={`${label}: ${value} of ${total}`} className="shrink-0">
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--color-sunken)" strokeWidth="9" />
        {total > 0 ? (
          <circle
            cx="44" cy="44" r={r} fill="none" stroke="var(--color-brand)" strokeWidth="9" strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - share)} transform="rotate(-90 44 44)"
            className="ring-draw" style={{ ["--ring-c" as string]: `${c}` }}
          />
        ) : null}
        <text x="44" y="50" textAnchor="middle" className="fill-ink text-[17px] font-semibold tabular-nums">
          {total > 0 ? `${Math.round(share * 100)}%` : "–"}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="text-xs text-muted mt-0.5">{total > 0 ? `${value} of ${total} ${caption}` : empty ?? `No ${caption} yet`}</p>
      </div>
    </div>
  );
}
