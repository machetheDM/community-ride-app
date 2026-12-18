import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { supportAskLimiter } from "@/lib/rate-limit";
import { parseBody, supportAskSchema } from "@/lib/validate";
import { askHelp, SUPPORT_ROLES } from "@/lib/support";

/**
 * Asks the support chat (ADR 0013). The answer is one help article an admin
 * approved, shown word for word, or a hand-over: the app then offers to send the
 * question to a person. Nothing a model wrote can come back from here, and a DRAFT
 * article never does. The question itself is not stored.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...SUPPORT_ROLES);
  supportAskLimiter.hit(user.userId);
  const { question } = await parseBody(req, supportAskSchema);
  return ok(await askHelp(user, question));
});
