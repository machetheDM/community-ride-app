/**
 * Reports as the apps see them (threat model PL-4 and MS-1, ADR 0011 and 0021). The server decides
 * who the other person is and refuses a reason that does not fit them; these lists only keep the
 * screen from offering one. The same file is in both apps, and a test holds the lists to the
 * server's (`report-reasons.test.ts`).
 */

/** Event trips: which side of the trip the caller is on. */
export type ReportSide = "PASSENGER" | "OPERATOR";
/** Every other job: who the report is about. */
export type ReportAbout = "CUSTOMER" | "DRIVER" | "RIDER" | "AGENT" | "PHARMACY" | "STORE";

interface Reason {
  value: string;
  label: string;
}

const HARASSMENT = { value: "HARASSMENT", label: "Harassment or abuse" };
const THREAT = { value: "THREAT_OR_VIOLENCE", label: "A threat or violence" };
const MESSAGE = { value: "OFFENSIVE_MESSAGE", label: "An offensive or unwanted message" };
const DRIVING = { value: "UNSAFE_DRIVING", label: "Unsafe driving" };
const OTHER = { value: "OTHER", label: "Something else" };
const payment = (label: string) => ({ value: "PAYMENT_DISPUTE", label });

export const REPORT_CATEGORIES: Record<ReportSide, Reason[]> = {
  PASSENGER: [
    DRIVING,
    { value: "WRONG_VEHICLE", label: "The vehicle or plate did not match" },
    HARASSMENT,
    THREAT,
    payment("Asked for more than agreed"),
    { value: "NO_SHOW", label: "The operator did not come" },
    OTHER,
  ],
  OPERATOR: [HARASSMENT, THREAT, payment("Did not pay what was agreed"), OTHER],
};

export const REASONS_ABOUT: Record<ReportAbout, Reason[]> = {
  CUSTOMER: [MESSAGE, HARASSMENT, THREAT, payment("Did not pay what was agreed"), OTHER],
  DRIVER: [
    DRIVING,
    { value: "WRONG_VEHICLE", label: "The vehicle or plate did not match" },
    MESSAGE,
    HARASSMENT,
    THREAT,
    payment("Asked for more than agreed"),
    { value: "NO_SHOW", label: "The driver did not come" },
    OTHER,
  ],
  RIDER: [DRIVING, MESSAGE, HARASSMENT, THREAT, payment("Asked for more than agreed"), OTHER],
  AGENT: [MESSAGE, HARASSMENT, THREAT, payment("Money: the prices, the deposit or the change"), OTHER],
  PHARMACY: [MESSAGE, HARASSMENT, THREAT, payment("Money: the price or the deposit"), OTHER],
  STORE: [MESSAGE, HARASSMENT, THREAT, payment("Money: the price or what was charged"), OTHER],
};

export const REPORT_NOTE_MIN = 10;
export const REPORT_NOTE_MAX = 500;

/** One of my reports (GET /api/reports/mine): received or reviewed, never the outcome. */
export interface MyReport {
  id: string;
  category: string;
  status: "RECEIVED" | "REVIEWED";
  about: ReportAbout | null;
  rideId: string | null;
  tripRequestId: string | null;
  orderId: string | null;
  errandId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** A job two people are on, as the API names it. */
export type JobKind = "ride" | "order" | "errand";
/** Which person on that job, as the API names them. */
export type PersonOnJob = "RIDER" | "STORE" | "PAYEE" | "CUSTOMER";

/** What a block means to the person pressing it (ADR 0021), before they press it. */
export function blockWarning(about: ReportAbout): string {
  const same = "They are not told. A job already under way is still finished. You can undo this in Profile, under Blocked people.";
  if (about === "PHARMACY") {
    return `This is our only partner pharmacy. While it is blocked you cannot send it an order, and its messages and calls to you stop. ${same}`;
  }
  if (about === "CUSTOMER") return `You will not be offered their jobs again, and neither of you can write to or call the other in the app. ${same}`;
  return `You will not be matched again, and neither of you can write to or call the other in the app. You may wait longer for the next one. ${same}`;
}
