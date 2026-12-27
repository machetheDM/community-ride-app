import { ImageOff, UserX } from "lucide-react";
import { PHOTO_REJECT_REASONS, PHOTOS_PER_PRODUCT, isPhotoRejectReason } from "@ride/db/photos";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { photoStore } from "@/lib/photo-store";
import { moveProductPhoto, removeProductPhoto, uploadProductPhoto } from "@/lib/photo-actions";
import { ActionForm } from "@/components/ActionForm";
import { PhotoButton } from "@/components/PhotoButton";
import { AddProductForm, CardDetails, EditProductForm, SaleButton, SaleState } from "@/components/ProductForms";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { rand } from "@/lib/store-figures";

export const metadata = { title: "Products" };
export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = { PENDING: "waiting for review", APPROVED: "shown to customers" };

/**
 * What a store sells: adding a product, changing it, taking it off sale (threat model OC-10),
 * and its photos (backlog R3). A product is on the menu at once; a new photo waits for an
 * admin before customers see it. Only this merchant's stores are listed: the
 * merchant id comes from the database on this request, never from the page.
 */
export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ store?: string | string[] }> }) {
  const session = await requireMerchant();
  const { store: asked } = await searchParams;
  const photosOn = photoStore() !== null;

  const stores = await prisma.store.findMany({
    // A pharmacy is never a shop front (ADR 0017), so it has no menu to fill.
    where: { merchantId: session.merchantId, isPharmacy: false },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      products: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          stock: true,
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

  // `?store=` narrows to one of this merchant's own stores; any other id shows them all.
  const selected = stores.find((s) => s.id === asked)?.id ?? null;
  const withoutPhoto = stores.flatMap((s) => s.products).filter((p) => p.photos.length === 0).length;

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
      <PageHeader
        title="Products"
        subtitle={withoutPhoto > 0 ? `${withoutPhoto} ${withoutPhoto === 1 ? "product has" : "products have"} no photo yet. The first photo is the one on your menu.` : stores.some((s) => s.products.length > 0) ? "Every product has a photo. The first one is on your menu." : "Add what you sell. Customers see it as soon as your store is shown and open."}
        action={<StoreFilter stores={stores} selected={selected} path="/dashboard/products" />}
      />

      <p role="note" className="flex items-start gap-3 mb-6 rounded-panel surface s-sand px-5 py-4 text-sm text-ink-2">
        <UserX size={18} className="text-warn shrink-0 mt-0.5" aria-hidden />
        <span>
          <span className="font-semibold text-ink">No people in photos.</span> Show only the food or product: no faces, hands with rings or tattoos,
          staff or customers. A photo of a person is their personal information (POPIA). An admin checks each photo before customers see it.
        </span>
      </p>

      {!photosOn ? (
        <Card className="mb-6">
          <p className="text-sm text-ink-2">Photo uploads are not switched on yet on this server.</p>
        </Card>
      ) : null}

      {stores.length === 0 ? (
        <Card>
          <EmptyState title="No store to fill" description="Your store appears here once it is registered." />
        </Card>
      ) : null}

      <div className="space-y-8">
        {stores
          .filter((s) => !selected || s.id === selected)
          .map((store) => (
            <section key={store.id} aria-labelledby={`store-${store.id}`}>
              <h2 id={`store-${store.id}`} className="font-display font-extrabold text-[19px] tracking-[-0.025em] text-ink mb-3">
                {store.name} <span className="font-sans font-normal text-[13px] tracking-normal text-muted">{store.products.length} {store.products.length === 1 ? "product" : "products"}</span>
              </h2>
              <Card className="mb-4">
                <h3 className="text-[15px] font-semibold text-ink mb-4">{store.products.length === 0 ? "Add your first product" : "Add a product"}</h3>
                <AddProductForm storeId={store.id} />
              </Card>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-start">
                {store.products.map((row) => {
                  const product = { ...row, price: row.price.toFixed(2) };
                  const full = product.photos.length >= PHOTOS_PER_PRODUCT;
                  const reason = rejectedBy.get(product.id);
                  const cover = product.photos[0];
                  const pending = product.photos.filter((p) => p.status === "PENDING").length;
                  return (
                    <Card key={product.id} padding="none" className="lift group/product overflow-hidden">
                      <div className="relative aspect-[4/3] s-closed overflow-hidden">
                        {cover ? (
                          // eslint-disable-next-line @next/next/no-img-element -- served by our own route, per session
                          <img src={`/product-photo/${cover.id}`} alt={`${product.name}, the first photo`} className="zoom w-full h-full object-cover" />
                        ) : (
                          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-muted">
                            <ImageOff size={24} strokeWidth={1.6} aria-hidden /> No photo yet
                          </div>
                        )}
                        {pending > 0 ? (
                          <Badge variant="warning" className="absolute left-3 top-3">{pending} waiting for review</Badge>
                        ) : null}
                      </div>
                      <div className="p-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-[15px] font-semibold text-ink min-w-0">{product.name}</h3>
                        <span className="font-display font-extrabold text-[17px] tracking-[-0.03em] text-ink tabular-nums whitespace-nowrap">{rand(Number(product.price), true)}</span>
                      </div>
                      {product.description ? <p className="mt-1 text-[13px] text-ink-2">{product.description}</p> : null}
                      <div className="mt-2 mb-4 flex flex-wrap items-center justify-between gap-2">
                        <SaleState product={product} />
                        <SaleButton product={product} />
                      </div>

                      {reason && isPhotoRejectReason(reason) ? (
                        <p className="text-xs text-danger mb-3">A photo was turned down: {PHOTO_REJECT_REASONS[reason]}</p>
                      ) : null}

                      <div className="-mb-4">
                      <CardDetails label="Change name, price or stock">
                        <EditProductForm product={product} />
                      </CardDetails>
                      <CardDetails label={product.photos.length === 0 ? "Add a photo" : `Photos, ${product.photos.length} of ${PHOTOS_PER_PRODUCT}`}>
                      {product.photos.length > 0 ? (
                        <ol className="space-y-3">
                          {product.photos.map((photo, index) => (
                            <li key={photo.id} className="flex gap-3">
                              {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, per session */}
                              <img src={`/product-photo/${photo.id}`} alt={`${product.name}, photo ${index + 1}`} className="w-16 h-16 rounded-xl object-cover bg-sunken thumb shrink-0" />
                              <div className="min-w-0 space-y-2">
                                <p className="text-xs text-muted">
                                  <span className="font-semibold text-ink">{index === 0 ? "On the menu" : `Photo ${index + 1}`}</span> · {statusLabel[photo.status]}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {index > 0 ? <PhotoButton action={moveProductPhoto} hidden={{ photoId: photo.id, direction: "up" }} label="Earlier" /> : null}
                                  {index < product.photos.length - 1 ? <PhotoButton action={moveProductPhoto} hidden={{ photoId: photo.id, direction: "down" }} label="Later" /> : null}
                                  <PhotoButton action={removeProductPhoto} hidden={{ photoId: photo.id }} label="Remove" tone="danger" />
                                </div>
                              </div>
                            </li>
                          ))}
                        </ol>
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
                      </CardDetails>
                      </div>
                      </div>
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
