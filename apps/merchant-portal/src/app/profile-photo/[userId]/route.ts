import { detectPhotoType } from "@ride/db/photos";
import { photoStore } from "@/lib/photo-store";
import { prisma } from "@/lib/prisma";
import { sessionFor } from "@/lib/session";

/**
 * A person's profile photo, for the admin who checks it (threat model PP-7). Admins only, and only
 * a photo its owner put up for the people on their jobs: one kept private is a 404 here too.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const session = await sessionFor("admin");
  if (!session) return notFound();
  const { userId } = await ctx.params;
  if (!ID.test(userId)) return notFound();

  const person = await prisma.user.findFirst({
    where: { id: userId, avatarForJobsAt: { not: null }, deletedAt: null },
    select: { avatar: true },
  });
  const bytes = person?.avatar ? await photoStore()?.get(person.avatar) : null;
  const type = bytes ? detectPhotoType(bytes) : null;
  if (!bytes || !type) return notFound();

  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
