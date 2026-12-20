import "server-only";
import { feeScheduleAt, offerText, promotionAt, type FeeScheduleTerms, type OfferText, type PromotionTerms } from "@ride/db/membership";
import { prisma } from "./prisma";

export interface CurrentOffer {
  schedule: FeeScheduleTerms | null;
  promotion: PromotionTerms | null;
  text: OfferText | null;
}

/**
 * The normal plan and the offer running now, read from the database on every
 * render. Every price the console shows comes from here: none is typed into a
 * screen (backlog R6).
 */
export async function currentOffer(now: Date = new Date()): Promise<CurrentOffer> {
  const schedule = await feeScheduleAt(prisma, now);
  const promotion = await promotionAt(prisma, now);
  return { schedule, promotion, text: schedule ? offerText(schedule, promotion) : null };
}

/** A date as South Africans write it: 19 Dec 2026. */
export function saDate(at: Date): string {
  return new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }).format(at);
}

/** The value an `<input type="datetime-local">` shows for `at`, in South African time. */
export function sastInput(at: Date): string {
  return new Date(at.getTime() + 2 * 60 * 60_000).toISOString().slice(0, 16);
}

/** Rands to the cent, with a thousands space: R1 234.50. */
export function rands(n: number): string {
  const sign = n < 0 ? "−" : "";
  const [whole, cents] = Math.abs(n).toFixed(2).split(".");
  return `${sign}R${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}.${cents}`;
}
