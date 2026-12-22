import Link from "next/link";
import { ArrowRight, CheckCircle2, ImageOff, Pill } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { PortalSession } from "@/lib/session";
import { ACTIVE_STATUSES, ORDER_LABEL, WAITING_STATUSES, ownOrders } from "@/lib/store-orders";
import { median, rand, saHour, salesByDay, startOfSaDay, todayAgainstYesterday, waited, windowStart } from "@/lib/store-figures";
import { pharmacyDesk } from "@/lib/pharmacy-desk";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderActions } from "@/components/OrderActions";
import { StoreToggle } from "@/components/StoreToggle";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { ColumnChart } from "@/components/ui/ColumnChart";
import { FeaturePanel } from "@/components/ui/FeaturePanel";

const DAYS = 14;
const ZONE = "Africa/Johannesburg";
const day = (d: Date, options: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-ZA", { timeZone: ZONE, ...options });

function Panel({ title, note, children, className = "" }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <div className="flex items-baseline justify-between gap-3 mb-5">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {note ? <span className="text-xs text-muted text-right">{note}</span> : null}
      </div>
      {children}
    </Card>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="px-5 py-4 xl:px-6 xl:py-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1.5 text-[28px] xl:text-[32px] leading-none font-semibold tracking-tight text-ink">{value}</p>
      <p className="mt-2 text-xs text-muted">{note}</p>
    </div>
  );
}

/**
 * A store owner's overview (round 4, docs/ui/round-2-direction.md): the orders waiting, with
 * their buttons, beside what sold and what sells, on one desktop screen. Every figure is a
 * count or sum of this merchant's own rows. Sales are goods delivered; the delivery fee is
 * the rider's and is never counted.
 */
export async function MerchantOverview({ session, merchantId }: { session: PortalSession; merchantId: string }) {
  const now = new Date();
  const from = windowStart(now, DAYS);
  const mine = ownOrders(merchantId);
  const deliveredLately = { ...mine, status: "DELIVERED" as const, deliveredAt: { gte: from } };

  const [placed, delivered, byStatus, stores, queue, best] = await Promise.all([
    prisma.order.findMany({ where: { ...mine, createdAt: { gte: windowStart(now, 2) } }, select: { createdAt: true } }),
    prisma.order.findMany({ where: deliveredLately, select: { subtotal: true, deliveredAt: true, createdAt: true, readyAt: true } }),
    prisma.order.groupBy({ by: ["status"], where: { ...mine, status: { in: [...ACTIVE_STATUSES] } }, _count: { _all: true } }),
    prisma.store.findMany({
      where: { merchantId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, isOpen: true, isApproved: true, openTime: true, closeTime: true, _count: { select: { orders: { where: { ...mine, status: { in: [...WAITING_STATUSES] } } } } } },
    }),
    // Longest waiting first: the order they should be dealt with.
    prisma.order.findMany({
      where: { ...mine, status: { in: [...WAITING_STATUSES] } },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        id: true, status: true, createdAt: true, subtotal: true,
        customer: { select: { name: true } },
        store: { select: { name: true } },
        items: { select: { quantity: true, productId: true, product: { select: { name: true } } } },
      },
    }),
    prisma.orderItem.groupBy({ by: ["productId"], where: { order: deliveredLately }, _sum: { quantity: true, totalPrice: true }, orderBy: { _sum: { quantity: "desc" } }, take: 5 }),
  ]);

  const desk = await pharmacyDesk(session);
  const products = await prisma.product.findMany({
    where: { id: { in: best.map((b) => b.productId) }, store: { merchantId } },
    select: { id: true, name: true, store: { select: { name: true } }, photos: { where: { status: "APPROVED" }, orderBy: { position: "asc" }, take: 1, select: { id: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const oldest = queue[0];
  // One picture for the dark panel: an approved photo of what the longest-waiting order holds,
  // or of anything this merchant sells. Served by /product-photo/[id], to this merchant only.
  const photo = await prisma.productPhoto.findFirst({
    where: { status: "APPROVED", product: oldest?.items[0] ? { id: oldest.items[0].productId } : { store: { merchantId } } },
    orderBy: { position: "asc" },
    select: { id: true, product: { select: { name: true } } },
  });

  const count = (...statuses: string[]) => byStatus.filter((g) => statuses.includes(g.status)).reduce((sum, g) => sum + g._count._all, 0);
  const waiting = count(...WAITING_STATUSES);
  const stages = [
    { label: "New", n: count("PENDING") },
    { label: "Preparing", n: count("CONFIRMED", "PREPARING") },
    { label: "Ready", n: count("READY_FOR_PICKUP") },
    { label: "With a rider", n: count("OUT_FOR_DELIVERY") },
  ];

  const sales = delivered.flatMap((o) => (o.deliveredAt ? [{ at: o.deliveredAt, goods: Number(o.subtotal) }] : []));
  const days = salesByDay(sales, now, DAYS);
  const sold = todayAgainstYesterday(sales, (s) => s.at, (s) => s.goods, now);
  const orders = todayAgainstYesterday(placed, (o) => o.createdAt, () => 1, now);
  const soldInWindow = days.reduce((sum, d) => sum + d.goods, 0);
  const soldOrders = days.reduce((sum, d) => sum + d.orders, 0);
  const minutesToReady = median(delivered.flatMap((o) => (o.readyAt ? [(o.readyAt.getTime() - o.createdAt.getTime()) / 60_000] : [])));

  const today = startOfSaDay(now);
  const perHour = new Map<number, number>();
  for (const o of placed) if (o.createdAt >= today) perHour.set(saHour(o.createdAt), (perHour.get(saHour(o.createdAt)) ?? 0) + 1);
  // 06:00 to 21:00, widened when an order came earlier or later, so none is left out.
  const seen = [...perHour.keys()];
  const firstHour = Math.min(6, ...seen);
  const lastHour = Math.max(21, ...seen);
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const mostSold = Math.max(1, ...best.map((b) => b._sum.quantity ?? 0));

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />
      <PageHeader title={`Hello, ${session.name}`} subtitle={day(now, { weekday: "long", day: "numeric", month: "long" })} />

      {desk && desk.waiting > 0 ? (
        <Link href="/dashboard/pharmacy" className="press mb-4 xl:mb-5 flex items-center gap-4 rounded-panel border border-line bg-canvas px-5 py-4 hover:bg-surface">
          <span className="w-10 h-10 rounded-pill bg-warn-soft text-warn flex items-center justify-center shrink-0"><Pill size={18} aria-hidden /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-ink">
              {desk.waiting} pharmacy {desk.waiting === 1 ? "order waits" : "orders wait"} for the pharmacist
            </span>
            {desk.questions > 0 ? (
              <span className="block text-sm text-muted">{desk.questions === 1 ? "One customer has asked a question." : `${desk.questions} customers have asked a question.`}</span>
            ) : null}
          </span>
          <ArrowRight size={16} className="text-muted" aria-hidden />
        </Link>
      ) : null}

      <Card padding="none" className="mb-4 xl:mb-5 grid grid-cols-2 xl:grid-cols-4 xl:divide-x divide-line">
        <Figure label="Goods sold today" value={rand(sold.today)} note={`${rand(sold.yesterday)} by this time yesterday`} />
        <Figure label="Orders today" value={String(orders.today)} note={`${orders.yesterday} by this time yesterday`} />
        <Figure label="Average order" value={soldOrders > 0 ? rand(soldInWindow / soldOrders) : "–"} note={soldOrders > 0 ? `${soldOrders} delivered in ${DAYS} days` : "No deliveries yet"} />
        <Figure label="Order to ready" value={minutesToReady === null ? "–" : `${Math.round(minutesToReady)} min`} note={minutesToReady === null ? "Shown once orders are marked ready" : `Typical time, last ${DAYS} days`} />
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:gap-5 xl:grid-cols-12 mb-4 xl:mb-5">
        {/* The page's one dark panel (P1): what is happening now. */}
        <div className="xl:col-span-4 grid">
          <FeaturePanel
            layout="column"
            eyebrow="Now"
            title={waiting > 0 ? `${waiting} ${waiting === 1 ? "order needs" : "orders need"} you` : "All caught up"}
            action={{ href: "/dashboard/orders", label: waiting > 0 ? "Open the board" : "View orders" }}
            image={photo ? { src: `/product-photo/${photo.id}`, alt: photo.product.name } : undefined}
          >
            <p>{oldest ? `Waiting longest: ${waited(oldest.createdAt, now)}, ${oldest.store.name}.` : "New orders appear here by themselves."}</p>
          </FeaturePanel>
        </div>

        <Card padding="none" className="xl:col-span-8 flex flex-col">
          <div className="grid grid-cols-4 border-b border-line" role="group" aria-label="Orders by stage">
            {stages.map((s) => (
              <div key={s.label} className="px-3 py-4 sm:px-6">
                <p className={`text-xl font-semibold leading-none tabular-nums ${s.n > 0 ? "text-ink" : "text-muted"}`}>{s.n}</p>
                <p className="mt-1.5 text-xs text-muted">{s.label}</p>
              </div>
            ))}
          </div>
          {queue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 p-10 text-center">
              <CheckCircle2 size={26} className="text-ok" aria-hidden />
              <p className="text-sm font-semibold text-ink">Nothing is waiting on you</p>
              <p className="text-sm text-muted">A new order shows here with its Accept button.</p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-line">
                {queue.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-6 py-3 min-h-16">
                    <div className="min-w-0 flex-1 basis-full sm:basis-52">
                      <p className="text-sm text-ink truncate">
                        <span className="font-semibold">{o.customer.name}</span> <span className="text-muted">· {o.store.name}</span>
                      </p>
                      <p className="text-xs text-muted truncate mt-0.5">{o.items.map((i) => `${i.quantity}× ${i.product.name}`).join(", ")}</p>
                    </div>
                    <div className="w-24 text-xs">
                      <p className="font-semibold text-ink-2">{ORDER_LABEL[o.status] ?? o.status}</p>
                      <p className="text-muted mt-0.5">{waited(o.createdAt, now)}</p>
                    </div>
                    <span className="w-20 ml-auto text-right text-sm font-semibold text-ink tabular-nums">{rand(Number(o.subtotal), true)}</span>
                    <div className="w-full xl:w-52"><OrderActions orderId={o.id} status={o.status} layout="row" /></div>
                  </li>
                ))}
              </ul>
              {waiting > queue.length ? (
                <Link href="/dashboard/orders" className="mt-auto border-t border-line px-6 h-12 flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-strong">
                  {waiting - queue.length} more waiting <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:gap-5 xl:grid-cols-12 mb-4 xl:mb-5">
        <Panel title="Goods sold" note={`${rand(soldInWindow)} in ${DAYS} days, delivery fees not counted`} className="xl:col-span-8">
          {soldOrders === 0 ? (
            <p className="h-60 flex items-center justify-center text-sm text-muted">Sales show here once your first order is delivered.</p>
          ) : (
            <ColumnChart
              title={`Goods sold per day, last ${DAYS} days`}
              unit="Goods sold"
              crowded
              format={(v) => rand(v)}
              columns={days.map((d) => ({
                key: d.start.toISOString(),
                label: d.today ? "Today" : day(d.start, { day: "numeric", month: "short" }),
                name: `${day(d.start, { weekday: "long", day: "numeric", month: "long" })}${d.today ? ", so far" : ""}`,
                value: d.goods,
                display: rand(d.goods),
                detail: `${d.orders} ${d.orders === 1 ? "order" : "orders"} delivered`,
                current: d.today,
              }))}
            />
          )}
        </Panel>
        <Panel title="Best sellers" note={`Last ${DAYS} days`} className="xl:col-span-4">
          {best.length === 0 ? (
            <p className="text-sm text-muted">What sells most shows here after your first deliveries.</p>
          ) : (
            <ol className="space-y-3.5">
              {best.map((b) => {
                const p = byId.get(b.productId);
                const sold = b._sum.quantity ?? 0;
                return (
                  <li key={b.productId} className="flex items-center gap-3">
                    {p?.photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- served by our own route, per session
                      <img src={`/product-photo/${p.photos[0].id}`} alt="" className="w-11 h-11 rounded-xl object-cover bg-sunken shrink-0" />
                    ) : (
                      <span className="w-11 h-11 rounded-xl bg-sunken text-muted flex items-center justify-center shrink-0"><ImageOff size={16} aria-hidden /></span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-medium text-ink truncate">{p?.name ?? "Product"}</span>
                        <span className="text-ink tabular-nums whitespace-nowrap">{sold} sold</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-pill bg-sunken" aria-hidden>
                        <div className="h-full rounded-pill bg-brand" style={{ width: `${(sold / mostSold) * 100}%` }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:gap-5 xl:grid-cols-12">
        <Panel title="Orders by hour today" note={`${orders.today} so far`} className="xl:col-span-8">
          <ColumnChart
            title="Orders placed per hour today"
            unit="Orders"
            height={180}
            format={(v) => String(v)}
            columns={hours.map((h) => ({
              key: String(h),
              label: h % 3 === 0 ? `${String(h).padStart(2, "0")}:00` : "",
              name: `${String(h).padStart(2, "0")}:00 to ${String((h + 1) % 24).padStart(2, "0")}:00`,
              value: perHour.get(h) ?? 0,
              display: `${perHour.get(h) ?? 0}`,
              detail: (perHour.get(h) ?? 0) === 1 ? "order" : "orders",
              current: h === saHour(now),
            }))}
          />
        </Panel>
        <Panel title="Your stores" note={`${stores.filter((s) => s.isOpen).length} of ${stores.length} open`} className="xl:col-span-4">
          <ul className="divide-y divide-line -my-2">
            {stores.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{s.name}</p>
                  <p className="text-xs text-muted">
                    {!s.isApproved ? "Waiting for approval" : s._count.orders > 0 ? `${s._count.orders} waiting` : "Nothing waiting"}
                    {s.openTime ? ` · ${s.openTime} to ${s.closeTime}` : ""}
                  </p>
                </div>
                <StoreToggle key={`${s.id}-${s.isOpen}`} storeId={s.id} storeName={s.name} initialOpen={s.isOpen} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
