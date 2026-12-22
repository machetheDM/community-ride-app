import { MapPin, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { orderFeeSum } from "@/lib/delivery-fee";
import { ACTIVE_STATUSES, ORDER_LABEL, ownOrders } from "@/lib/store-orders";
import { rand, waited } from "@/lib/store-figures";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderActions } from "@/components/OrderActions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StoreFilter } from "@/components/ui/StoreFilter";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

/** The board's columns, left to right: where an order waits on the store, then on a rider. */
const COLUMNS = [
  { title: "New", statuses: ["PENDING"], empty: "No new orders." },
  { title: "Preparing", statuses: ["CONFIRMED", "PREPARING"], empty: "Nothing being prepared." },
  { title: "Ready", statuses: ["READY_FOR_PICKUP"], empty: "Nothing waiting for a rider." },
  { title: "With a rider", statuses: ["OUT_FOR_DELIVERY"], empty: "Nothing on the road." },
] as const;

/** When it was placed, in South African time: "19 Dec, 13:59". */
const placedAt = (date: Date) =>
  date.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const include = {
  // Name only: the page never shows the customer's phone, so it is not read.
  customer: { select: { name: true } },
  store: { select: { name: true } },
  items: { include: { product: { select: { name: true } } } },
} as const;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ store?: string | string[] }> }) {
  // The merchant id comes from the database through the session, never from the request, so
  // these lists are always the signed-in merchant's own. `?store=` only narrows them.
  const session = await requireMerchant();
  const { store: asked } = await searchParams;
  const stores = await prisma.store.findMany({ where: { merchantId: session.merchantId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } });
  const storeId = stores.find((s) => s.id === asked)?.id;
  const mine = ownOrders(session.merchantId, storeId);
  const now = new Date();

  // Read apart, so a busy day of finished orders can never push a waiting one off the board.
  const [active, past] = await Promise.all([
    prisma.order.findMany({ where: { ...mine, status: { in: [...ACTIVE_STATUSES] } }, orderBy: { createdAt: "asc" }, take: 200, include }),
    prisma.order.findMany({ where: { ...mine, status: { in: ["DELIVERED", "CANCELLED"] } }, orderBy: { createdAt: "desc" }, take: 20, include }),
  ]);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title="Orders"
        subtitle={`${active.length} on the go, longest waiting first. The board updates by itself.`}
        action={<StoreFilter stores={stores} selected={storeId ?? null} path="/dashboard/orders" />}
      />

      {/* One column per stage, with its count and the goods in it. Two columns on a tablet held
          upright, four from 1024 px. */}
      {active.length === 0 ? (
        <Card>
          <EmptyState title="No orders on the go" description="New orders appear here by themselves. Keep this page open and you will see them come in." icon={<Package size={26} className="text-ink" />} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 items-start">
          {COLUMNS.map((col) => {
            const cards = active.filter((o) => col.statuses.includes(o.status as never));
            const goods = cards.reduce((sum, o) => sum + Number(o.subtotal), 0);
            return (
              <section key={col.title} aria-label={`${col.title}, ${cards.length}`} className="rounded-panel bg-sunken p-2.5">
                <header className="flex items-center justify-between px-2.5 pt-1.5 pb-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                    {col.title}
                    <span className="min-w-6 h-6 px-2 rounded-pill bg-canvas text-xs flex items-center justify-center tabular-nums">{cards.length}</span>
                  </h2>
                  {cards.length > 0 ? <span className="text-xs text-muted tabular-nums">{rand(goods)}</span> : null}
                </header>
                <div className="space-y-2.5">
                  {cards.length === 0 ? (
                    <p className="px-2.5 pb-3 text-xs text-muted">{col.empty}</p>
                  ) : (
                    cards.map((order) => (
                      <article key={order.id} className="bg-canvas rounded-2xl p-4 shadow-[0_1px_2px_rgba(20,20,20,0.06)]">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-ink text-sm font-semibold truncate">{order.customer.name}</h3>
                            <p className="text-muted text-xs truncate mt-0.5">{order.store.name}</p>
                          </div>
                          <p className="shrink-0 text-right text-sm font-semibold text-ink tabular-nums" title={`Placed ${placedAt(order.createdAt)}`}>
                            {waited(order.createdAt, now)}
                          </p>
                        </div>
                        {/* The column names the stage; only Preparing holds two, so only there a badge says which. */}
                        {order.status === "CONFIRMED" ? <Badge variant="info" className="mt-2">Accepted, not started</Badge> : null}
                        <ul className="mt-3 space-y-1 text-sm text-ink-2">
                          {order.items.map((item) => (
                            <li key={item.id} className="flex gap-2">
                              <span className="w-6 shrink-0 font-semibold text-brand tabular-nums">{item.quantity}×</span>
                              <span className="min-w-0">{item.product.name}</span>
                            </li>
                          ))}
                        </ul>
                        {order.notes && <p className="mt-3 text-xs text-ink-2 bg-warn-soft rounded-lg px-3 py-2">“{order.notes}”</p>}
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
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {past.length > 0 && (
        <section className="mt-8" aria-labelledby="earlier">
          <h2 id="earlier" className="text-base font-semibold text-ink mb-3">Earlier orders</h2>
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
                  <tr key={order.id} className="border-t border-line hover:bg-surface">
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
