import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { reportSelect } from "@ride/db/report-ops";
import { presentReport } from "@/lib/reports";

/**
 * The caller's own reports, newest first: received or reviewed, never the
 * outcome (`presentReport`). Reports about the caller are not listed: who
 * reported whom stays with the admins (threat model PL-4).
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req);
  const reports = await prisma.tripReport.findMany({
    where: { reporterUserId: user.userId },
    select: reportSelect,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return ok(reports.map(presentReport));
});
