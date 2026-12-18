import { ImageOff, UserX } from "lucide-react";
import { PHOTO_REJECT_REASONS, PHOTOS_PER_PRODUCT, isPhotoRejectReason } from "@ride/db/photos";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { photoStore } from "@/lib/photo-store";
import { moveProductPhoto, removeProductPhoto, uploadProductPhoto } from "@/lib/photo-actions";
import { ActionForm } from "@/components/ActionForm";
import { PhotoButton } from "@/components/PhotoButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Products" };
export const dynamic = "force-dynamic";

const statusBadge: Record<string, { label: string; variant: "warning" | "success" }> = {
  PENDING: { label: "Waiting for review", variant: "warning" },
  APPROVED: { label: "Shown to customers", variant: "success" },
};

/**
 * A store's products and their photos (backlog R3). Upload, order and remove; a new photo
 * waits for an admin before customers see it. Only this merchant's stores are listed: the
 * merchant id comes from the database on this request, never from the page.
 */
export default async function ProductsPage() {
  const session = await requireMerchant();
  const photosOn = photoStore() !== null;

  const stores = await prisma.store.findMany({
    where: { merchantId: session.merchantId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      products: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          price: true,
          isAvailable: true,
          photos: {
            where: { status: { in: ["PENDING", "APPROVED"] } },
            orderBy: [{ position: "asc" }, { createdAt: "asc" }],
            select: { id: true, status: true },
          },
        },
      },
    },
  });

  // The latest rejection per product, so the store knows why a photo went and what to fix.
  const rejected = await prisma.productPhoto.findMany({
    where: { status: "REJECTED", product: { store: { merchantId: session.merchantId } } },
    orderBy: { reviewedAt: "desc" },
    distinct: ["productId"],
    select: { productId: true, rejectReason: true },
  });
  const rejectedBy = new Map(rejected.map((r) => [r.productId, r.rejectReason]));

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Products" subtitle={`Up to ${PHOTOS_PER_PRODUCT} photos per product. The first one is shown on your menu.`} />

      <div role="note" className="flex items-start gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 mb-6 text-sm text-ink">
        <UserX size={18} className="text-warn shrink-0 mt-0.5" aria-hidden />
        <p>
          <span className="font-semibold">No people in photos.</span> Show only the food or the product: no faces, hands
          with rings or tattoos, staff or customers. A photo of a person is their personal information (POPIA), and an
          admin will turn it down. Each new photo waits for an admin before customers see it.
        </p>
      </div>

      {!photosOn ? (
        <Card className="mb-6">
          <p className="text-sm text-ink-2">Photo uploads are not switched on yet on this server.</p>
        </Card>
      ) : null}

      {stores.every((s) => s.products.length === 0) ? (
        <Card>
          <EmptyState title="No products yet" description="Products you sell appear here, ready for their photos." />
        </Card>
      ) : null}

      <div className="space-y-8">
        {stores
          .filter((s) => s.products.length > 0)
          .map((store) => (
            <section key={store.id} aria-labelledby={`store-${store.id}`}>
              <h2 id={`store-${store.id}`} className="text-sm font-semibold text-ink-2 mb-3">
                {store.name}
              </h2>
              <div className="space-y-4">
                {store.products.map((product) => {
                  const full = product.photos.length >= PHOTOS_PER_PRODUCT;
                  const reason = rejectedBy.get(product.id);
                  return (
                    <Card key={product.id} padding="sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                        <h3 className="text-base font-semibold text-ink">{product.name}</h3>
                        <span className="text-sm text-muted tabular-nums">
                          R {Number(product.price).toFixed(2)} · {product.photos.length} of {PHOTOS_PER_PRODUCT} photos
                        </span>
                      </div>

                      {product.photos.length === 0 ? (
                        <div className="flex items-center gap-2 text-sm text-muted bg-sunken rounded-lg px-3 py-6 justify-center mb-3">
                          <ImageOff size={16} aria-hidden /> No photos yet. Customers see a plain placeholder.
                        </div>
                      ) : (
                        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-3">
                          {product.photos.map((photo, index) => (
                            <li key={photo.id} className="border border-line rounded-lg overflow-hidden bg-surface">
                              {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, per session */}
                              <img
                                src={`/product-photo/${photo.id}`}
                                alt={`${product.name}, photo ${index + 1}`}
                                className="w-full aspect-[4/3] object-cover bg-sunken"
                              />
                              <div className="p-2 space-y-2">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-semibold text-ink-2">{index === 0 ? "On the menu" : `#${index + 1}`}</span>
                                  <Badge variant={statusBadge[photo.status]?.variant}>{statusBadge[photo.status]?.label}</Badge>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  <PhotoButton action={moveProductPhoto} hidden={{ photoId: photo.id, direction: "up" }} label="Earlier" disabled={index === 0} />
                                  <PhotoButton
                                    action={moveProductPhoto}
                                    hidden={{ photoId: photo.id, direction: "down" }}
                                    label="Later"
                                    disabled={index === product.photos.length - 1}
                                  />
                                  <PhotoButton action={removeProductPhoto} hidden={{ photoId: photo.id }} label="Remove" tone="danger" />
                                </div>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}

                      {reason && isPhotoRejectReason(reason) ? (
                        <p className="text-xs text-danger mb-3">A photo was turned down: {PHOTO_REJECT_REASONS[reason]}</p>
                      ) : null}

                      {photosOn && !full ? (
                        <ActionForm
                          action={uploadProductPhoto}
                          hidden={{ productId: product.id }}
                          submitLabel="Upload photo"
                          successMessage="Uploaded. It shows once an admin approves it."
                          fields={[
                            {
                              name: "photo",
                              label: "Add a photo",
                              type: "file",
                              accept: "image/jpeg,image/png,image/webp",
                              hint: "JPEG, PNG or WebP, up to 2 MB. Food only, no people. Location data is removed.",
                              required: true,
                              wide: true,
                            },
                          ]}
                        />
                      ) : full ? (
                        <p className="text-xs text-muted">This product has {PHOTOS_PER_PRODUCT} photos. Remove one to add another.</p>
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}
