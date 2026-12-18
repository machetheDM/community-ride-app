import { CheckCircle2 } from "lucide-react";
import { PHOTO_REJECT_REASONS } from "@ride/db/photos";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { approveProductPhoto, rejectProductPhoto } from "@/lib/photo-actions";
import { ActionForm } from "@/components/ActionForm";
import { PhotoButton } from "@/components/PhotoButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Photo review" };
export const dynamic = "force-dynamic";

const reasonOptions = Object.entries(PHOTO_REJECT_REASONS).map(([value, label]) => ({ value, label }));

/**
 * The admin's queue of product photos waiting for review (backlog R3, threat model UP-5),
 * oldest first. Nothing here is shown to a customer until it is approved; each approve or
 * reject writes an audit row, and nobody reviews a photo they uploaded.
 */
export default async function PhotoReviewPage() {
  const session = await requireAdmin();

  const pending = await prisma.productPhoto.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      createdAt: true,
      byteSize: true,
      contentType: true,
      uploadedById: true,
      product: { select: { name: true, description: true, store: { select: { name: true } } } },
    },
  });
  const total = await prisma.productPhoto.count({ where: { status: "PENDING" } });

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader
        title="Photo review"
        subtitle={`${total} ${total === 1 ? "photo is" : "photos are"} waiting. Customers see a photo only after it is approved here.`}
      />

      <Card padding="sm" className="mb-6">
        <h2 className="text-sm font-semibold text-ink mb-1">What to check</h2>
        <ul className="text-sm text-ink-2 list-disc pl-5 space-y-0.5">
          <li>No person in the photo: no face, no identifiable hands, staff or customers (POPIA).</li>
          <li>It shows this product, not something else from the menu.</li>
          <li>No other business&apos;s name, logo, phone number or menu.</li>
        </ul>
      </Card>

      {pending.length === 0 ? (
        <Card>
          <div className="flex items-center gap-3 text-sm text-ink-2">
            <CheckCircle2 size={18} className="text-ok" aria-hidden />
            Nothing waiting. Every photo has been reviewed.
          </div>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pending.map((photo) => {
            const own = photo.uploadedById === session.userId;
            return (
              <li key={photo.id}>
                <Card padding="none" className="overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, admin only */}
                  <img
                    src={`/product-photo/${photo.id}`}
                    alt={`Waiting for review: ${photo.product.name}`}
                    className="w-full aspect-[4/3] object-cover bg-sunken"
                  />
                  <div className="p-4 space-y-3">
                    <div>
                      <p className="text-base font-semibold text-ink">{photo.product.name}</p>
                      <p className="text-xs text-muted">
                        {photo.product.store.name} · uploaded {photo.createdAt.toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                        {photo.contentType.replace("image/", "").toUpperCase()}, {Math.ceil(photo.byteSize / 1024)} KB
                      </p>
                      {photo.product.description ? <p className="text-xs text-ink-2 mt-1">{photo.product.description}</p> : null}
                    </div>
                    {own ? (
                      <p className="text-xs text-muted">You uploaded this photo, so another admin must review it.</p>
                    ) : (
                      <>
                        <PhotoButton action={approveProductPhoto} hidden={{ photoId: photo.id }} label="Approve" pendingLabel="Approving…" tone="primary" />
                        <ActionForm
                          action={rejectProductPhoto}
                          hidden={{ photoId: photo.id }}
                          submitLabel="Reject"
                          successMessage="Rejected."
                          fields={[{ name: "reason", label: "Reject because", type: "select", options: reasonOptions, required: true, wide: true }]}
                        />
                      </>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
