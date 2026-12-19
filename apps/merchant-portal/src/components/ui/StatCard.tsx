import { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  color: "amber" | "blue" | "emerald" | "purple" | "red" | "cyan";
}

/** The icon carries the colour; the number stays ink so a row of stats reads as one set. */
const colorMap = {
  amber: "text-warn bg-warn-soft",
  blue: "text-info bg-info-soft",
  emerald: "text-ok bg-ok-soft",
  purple: "text-violet bg-violet-soft",
  red: "text-danger bg-danger-soft",
  cyan: "text-info bg-info-soft",
};

/**
 * One figure: a round icon chip, the number large, its name under it. Figures are a
 * snapshot taken when the page rendered, so they do not count up on screen
 * (docs/ui/round-2-direction.md); AutoRefresh reloads them.
 */
export function StatCard({ label, value, sub, icon: Icon, color }: StatCardProps) {
  return (
    <div className="rounded-panel border border-line bg-canvas p-5 md:p-6 shadow-[0_1px_2px_rgba(20,20,20,0.04)]">
      <span className={`${colorMap[color]} w-10 h-10 rounded-full flex items-center justify-center`} aria-hidden>
        <Icon size={18} />
      </span>
      <p className="text-[30px] leading-none font-semibold text-ink mt-5 tabular-nums tracking-tight">{value}</p>
      <p className="text-muted text-sm font-medium mt-2">{label}</p>
      {sub && <p className="text-muted text-xs mt-1">{sub}</p>}
    </div>
  );
}
