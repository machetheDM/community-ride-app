import { detectPhotoType } from "@ride/db/photos";
import { prisma } from "@/lib/prisma";
import { sessionFor } from "@/lib/session";
import { photoStore } from "@/lib/photo-store";

/**
 * A prescription photo, for the pharmacist of the order it came with only (R10, ER-5,
 * ER-7). Never cached; anyone else, including an admin, gets 404.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();
  const session = await sessionFor("merchant");
  if (!session?.merchantId) return notFound();
  const errand = await prisma.errand.findFirst({
    where: { id, kind: "PHARMACY", payeeUserId: session.userId, scriptKey: { not: null } },
    select: { scriptKey: true },
  });
  const store = photoStore();
  const bytes = errand?.scriptKey && store ? await store.get(errand.scriptKey) : null;
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": detectPhotoType(bytes) ?? "application/octet-stream",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
