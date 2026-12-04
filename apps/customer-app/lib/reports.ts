/**
 * Reports as the app sees them (threat model PL-4). The server decides which
 * side the caller is on and refuses a category that side cannot use; these
 * lists only keep the screen from offering one.
 */

export type ReportSide = "PASSENGER" | "OPERATOR";

export const REPORT_CATEGORIES: Record<ReportSide, { value: string; label: string }[]> = {
  PASSENGER: [
    { value: "UNSAFE_DRIVING", label: "Unsafe driving" },
    { value: "WRONG_VEHICLE", label: "The vehicle or plate did not match" },
    { value: "HARASSMENT", label: "Harassment or abuse" },
    { value: "THREAT_OR_VIOLENCE", label: "A threat or violence" },
    { value: "PAYMENT_DISPUTE", label: "Asked for more than agreed" },
    { value: "NO_SHOW", label: "The operator did not come" },
    { value: "OTHER", label: "Something else" },
  ],
  OPERATOR: [
    { value: "HARASSMENT", label: "Harassment or abuse" },
    { value: "THREAT_OR_VIOLENCE", label: "A threat or violence" },
    { value: "PAYMENT_DISPUTE", label: "Did not pay what was agreed" },
    { value: "OTHER", label: "Something else" },
  ],
};

export const REPORT_NOTE_MIN = 10;
export const REPORT_NOTE_MAX = 500;

/** One of my reports (GET /api/reports/mine): received or reviewed, never the outcome. */
export interface MyReport {
  id: string;
  category: string;
  status: "RECEIVED" | "REVIEWED";
  rideId: string | null;
  tripRequestId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}
