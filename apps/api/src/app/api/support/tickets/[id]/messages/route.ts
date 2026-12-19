import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { auditRefusals } from "@/lib/actor";
import { getClientIp } from "@/lib/client-ip";
import { created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { supportMessageLimiter } from "@/lib/rate-limit";
import { parseBody, supportReplySchema } from "@/lib/validate";
import { replyToTicket, SUPPORT_ROLES } from "@/lib/support";

/**
 * The owner adds to their question. Someone else's ticket answers 404, like a
 * missing one, and the attempt is audited.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const user = await requireActiveUser(req, ...SUPPORT_ROLES);
  supportMessageLimiter.hit(user.userId);
  const { id } = await ctx.params;
  const { message } = await parseBody(req, supportReplySchema);
  const ticket = await auditRefusals(user, { action: "support.ticket.user_reply", entityType: "SupportTicket", entityId: id }, () =>
    replyToTicket(user, id, message, getClientIp(req))
  );
  return created(ticket);
});
