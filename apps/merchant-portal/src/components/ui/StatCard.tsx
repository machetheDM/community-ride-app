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

export function StatCard({ label, value, sub, icon: Icon, color }: StatCardProps) {
  return (
    <div className="rounded-xl border border-line bg-canvas p-5 shadow-[0_1px_2px_rgba(20,20,20,0.04)]">
      <div className="flex items-center justify-between">
        <p className="text-muted text-sm font-medium">{label}</p>
        <span className={`${colorMap[color]} p-2 rounded-lg`}>
          <Icon size={16} />
        </span>
      </div>
      <p className="text-[28px] leading-none font-semibold text-ink mt-4 tabular-nums tracking-tight">{value}</p>
      {sub && <p className="text-muted text-xs mt-2">{sub}</p>}
    </div>
  );
}
