import { LucideIcon } from "lucide-react";

/**
 * A figure in brief: an icon in a circle, the number, a two-word name (round 2,
 * docs/ui/round-2-direction.md). For totals a page mentions in passing; a figure someone
 * acts on gets a StatCard.
 */
export function FigureChip({ label, value, icon: Icon }: { label: string; value: string; icon: LucideIcon }) {
  return (
    <div className="inline-flex items-center gap-3 rounded-pill border border-line bg-canvas pl-1.5 pr-5 py-1.5 min-h-12">
      <span className="w-9 h-9 rounded-full bg-surface text-ink-2 flex items-center justify-center" aria-hidden>
        <Icon size={16} />
      </span>
      <span className="leading-tight">
        <span className="block text-[17px] font-semibold text-ink tabular-nums">{value}</span>
        <span className="block text-xs text-muted">{label}</span>
      </span>
    </div>
  );
}
