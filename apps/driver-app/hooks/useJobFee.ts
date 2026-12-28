import { useEffect, useState } from "react";
import { api } from "@/lib/request";

interface Entry { kind: string; sourceType: string; sourceId: string | null; amount: number }

/**
 * Our fee on one finished job, from the fee record the server wrote for it, never worked out here
 * from a percentage: the percentage is a setting and can change. Null until it is known, and for a
 * job older than the statement's list.
 */
export function useJobFee(token: string | null, kind: "RIDE" | "DELIVERY", jobId: string | undefined, finished: boolean): number | null {
  const [fee, setFee] = useState<number | null>(null);
  useEffect(() => {
    if (!token || !jobId || !finished) return;
    let gone = false;
    void api<{ entries: Entry[] }>(token, "/api/operators/me/statement").then((res) => {
      const mine = res.data?.entries.find((e) => e.kind === "FEE_DUE" && e.sourceType === kind && e.sourceId === jobId);
      if (!gone && mine) setFee(mine.amount);
    });
    return () => { gone = true; };
  }, [token, kind, jobId, finished]);
  return fee;
}
