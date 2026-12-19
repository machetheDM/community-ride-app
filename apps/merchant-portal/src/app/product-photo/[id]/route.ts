import { prisma } from "@/lib/prisma";
import { sessionFor } from "@/lib/session";
import { photoStore } from "@/lib/photo-store";

/**
 * A product photo for the portal: pending ones included, so a store sees what it uploaded
 * and an admin sees what they are reviewing (backlog R3, threat model UP-4). A merchant gets
 * only their own stores' photos; an admin any photo still on file. Everyone else, and any
 * photo that is not theirs, gets 404, so a pending photo's existence is not confirmed.
 * Customers never come here: they get approved photos from the API.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await sessionFor("any");
  if (!session) return notFound();
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();

  const photo = await prisma.productPhoto.findFirst({
    where: {
      id,
      status: { in: ["PENDING", "APPROVED"] },
      ...(session.role === "ADMIN" ? {} : { product: { store: { merchantId: session.merchantId ?? "-" } } }),
    },
    select: { storageKey: true, contentType: true },
  });
  const store = photoStore();
  if (!photo || !store) return notFound();
  const bytes = await store.get(photo.storageKey);
  if (!bytes) return notFound();

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
