import { ViewTransition } from "react";
import Image from "next/image";
import scooter from "@/images/scooter.png";
import { MapPin, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { orderFeeSum } from "@/lib/delivery-fee";
import { ACTIVE_STATUSES, ORDER_LABEL, WAITING_STATUSES, firstPhoto, ownOrders } from "@/lib/store-orders";
import { rand, usualMinutes, waited, waitsLong, windowStart } from "@/lib/store-figures";
import { businessKind, kindSelect } from "@/lib/business-kind";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderSoundButton } from "@/components/OrderSound";
import { OrderActions } from "@/components/OrderActions";
import { BusinessPicture } from "@/components/brand/BusinessPicture";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { StageRoute } from "@/components/ui/StageRoute";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { Waited } from "@/components/ui/Waited";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

/** The board's columns, left to right: where an order waits on the store, then on a rider. */
const COLUMNS = [
  { key: "new", title: "New", statuses: ["PENDING"], empty: "No new orders." },
  { key: "preparing", title: "Preparing", statuses: ["CONFIRMED", "PREPARING"], empty: "Nothing being prepared." },
  { key: "ready", title: "Ready", statuses: ["READY_FOR_PICKUP"], empty: "Nothing waiting for a rider." },
  { key: "rider", title: "With a rider", statuses: ["OUT_FOR_DELIVERY"], empty: "Nothing on the road." },
] as const;

/** When it was placed, in South African time: "19 Dec, 13:59". */
const placedAt = (date: Date) =>
  date.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const include = {
  // Name only: the page never shows the customer's phone, so it is not read.
  customer: { select: { name: true } },
  store: { select: { name: true } },
  items: { include: { product: { select: { name: true, photos: firstPhoto } } } },
} as const;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ store?: string | string[] }> }) {
  // The merchant id comes from the database through the session, never from the request, so
  // these lists are always the signed-in merchant's own. `?store=` only narrows them.
  const session = await requireMerchant();
  const { store: asked } = await searchParams;
  const stores = await prisma.store.findMany({ where: { merchantId: session.merchantId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, ...kindSelect } });
  const storeId = stores.find((s) => s.id === asked)?.id;
  const mine = ownOrders(session.merchantId, storeId);
  const kind = businessKind(storeId ? stores.filter((s) => s.id === storeId) : stores);
  const now = new Date();

  // Read apart, so a busy day of finished orders can never push a waiting one off the board.
  const [active, past, finished] = await Promise.all([
    prisma.order.findMany({ where: { ...mine, status: { in: [...ACTIVE_STATUSES] } }, orderBy: { createdAt: "asc" }, take: 200, include }),
    prisma.order.findMany({ where: { ...mine, status: { in: ["DELIVERED", "CANCELLED"] } }, orderBy: { createdAt: "desc" }, take: 20, include }),
    prisma.order.findMany({ where: { ...mine, status: "DELIVERED", deliveredAt: { gte: windowStart(now, 14) } }, select: { createdAt: true, readyAt: true } }),
  ]);

  const usual = usualMinutes(finished);
  const columns = COLUMNS.map((col) => {
    const cards = active.filter((o) => col.statuses.includes(o.status as never));
    return { ...col, cards, goods: cards.reduce((sum, o) => sum + Number(o.subtotal), 0) };
  });
  // The wait that is the store's to end; once an order is ready it waits for the rider.
  const long = (o: (typeof active)[number]) => (WAITING_STATUSES as readonly string[]).includes(o.status) && waitsLong(o.createdAt, now, usual);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title="Orders"
        picture={<BusinessPicture kind={kind} className="shrink-0 w-20 md:w-24 h-auto -my-2 -ml-2" />}
        subtitle={active.length === 0 ? "New orders appear here by themselves." : `${active.length} on the go, longest waiting first.${active.some(long) ? ` Amber: more than twice your usual ${Math.round(usual ?? 0)} min.` : " The board updates by itself."}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <OrderSoundButton />
            <StoreFilter stores={stores} selected={storeId ?? null} path="/dashboard/orders" />
          </div>
        }
      >
        {/* The stages as stops across the top; from 1024 px each stands over its own column. */}
        <div className="relative mt-8">
          <StageRoute
            ground="deep"
            stages={columns.map((c) => ({ key: c.key, title: c.title, count: c.cards.length, note: c.cards.length > 0 ? `${rand(c.goods)} in goods` : c.empty, href: active.length > 0 ? `#stage-${c.key}` : undefined }))}
          />
          {/* A scooter means delivery: only while an order waits for a rider or is on the road. */}
          {columns.some((c) => (c.key === "ready" || c.key === "rider") && c.cards.length > 0) ? <Image src={scooter} alt="" unoptimized loading="eager" className="hidden min-[1440px]:block absolute z-10 right-0 -bottom-[74px] w-28 2xl:w-36 h-auto" /> : null}
        </div>
      </PageHeader>

      {/* One column per stage. Two columns on a tablet held upright, four from 1024 px. */}
      {active.length === 0 ? (
        <Card>
          <EmptyState title="No orders on the go" description="New orders appear here by themselves. Keep this page open and you will see them come in." icon={<Package size={26} className="text-ink" />} />
        </Card>
      ) : (
        <div className="grid gap-x-4 xl:gap-x-5 gap-y-6 md:grid-cols-2 lg:grid-cols-4 items-start">
          {columns.map(({ cards, ...col }) => (
            <section key={col.key} id={`stage-${col.key}`} aria-label={`${col.title}, ${cards.length}`} className="scroll-mt-20 min-w-0">
              <h2 className="lg:sr-only flex items-baseline justify-between mb-3 font-display font-extrabold text-[19px] tracking-[-0.025em] text-ink">
                {col.title}
                <span className="font-sans font-normal text-[13px] tracking-normal text-muted">{cards.length > 0 ? `${cards.length}, ${rand(col.goods)} in goods` : "None"}</span>
              </h2>
              <div className="space-y-3.5">
                {cards.length === 0 ? (
                  <p className="rounded-panel border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-muted">{col.empty}</p>
                ) : (
                  cards.map((order) => (
                    <ViewTransition key={order.id} name={`order-${order.id}`} enter="card-in" exit="card-out" update="card-move" share="card-travel" default="none">
                    <article className="lift surface s-plain rounded-[24px] p-4">
                      <div className="flex items-center gap-3">
                        <ProductThumb photoId={order.items[0]?.product.photos[0]?.id} />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-ink text-sm font-semibold truncate">{order.customer.name}</h3>
                          <div className="flex lg:max-xl:block items-baseline justify-between gap-2">
                            {stores.length > 1 ? <p className="text-muted text-[13px] truncate">{order.store.name}</p> : null}
                            <Waited long={long(order)} title={`Placed ${placedAt(order.createdAt)}`}>{waited(order.createdAt, now)}</Waited>
                          </div>
                        </div>
                      </div>
                      {/* The column names the stage; only Preparing holds two, so only there a badge says which. */}
                      {order.status === "CONFIRMED" ? <Badge variant="info" className="mt-3">Accepted, not started</Badge> : null}
                      <ul className="mt-3 space-y-1 text-sm text-ink-2">
                        {order.items.map((item) => (
                          <li key={item.id} className="flex gap-2">
                            <span className="w-6 shrink-0 font-semibold text-brand tabular-nums">{item.quantity}×</span>
                            <span className="min-w-0">{item.product.name}</span>
                          </li>
                        ))}
                      </ul>
                      {order.notes && <p className="mt-3 text-[13px] text-ink-2 bg-warn-soft rounded-xl px-3 py-2">“{order.notes}”</p>}
                      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
                        <MapPin size={13} className="mt-0.5 shrink-0" aria-hidden />
                        <span className="line-clamp-2">{order.deliveryAddress}</span>
                      </p>
                      <div className="mt-3 pt-3 border-t border-line">
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="text-muted">Goods</span>
                          <span className="text-ink font-semibold tabular-nums">{rand(Number(order.subtotal), true)}</span>
                        </div>
                        <p className="mt-0.5 mb-3 text-xs text-muted">
                          {rand(Number(order.total), true)} with delivery{orderFeeSum(order) ? ` (${orderFeeSum(order)})` : ""}
                        </p>
                        <OrderActions orderId={order.id} status={order.status} />
                      </div>
                    </article>
                    </ViewTransition>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {past.length > 0 && (
        <section className="mt-8" aria-labelledby="earlier">
          <h2 id="earlier" className="font-display font-extrabold text-[19px] tracking-[-0.025em] text-ink mb-3">Earlier orders</h2>
          <Card padding="none" className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="font-medium px-5 py-3">Customer</th>
                  <th scope="col" className="font-medium px-3 py-3">Store</th>
                  <th scope="col" className="font-medium px-3 py-3">Items</th>
                  <th scope="col" className="font-medium px-3 py-3">Placed</th>
                  <th scope="col" className="font-medium px-3 py-3">Result</th>
                  <th scope="col" className="font-medium px-5 py-3 text-right">Goods</th>
                </tr>
              </thead>
              <tbody>
                {past.map((order) => (
                  <tr key={order.id} className="border-t border-line hover:bg-ink/[0.03]">
                    <td className="px-5 py-3 font-medium text-ink whitespace-nowrap">{order.customer.name}</td>
                    <td className="px-3 py-3 text-ink-2 whitespace-nowrap">{order.store.name}</td>
                    <td className="px-3 py-3 text-muted max-w-80 truncate">{order.items.map((i) => `${i.quantity}× ${i.product.name}`).join(", ")}</td>
                    <td className="px-3 py-3 text-muted whitespace-nowrap">{placedAt(order.createdAt)}</td>
                    <td className="px-3 py-3"><Badge variant={order.status === "DELIVERED" ? "success" : "neutral"}>{ORDER_LABEL[order.status]}</Badge></td>
                    <td className="px-5 py-3 text-right text-ink whitespace-nowrap">{rand(Number(order.subtotal), true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}
    </div>
  );
}
