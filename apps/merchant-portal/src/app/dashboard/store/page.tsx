import { MapPin, Phone, Package, Star, CheckCircle, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { StoreToggle } from "@/components/StoreToggle";

export const metadata = { title: "My Store" };
export const dynamic = "force-dynamic";

export default async function StorePage() {
  const session = await requireMerchant();

  const stores = await prisma.store.findMany({
    where: { merchantId: session.merchantId },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { products: true, orders: true } } },
  });

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink">My Stores</h1>
        <p className="text-muted text-sm mt-1">
          Toggle a store open or closed to control whether customers can order.
        </p>
      </div>

      {stores.length === 0 ? (
        <div className="bg-canvas border border-line rounded-xl p-12 text-center text-muted text-sm">
          No stores registered yet.
        </div>
      ) : (
        <div className="space-y-4">
          {stores.map((store) => (
            <div key={store.id} className="bg-canvas border border-line rounded-xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-ink">{store.name}</h2>
                    {store.isApproved ? (
                      <span className="flex items-center gap-1 text-[11px] text-ok bg-ok-soft border border-ok/25 px-2 py-0.5 rounded-md">
                        <CheckCircle size={11} /> Approved
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[11px] text-brand bg-brand-soft border border-brand/30 px-2 py-0.5 rounded-md">
                        <Clock size={11} /> Pending
                      </span>
                    )}
                  </div>
                  {store.description && (
                    <p className="text-muted text-sm mt-1">{store.description}</p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <StoreToggle storeId={store.id} initialOpen={store.isOpen} />
                  <span className={`text-xs font-medium ${store.isOpen ? "text-ok" : "text-muted"}`}>
                    {store.isOpen ? "Open" : "Closed"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
                {[
                  { icon: MapPin, label: store.address },
                  { icon: Phone, label: store.phone },
                  { icon: Package, label: `${store._count.products} products` },
                  { icon: Star, label: store.rating ? store.rating.toFixed(1) : "No rating" },
                ].map(({ icon: Icon, label }, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-muted bg-sunken rounded-lg px-3 py-2">
                    <Icon size={13} className="text-muted shrink-0" />
                    <span className="truncate">{label}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-4 mt-3 text-xs text-muted">
                <span>Delivery fee, 1 item: <span className="text-ink-2">R {Number(store.deliveryFee).toFixed(2)}</span></span>
                <span>Min order: <span className="text-ink-2">R {Number(store.minimumOrder).toFixed(2)}</span></span>
                {store.openTime && <span>Hours: <span className="text-ink-2">{store.openTime}–{store.closeTime}</span></span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
