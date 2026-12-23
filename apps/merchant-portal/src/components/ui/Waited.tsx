import { ClockAlert } from "lucide-react";

/** How long an order has waited. Amber, with a clock, when that is more than twice the store's usual time. */
export function Waited({ long, children, title }: { long: boolean; children: React.ReactNode; title?: string }) {
  return (
    <p title={title} className={`flex items-center gap-1 text-[15px] font-bold tabular-nums whitespace-nowrap ${long ? "text-warn" : "text-ink"}`}>
      {long ? <ClockAlert size={15} strokeWidth={2.2} className="shrink-0" aria-hidden /> : null}
      {children}
      {long ? <span className="sr-only">, longer than usual</span> : null}
    </p>
  );
}
