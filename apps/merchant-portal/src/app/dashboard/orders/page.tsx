import { Clock, MapPin, Package } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { orderFeeSum } from "@/lib/delivery-fee";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderActions } from "@/components/OrderActions";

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

function timeAgo(date: Date) {
  const mins = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

async function getOrders(merchantId: string) {
  return prisma.order.findMany({
    where: { store: { merchantId } },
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

      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Orders</h1>
          <p className="text-muted text-sm mt-1">
            {active.length} active {active.length === 1 ? "order" : "orders"} · live updating
          </p>
        </div>
        <span className="flex items-center gap-2 text-xs text-muted">
          <span className="w-2 h-2 rounded-full bg-ok animate-pulse" />
          Auto-refresh on
        </span>
      </div>

      {/* Active orders */}
      {active.length === 0 ? (
        <div className="bg-canvas border border-line rounded-xl p-12 flex flex-col items-center gap-3">
          <span className="w-14 h-14 rounded-full bg-surface flex items-center justify-center">
            <Package size={26} className="text-ink" aria-hidden />
          </span>
          <p className="text-ink font-semibold">No orders waiting</p>
          <p className="text-muted text-sm text-center max-w-xs">New orders appear here by themselves. Keep this page open and you will see them come in.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {active.map((order) => (
            <div key={order.id} className="bg-canvas border border-line rounded-xl overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-line">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-sunken flex items-center justify-center text-ink font-bold text-sm shrink-0">
                    {order.customer.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-ink text-sm font-semibold truncate">{order.customer.name}</p>
                    <p className="text-muted text-xs flex items-center gap-1">
                      <Clock size={11} /> {timeAgo(order.createdAt)} · {order.store.name}
                    </p>
                  </div>
                </div>
                <span className={`text-xs px-2 py-1 rounded-md font-semibold border shrink-0 ${statusBadge[order.status] ?? "bg-sunken text-ink-2"}`}>
                  {statusLabel[order.status] ?? order.status}
                </span>
              </div>

              <div className="p-4 space-y-2">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-sm">
                    <span className="text-ink-2">
                      <span className="text-brand font-semibold">{item.quantity}×</span> {item.product.name}
                    </span>
                    <span className="text-muted">R {Number(item.totalPrice).toFixed(2)}</span>
                  </div>
                ))}
                {order.notes && (
                  <p className="text-xs text-muted italic border-l-2 border-line pl-2 mt-2">
                    “{order.notes}”
                  </p>
                )}
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink-2">Delivery</span>
                  <span className="text-muted">R {Number(order.deliveryFee).toFixed(2)}</span>
                </div>
                {orderFeeSum(order) && <p className="text-xs text-muted">{orderFeeSum(order)}</p>}
                <div className="flex items-start gap-1.5 text-xs text-muted pt-2 border-t border-line mt-2">
                  <MapPin size={12} className="mt-0.5 shrink-0" />
                  <span>{order.deliveryAddress}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 p-4 bg-sunken border-t border-line">
                <div>
                  <p className="text-muted text-xs uppercase tracking-wide">Total</p>
                  <p className="text-ink font-bold text-lg tabular-nums">R {Number(order.total).toFixed(2)}</p>
                </div>
                <OrderActions orderId={order.id} status={order.status} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Past orders */}
      {past.length > 0 && (
        <div className="mt-10">
          <h2 className="text-sm font-semibold text-ink-2 mb-3">Earlier orders</h2>
          <div className="bg-canvas border border-line rounded-xl divide-y divide-line">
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
