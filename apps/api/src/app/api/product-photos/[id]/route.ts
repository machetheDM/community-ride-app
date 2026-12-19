import { prisma } from "@/lib/prisma";
import { photoStore } from "@/lib/photo-store";

/**
 * One product photo, for the customer app (backlog R3, threat model UP-4).
 *
 * Served only while the photo is APPROVED, its product is on sale and its store is
 * approved, checked on every request: a photo an admin has not approved, or one the store
 * removed, answers 404 exactly like an id that never existed. The bucket behind it is
 * private; this route is the only way a customer reaches the bytes.
 *
 * Cached for five minutes at most, so a removed photo stops showing soon after.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();

  const store = photoStore();
  if (!store) return notFound();

  const photo = await prisma.productPhoto.findFirst({
    where: { id, status: "APPROVED", product: { isAvailable: true, store: { isApproved: true } } },
    select: { storageKey: true, contentType: true, sha256: true },
  });
  if (!photo) return notFound();

  const bytes = await store.get(photo.storageKey);
  if (!bytes) return notFound();

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "public, max-age=300",
      ETag: `"${photo.sha256}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
