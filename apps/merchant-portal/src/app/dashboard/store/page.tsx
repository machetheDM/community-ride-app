import Link from "next/link";
import { Check, Clock, MapPin, Phone, Star, Store as StoreIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { SEEN_BY_CUSTOMERS } from "@ride/db/stores";
import { ACTIVE_STATUSES, firstPhoto, ownOrders } from "@/lib/store-orders";
import { rand, startOfSaDay } from "@/lib/store-figures";
import { Awning } from "@/components/brand/Awning";
import { StoreDetailsForm, mapLink } from "@/components/StoreDetailsForm";
import { StoreToggle } from "@/components/StoreToggle";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "My Store" };
export const dynamic = "force-dynamic";

/** What a customer needs before an order can come in, and who does each part. */
function Ready({ approved, open, products }: { approved: boolean; open: boolean; products: number }) {
  const steps = [
    { done: products > 0, yes: products === 1 ? "1 product on sale" : `${products} products on sale`, no: "Put something on sale", href: "/dashboard/products" },
    { done: approved, yes: "Shown in the app", no: "We check your store, then show it in the app" },
    { done: open, yes: "Open for orders", no: "Switch your store to Open" },
  ];
  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">{steps.every((s) => s.done) ? "Customers can order from you now" : "Before customers can order"}</h2>
      <ul className="mt-3 space-y-1">
        {steps.map((s) => (
          <li key={s.no} className="flex items-center gap-3 min-h-11 text-sm">
            <span className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${s.done ? "bg-ok-soft text-ok" : "border border-line-strong"}`}>
              {s.done ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
              <span className="sr-only">{s.done ? "Done:" : "To do:"}</span>
            </span>
            {!s.done && s.href ? <Link href={s.href} className="inline-flex items-center min-h-11 font-semibold text-brand hover:text-brand-strong">{s.no}</Link> : <span className={s.done ? "text-ink" : "text-ink-2"}>{s.done ? s.yes : s.no}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function StorePage() {
  const session = await requireMerchant();
  const mine = ownOrders(session.merchantId);

  const [stores, active, today] = await Promise.all([
    prisma.store.findMany({
      where: { merchantId: session.merchantId },
      orderBy: { createdAt: "asc" },
      include: {
        // A complex sets the fee its stores' customers pay.
        complex: { select: { deliveryFee: true } },
        _count: { select: { products: { where: SEEN_BY_CUSTOMERS } } },
        // Up to three products with an approved photo: the store's own shop window.
        products: {
          where: { photos: { some: { status: "APPROVED" } } },
          orderBy: { name: "asc" },
          take: 3,
          select: { id: true, name: true, photos: firstPhoto },
        },
      },
    }),
    prisma.order.groupBy({ by: ["storeId"], where: { ...mine, status: { in: [...ACTIVE_STATUSES] } }, _count: { _all: true } }),
    prisma.order.groupBy({ by: ["storeId"], where: { ...mine, createdAt: { gte: startOfSaDay(new Date()) } }, _count: { _all: true } }),
  ]);
  const of = (rows: { storeId: string; _count: { _all: number } }[], id: string) => rows.find((r) => r.storeId === id)?._count._all ?? 0;

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title={stores.length === 1 ? "My store" : "My stores"} subtitle="Switch a store to Closed and customers cannot order from it until you open it again." />

      {stores.length === 0 ? (
        <Card><EmptyState title="No stores yet" description="Your store appears here once it is registered." icon={<StoreIcon size={26} className="text-ink" />} /></Card>
      ) : (
        <div className="space-y-8">
          {stores.map((store) => (
            <section key={store.id} aria-label={store.name} className="grid gap-4 xl:gap-5 lg:grid-cols-2 items-start">
            <div className="grid gap-4 xl:gap-5">
            <Card padding="none" className="overflow-hidden flex flex-col">
              {/* The shop front: its awning over what it sells. Grey while the store is closed. */}
              <div className={`relative h-40 xl:h-48 flex gap-0.5 ${store.isOpen ? "s-open" : "s-closed"}`}>
                <Awning open={store.isOpen} stripes={16} className="absolute inset-x-0 top-0 h-9 drop-shadow-[0_3px_4px_rgb(20_20_20/0.14)]" />
                {store.products.length === 0 ? (
                  <span className="flex-1 flex flex-col items-center justify-center gap-2 pt-6 text-[13px] text-muted"><StoreIcon size={28} strokeWidth={1.5} /> Approved product photos show here</span>
                ) : (
                  store.products.map((p) =>
                    p.photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- served by our own route, per session
                      <img key={p.id} src={`/product-photo/${p.photos[0].id}`} alt="" className={`flex-1 min-w-0 h-full object-cover ${store.isOpen ? "" : "grayscale opacity-60"}`} />
                    ) : null
                  )
                )}
              </div>
              <div className="p-5 xl:p-6 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="font-display font-extrabold text-[22px] leading-tight tracking-[-0.03em] text-ink">{store.name}</h2>
                    {store.description && <p className="text-muted text-sm mt-1">{store.description}</p>}
                    {store.isApproved ? null : <Badge variant="warning" className="mt-2">Waiting for approval</Badge>}
                  </div>
                  <StoreToggle key={String(store.isOpen)} storeId={store.id} storeName={store.name} initialOpen={store.isOpen} />
                </div>

                <dl className="grid grid-cols-4 gap-3 mt-5 pt-5 border-t border-line">
                  {[
                    { label: "Orders today", value: String(of(today, store.id)) },
                    { label: "On the go", value: String(of(active, store.id)) },
                    { label: "On sale", value: String(store._count.products) },
                    { label: "Rating", value: store.rating ? store.rating.toFixed(1) : "–", star: Boolean(store.rating) },
                  ].map((f) => (
                    <div key={f.label} className="flex flex-col-reverse justify-end">
                      <dt className="text-[13px] text-muted mt-1.5">{f.label}</dt>
                      <dd className="font-display font-extrabold text-[28px] tracking-[-0.035em] leading-none text-ink flex items-center gap-1.5">
                        {f.value}{f.star ? <Star size={15} className="fill-ink text-ink" aria-hidden /> : null}
                      </dd>
                    </div>
                  ))}
                </dl>

                <ul className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm text-ink-2">
                  <li className="flex items-center gap-2 min-w-0"><MapPin size={15} className="text-muted shrink-0" aria-hidden /><span className="truncate" title={store.address}>{store.address}</span></li>
                  <li className="flex items-center"><a href={mapLink(store)} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-11 -my-2 font-semibold text-brand hover:text-brand-strong">See it on a map</a></li>
                  <li className="flex items-center gap-2"><Clock size={15} className="text-muted shrink-0" aria-hidden />{store.openTime ? `${store.openTime} to ${store.closeTime}` : "No hours set"}</li>
                  <li className="flex items-center gap-2"><Phone size={15} className="text-muted shrink-0" aria-hidden />Number ending {store.phone.slice(-4)}</li>
                  <li className="text-muted sm:col-span-2">Delivery from {rand(Number(store.complex?.deliveryFee ?? store.deliveryFee))}, orders from {rand(Number(store.minimumOrder))}</li>
                </ul>
              </div>
            </Card>
            {store.isPharmacy ? null : <Ready approved={store.isApproved} open={store.isOpen} products={store._count.products} />}
            </div>
            <Card>
              <h2 className="text-lg font-semibold text-ink">Store details</h2>
              <p className="text-muted text-sm mt-1 mb-5">
                {store.complexId || store.isPharmacy ? "The delivery fee is set for your area by us." : `Delivery costs your customers from ${rand(Number(store.deliveryFee))}. The rider is paid from it, so ask us to change it.`}
              </p>
              <StoreDetailsForm store={store} fee={false} />
            </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
