/**
 * Reports and the plate window (threat model PL-4, ADR 0011; messages, ADR 0021). Pure: no
 * database import, so the API's unit tests check every rule directly.
 */

export type ReportSideName = "PASSENGER" | "OPERATOR";

export const REPORT_CATEGORIES = [
  "UNSAFE_DRIVING",
  "WRONG_VEHICLE",
  "HARASSMENT",
  "THREAT_OR_VIOLENCE",
  "PAYMENT_DISPUTE",
  "NO_SHOW",
  "OFFENSIVE_MESSAGE",
  "OTHER",
] as const;
export type ReportCategoryName = (typeof REPORT_CATEGORIES)[number];

/**
 * What each side may report. A passenger reports how the operator drove, the
 * vehicle, and whether they came; an operator reports how a passenger behaved.
 * A passenger who did not come is already recorded at completion (NO_SHOW on
 * their request), so it is not a report.
 */
export const CATEGORIES_BY_SIDE: Record<ReportSideName, readonly ReportCategoryName[]> = {
  PASSENGER: ["UNSAFE_DRIVING", "WRONG_VEHICLE", "HARASSMENT", "THREAT_OR_VIOLENCE", "PAYMENT_DISPUTE", "NO_SHOW", "OTHER"],
  OPERATOR: ["HARASSMENT", "THREAT_OR_VIOLENCE", "PAYMENT_DISPUTE", "OTHER"],
};

export function categoryAllowed(side: ReportSideName, category: string): category is ReportCategoryName {
  return (CATEGORIES_BY_SIDE[side] as readonly string[]).includes(category);
}

/** Which kind of person a report or a block is about. */
export type ReportAboutName = "CUSTOMER" | "DRIVER" | "RIDER" | "AGENT" | "PHARMACY" | "STORE";

const FROM_A_WORKER = ["OFFENSIVE_MESSAGE", "HARASSMENT", "THREAT_OR_VIOLENCE", "PAYMENT_DISPUTE", "OTHER"] as const;

/**
 * What may be reported on a job where people can write to each other (ADR 0021): a ride, a
 * delivery, a shopping list or a pharmacy order. Event trips keep `CATEGORIES_BY_SIDE`: nobody
 * writes there. The apps' lists (`lib/reports.ts`) say the same; a test compares them.
 */
export const CATEGORIES_BY_ABOUT: Record<ReportAboutName, readonly ReportCategoryName[]> = {
  CUSTOMER: FROM_A_WORKER,
  DRIVER: ["UNSAFE_DRIVING", "WRONG_VEHICLE", "OFFENSIVE_MESSAGE", "HARASSMENT", "THREAT_OR_VIOLENCE", "PAYMENT_DISPUTE", "NO_SHOW", "OTHER"],
  RIDER: ["UNSAFE_DRIVING", ...FROM_A_WORKER],
  AGENT: FROM_A_WORKER,
  PHARMACY: FROM_A_WORKER,
  STORE: FROM_A_WORKER,
};

export function categoryAllowedAbout(about: ReportAboutName, category: string): category is ReportCategoryName {
  return (CATEGORIES_BY_ABOUT[about] as readonly string[]).includes(category);
}

/** Who an admin may hold: anyone who starts or takes jobs. A shop is hidden instead (Stores). */
export const HOLDABLE_ROLES = ["DRIVER", "RIDER", "ERRAND_AGENT", "CUSTOMER"] as const;
export const holdable = (role: string): boolean => (HOLDABLE_ROLES as readonly string[]).includes(role);

/** The longest note kept. Enough to say what happened; an admin follows up for more. */
export const REPORT_NOTE_MAX = 500;
export const REPORT_NOTE_MIN = 10;

/**
 * Reports one account may file in a day, counted in the database so the cap
 * holds across instances and restarts. A person reporting a bad night has room;
 * an account filing reports to knock operators off the platform does not.
 */
export const REPORTS_PER_DAY = 5;

/** A trip can be reported for this long after it leaves; older than that goes to support. */
export const REPORT_WINDOW_DAYS = 30;

/** Whether a trip that left (or was booked) at `at` can still be reported on `now`. */
export function withinReportWindow(at: Date, now: Date = new Date()): boolean {
  return now.getTime() - at.getTime() <= REPORT_WINDOW_DAYS * 86_400_000;
}

/** Why someone held by an admin over a report starts or takes nothing new. Says nothing of who reported. */
export function heldRefusal(holds: number): string | null {
  return holds > 0 ? "Your account is paused while our team reviews a report. Contact support." : null;
}

// ─── The plate near departure ─────────────────────────────────

/**
 * Hours before a group trip leaves that its passengers (and the share link)
 * see the vehicle's plate. Booking can be days ahead; the plate is what turns
 * "a white Quantum" into one operator who can be found. Two hours is time to
 * send the details to family before leaving home and to walk or take a taxi to
 * the pickup point; a passenger needs the plate only at the kerb.
 */
export const PLATE_WINDOW_HOURS = 2;

export function plateShownFrom(departAt: Date): Date {
  return new Date(departAt.getTime() - PLATE_WINDOW_HOURS * 3_600_000);
}

export function plateVisible(departAt: Date, now: Date = new Date()): boolean {
  return now.getTime() >= plateShownFrom(departAt).getTime();
}
