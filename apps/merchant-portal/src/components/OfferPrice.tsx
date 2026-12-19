import { Sparkles } from "lucide-react";
import type { CurrentOffer } from "@/lib/offer";
import { saDate } from "@/lib/offer";

/**
 * The membership offer as the server states it: "R300, now R150" and
 * "3 months free" (backlog R6). The figures and the sentence come from
 * `offerText` in @ride/db/membership; this component only lays them out, with
 * the normal joining fee struck through while an offer runs.
 */
export function OfferPrice({ offer, compact = false }: { offer: CurrentOffer; compact?: boolean }) {
  if (!offer.schedule || !offer.text) {
    return <p className="text-sm text-danger">No fee plan is in force. Set one on the Fees and offer page before approving members.</p>;
  }
  const { schedule, promotion, text } = offer;
  const discounted = promotion !== null && promotion.joiningFee < schedule.joiningFee;
  const [normal, now] = discounted ? text.joining.split(", now ") : [text.joining, null];
  return (
    <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2"}`} aria-label={`Joining fee ${text.joining}. Administration fee ${text.adminFeeMonthly}${text.adminFee ? `, ${text.adminFee}` : ""}.`}>
      <div className="rounded-panel border border-line bg-canvas p-4 md:p-5">
        <p className="text-xs font-medium text-muted">Joining fee, once</p>
        <p className="mt-2 flex items-baseline gap-2 flex-wrap">
          {now ? (
            <>
              <span className="text-lg text-muted line-through tabular-nums">{normal}</span>
              <span className="text-[28px] leading-none font-semibold text-ink tabular-nums">now {now}</span>
            </>
          ) : (
            <span className="text-[28px] leading-none font-semibold text-ink tabular-nums">{normal}</span>
          )}
        </p>
        <p className="sr-only">{text.joining}</p>
      </div>
      <div className="rounded-panel border border-line bg-canvas p-4 md:p-5">
        <p className="text-xs font-medium text-muted">Administration fee</p>
        <p className="mt-2 flex items-baseline gap-2 flex-wrap">
          <span className="text-[28px] leading-none font-semibold text-ink tabular-nums">{text.adminFeeMonthly}</span>
          {text.adminFee && (
            <span className="inline-flex items-center gap-1 rounded-pill bg-brand-soft text-brand text-sm font-semibold px-3 py-1">
              <Sparkles size={14} aria-hidden /> {text.adminFee}
            </span>
          )}
        </p>
      </div>
      {promotion && (
        <p className="text-xs text-muted sm:col-span-2">
          {promotion.name}: for members approved from {saDate(promotion.startsAt)} until {saDate(promotion.endsAt)}. They keep these terms after it ends.
        </p>
      )}
    </div>
  );
}
