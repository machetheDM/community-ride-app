import { readFileSync } from "fs";
import path from "path";
import type { PrismaClient } from "../src/generated/prisma/index";
import { sanitizePhoto } from "../src/photos";
import { photoStoreFromEnv } from "../src/photo-store";

/**
 * Demo product photos for the seed (backlog R3): the plain illustrations drawn by
 * `demo-photos/make_photos.py`, never photos from the web or another business's menu.
 *
 * Most are APPROVED, so the customer app shows them; two are PENDING, so the admin's review
 * queue has something in it. Idempotent: fixed ids, and a storage key made from the
 * picture's own hash, so running the seed again changes nothing.
 */
const DEMO: { file: string; productId: string; position: number; status: "APPROVED" | "PENDING" }[] = [
  { file: "pap-vleis-1", productId: "prod-pap-vleis", position: 0, status: "APPROVED" },
  { file: "pap-vleis-2", productId: "prod-pap-vleis", position: 1, status: "APPROVED" },
  { file: "chakalaka-1", productId: "prod-chakalaka", position: 0, status: "APPROVED" },
  { file: "chakalaka-2", productId: "prod-chakalaka", position: 1, status: "PENDING" },
  { file: "mogodu-1", productId: "prod-mogodu", position: 0, status: "PENDING" },
  { file: "walkie-talkies-1", productId: "prod-chicken-feet", position: 0, status: "APPROVED" },
  { file: "amasi-1", productId: "prod-amasi", position: 0, status: "APPROVED" },
  { file: "mageu-1", productId: "prod-mageu", position: 0, status: "APPROVED" },
  { file: "mageu-2", productId: "prod-mageu", position: 1, status: "APPROVED" },
];

export async function seedProductPhotos(prisma: PrismaClient, uploadedById: string, reviewedById: string | null): Promise<number> {
  const store = photoStoreFromEnv();
  if (!store) {
    console.log("   • product photos skipped: no photo store");
    return 0;
  }
  let count = 0;
  for (const demo of DEMO) {
    const product = await prisma.product.findUnique({ where: { id: demo.productId }, select: { id: true } });
    if (!product) continue;
    const checked = sanitizePhoto(readFileSync(path.join(__dirname, "demo-photos", `${demo.file}.jpg`)));
    if (!checked.ok) throw new Error(`demo photo ${demo.file}: ${checked.reason}`);
    const key = `products/${demo.productId}/${checked.sha256.slice(0, 32)}.jpg`;
    if (!(await store.get(key))) await store.put(key, checked.bytes, checked.type);
    const approved = demo.status === "APPROVED";
    await prisma.productPhoto.upsert({
      where: { id: `photo-demo-${demo.file}` },
      update: {},
      create: {
        id: `photo-demo-${demo.file}`,
        productId: demo.productId,
        storageKey: key,
        contentType: checked.type,
        byteSize: checked.bytes.length,
        sha256: checked.sha256,
        position: demo.position,
        status: demo.status,
        uploadedById,
        reviewedById: approved ? reviewedById : null,
        reviewedAt: approved ? new Date() : null,
      },
    });
    count++;
  }
  return count;
}
