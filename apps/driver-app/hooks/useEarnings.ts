import { useCallback, useState } from "react";
import { api } from "@/lib/request";

interface Sum { amount: number; jobs: number }

/** GET /api/operators/me/earnings: sums by South African day, worked out by the server. */
export interface Earnings {
  /** The last seven days, oldest first, today last. */
  days: ({ date: string } & Sum)[];
  today: Sum;
  week: Sum;
  month: Sum;
}

/** What this driver or rider took. Null until the server has answered; a failed read keeps the last answer. */
export function useEarnings(token: string | null) {
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const reload = useCallback(async () => {
    if (!token) return;
    const res = await api<Earnings>(token, "/api/operators/me/earnings");
    if (res.ok && res.data) setEarnings(res.data);
  }, [token]);
  return { earnings, reload };
}
