import { CalendarDays, Clock, MapPin, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { orderFeeSum } from "@/lib/delivery-fee";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderActions } from "@/components/OrderActions";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] as const;

const statusBadge: Record<string, string> = {
  PENDING: "bg-info-soft text-info border-info/25",
  CONFIRMED: "bg-violet-soft text-violet border-violet/25",
  PREPARING: "bg-brand-soft text-brand border-brand/30",
  READY_FOR_PICKUP: "bg-info-soft text-info border-info/25",
  OUT_FOR_DELIVERY: "bg-warn-soft text-warn border-warn/25",
  DELIVERED: "bg-ok-soft text-ok border-ok/25",
  CANCELLED: "bg-danger-soft text-danger border-danger/25",
};

/** What each state means to the person behind the counter. */
const statusLabel: Record<string, string> = {
  PENDING: "New",
  CONFIRMED: "Accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** The board's columns, left to right: where an order waits on the store, then on a rider. */
const COLUMNS = [
  { title: "New", statuses: ["PENDING"], empty: "No new orders." },
  { title: "Preparing", statuses: ["CONFIRMED", "PREPARING"], empty: "Nothing being prepared." },
  { title: "Ready", statuses: ["READY_FOR_PICKUP"], empty: "Nothing waiting for a rider." },
  { title: "With rider", statuses: ["OUT_FOR_DELIVERY"], empty: "Nothing on the road." },
] as const;

/** The order's steps, for its progress bar. */
const STEPS = ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] as const;

/** When it was placed, in South African time: "19 Dec, 13:59". */
function placedAt(date: Date) {
  return new Date(date).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function timeAgo(date: Date) {
  const mins = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

async function getOrders(merchantId: string) {
  return prisma.order.findMany({
    // An errand's delivery order is the errand's, not a sale of this store (ADR 0017).
    where: { store: { merchantId }, errandId: null },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      // Name only: the page never shows the customer's phone, so it is not read.
      customer: { select: { name: true } },
      store: { select: { name: true } },
      items: { include: { product: { select: { name: true } } } },
    },
  });
}

export default async function OrdersPage() {
  // The merchant id comes from the database through the session, never from
  // the request, so this list is always the signed-in merchant's own.
  const session = await requireMerchant();

  const orders = await getOrders(session.merchantId);
  const active = orders.filter((o) => ACTIVE_STATUSES.includes(o.status as never));
  const past = orders.filter((o) => !ACTIVE_STATUSES.includes(o.status as never));

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />

      <PageHeader
        title="Orders"
        subtitle={`${active.length} active ${active.length === 1 ? "order" : "orders"} · the board updates by itself`}
        action={
          <span className="flex items-center gap-2 h-11 px-4 rounded-pill bg-surface text-xs text-muted">
            <span className="w-2 h-2 rounded-full bg-ok animate-pulse" aria-hidden />
            Auto-refresh on
          </span>
        }
      />

      {/* The board (round 3, the dashboard reference): one column per state, with its count and
          total; each card shows how far along the order is. Two columns on a tablet held upright,
          four from 1024 px. */}
      {active.length === 0 ? (
        <div className="bg-canvas border border-line rounded-panel p-12 flex flex-col items-center gap-3">
          <span className="w-14 h-14 rounded-full bg-surface flex items-center justify-center">
            <Package size={26} className="text-ink" aria-hidden />
          </span>
          <p className="text-ink font-semibold">No orders waiting</p>
          <p className="text-muted text-sm text-center max-w-xs">New orders appear here by themselves. Keep this page open and you will see them come in.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 items-start">
          {COLUMNS.map((col) => {
            const cards = active.filter((o) => col.statuses.includes(o.status as never));
            const total = cards.reduce((sum, o) => sum + Number(o.total), 0);
            return (
              <section key={col.title} aria-label={`${col.title}, ${cards.length}`} className="rounded-[24px] bg-sunken p-3">
                <header className="flex items-center justify-between px-2 pt-1 pb-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                    {col.title}
                    <span className="min-w-6 h-6 px-2 rounded-pill bg-canvas text-xs flex items-center justify-center tabular-nums">{cards.length}</span>
                  </h2>
                  <span className="text-xs text-muted tabular-nums">R {total.toFixed(0)}</span>
                </header>
                <div className="space-y-3">
                  {cards.length === 0 ? (
                    <p className="px-2 pb-2 text-xs text-muted">{col.empty}</p>
                  ) : (
                    cards.map((order) => {
                      const step = STEPS.indexOf(order.status as (typeof STEPS)[number]);
                      return (
                        <article key={order.id} className="bg-canvas rounded-[18px] p-4 shadow-[0_1px_2px_rgba(20,20,20,0.05)] space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-ink text-sm font-semibold truncate">{order.customer.name}</p>
                              <p className="text-muted text-xs truncate">{order.store.name}</p>
                            </div>
                            {/* The column names the state; only Preparing holds two, so only there a badge says which. */}
                            {col.statuses.length > 1 ? (
                              <span className={`text-[11px] px-2 py-0.5 rounded-pill font-semibold border shrink-0 ${statusBadge[order.status] ?? "bg-sunken text-ink-2"}`}>
                                {statusLabel[order.status] ?? order.status}
                              </span>
                            ) : null}
                          </div>
                          <ul className="text-sm text-ink-2 space-y-0.5">
                            {order.items.slice(0, 3).map((item) => (
                              <li key={item.id} className="truncate">
                                <span className="text-brand font-semibold">{item.quantity}×</span> {item.product.name}
                              </li>
                            ))}
                            {order.items.length > 3 ? <li className="text-xs text-muted">and {order.items.length - 3} more</li> : null}
                          </ul>
                          {order.notes && <p className="text-xs text-muted italic border-l-2 border-line pl-2">“{order.notes}”</p>}
                          {/* How far along: placed, accepted, preparing, ready, with the rider. */}
                          <div className="h-1.5 rounded-pill bg-sunken overflow-hidden" role="img" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
                            <div className="h-full rounded-pill bg-brand" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted">
                            <span className="flex items-center gap-1"><Clock size={12} aria-hidden /> {timeAgo(order.createdAt)}</span>
                            <span className="flex items-center gap-1"><CalendarDays size={12} aria-hidden /> {placedAt(order.createdAt)}</span>
                          </div>
                          <div className="flex items-start gap-1.5 text-xs text-muted">
                            <MapPin size={12} className="mt-0.5 shrink-0" aria-hidden />
                            <span className="line-clamp-2">{order.deliveryAddress}</span>
                          </div>
                          <div className="pt-3 border-t border-line space-y-3">
                            <div className="flex items-baseline justify-between">
                              <span className="text-xs text-muted">Total</span>
                              <span className="text-ink font-semibold tabular-nums whitespace-nowrap">R {Number(order.total).toFixed(2)}</span>
                            </div>
                            {orderFeeSum(order) ? <p className="text-[11px] text-muted">Delivery: {orderFeeSum(order)}</p> : null}
                            <OrderActions orderId={order.id} status={order.status} />
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Past orders */}
      {past.length > 0 && (
        <div className="mt-10">
          <h2 className="text-sm font-semibold text-ink-2 mb-3">Earlier orders</h2>
          <div className="bg-canvas border border-line rounded-panel divide-y divide-line">
            {past.slice(0, 15).map((order) => (
              <div key={order.id} className="flex items-center justify-between p-4 gap-3">
                <div className="min-w-0">
                  <p className="text-ink-2 text-sm truncate">{order.customer.name}</p>
                  <p className="text-muted text-xs">{timeAgo(order.createdAt)} · {order.items.length} items</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-xs px-2 py-1 rounded-md font-semibold border ${statusBadge[order.status] ?? "bg-sunken text-ink-2"}`}>
                    {statusLabel[order.status] ?? order.status}
                  </span>
                  <span className="text-muted text-sm w-20 text-right">R {Number(order.total).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
