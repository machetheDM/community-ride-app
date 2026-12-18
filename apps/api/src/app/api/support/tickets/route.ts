import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { auditRefusals } from "@/lib/actor";
import { getClientIp } from "@/lib/client-ip";
import { created, ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { supportMessageLimiter } from "@/lib/rate-limit";
import { parseBody, supportTicketSchema } from "@/lib/validate";
import { openTicket, presentTicket, SUPPORT_ROLES, ticketSelect } from "@/lib/support";

/** The caller's own questions to our team, newest first, with every message. Never anyone else's. */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...SUPPORT_ROLES);
  const tickets = await prisma.supportTicket.findMany({
    where: { userId: user.userId },
    select: ticketSelect,
    orderBy: { lastMessageAt: "desc" },
    take: 20,
  });
  return ok(tickets.map(presentTicket));
});

/** Sends a question to a person, by the caller's own choice (ADR 0013). */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...SUPPORT_ROLES);
  supportMessageLimiter.hit(user.userId);
  const { message, articleId } = await parseBody(req, supportTicketSchema);
  const ticket = await auditRefusals(user, { action: "support.ticket.open", entityType: "SupportTicket", entityId: null }, () =>
    openTicket(user, message, articleId, getClientIp(req))
  );
  return created(ticket);
});
