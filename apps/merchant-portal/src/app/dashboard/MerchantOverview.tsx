import { ViewTransition } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Equal, Pill, ReceiptText, Timer, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { PortalSession } from "@/lib/session";
import { ACTIVE_STATUSES, ORDER_LABEL, WAITING_STATUSES, firstPhoto, ownOrders } from "@/lib/store-orders";
import { median, rand, saHour, salesByDay, soldSoFar, startOfSaDay, todayAgainstYesterday, usualMinutes, waited, waitsLong, windowStart } from "@/lib/store-figures";
import { businessKind, kindSelect } from "@/lib/business-kind";
import { pharmacyDesk } from "@/lib/pharmacy-desk";
import { AutoRefresh } from "@/components/AutoRefresh";
import { OrderActions } from "@/components/OrderActions";
import { StoreToggle } from "@/components/StoreToggle";
import { Awning } from "@/components/brand/Awning";
import { BusinessPicture } from "@/components/brand/BusinessPicture";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { ColumnChart } from "@/components/ui/ColumnChart";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { SoldSoFarChart } from "@/components/ui/SoldSoFarChart";
import { StageRoute } from "@/components/ui/StageRoute";
import { Waited } from "@/components/ui/Waited";

const DAYS = 14;
const ZONE = "Africa/Johannesburg";
const day = (d: Date, options: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-ZA", { timeZone: ZONE, ...options });

function Panel({ title, note, children, className = "", surface }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string; surface?: "lead" | "warm" }) {
  return (
    <Card surface={surface} className={`flex flex-col ${className}`}>
      <div className="flex items-baseline justify-between gap-3 mb-5">
        <h2 className="font-display font-extrabold text-[19px] leading-tight tracking-[-0.025em] text-ink">{title}</h2>
        {note ? <span className="text-[13px] text-muted text-right">{note}</span> : null}
      </div>
      {children}
    </Card>
  );
}

/** One figure on a tinted card, with something small beside it: bars, or the figure's icon. */
function Figure({ label, value, note, children, icon: Icon, className = "", surface }: { surface: "mint" | "teal" | "sand"; label: string; value: string; note: string; children?: React.ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <Card padding="none" surface={surface} className={`px-5 py-5 xl:px-6 flex items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0 self-start">
        <p className="text-sm text-muted">{label}</p>
        <p className="my-2 font-display font-extrabold text-[32px] xl:text-[38px] leading-none tracking-[-0.035em] text-ink whitespace-nowrap">{value}</p>
        <p className="text-[13px] text-muted">{note}</p>
      </div>
      {children}
      {Icon ? <span className={`hidden lg:flex shrink-0 w-14 h-14 rounded-[20px] ${surface === "sand" ? "tile-warm" : "tile"} items-center justify-center`} aria-hidden><Icon size={25} /></span> : null}
    </Card>
  );
}

/** Today so far against yesterday by the same time, in words that hold when it is less, the same or nothing. */
function Against({ today, yesterday }: { today: number; yesterday: number }) {
  if (today === 0 && yesterday === 0) return <p className="text-sm text-on-deep-muted">Nothing delivered yet today, or by this time yesterday.</p>;
  const by = today - yesterday;
  const [Icon, words] = by > 0 ? [TrendingUp, `${rand(by)} more`] : by < 0 ? [TrendingDown, `${rand(-by)} less`] : [Equal, "The same"];
  return (
    <p className="text-[13px] text-on-deep-muted">
      <span className={`inline-flex items-center gap-2 rounded-pill pl-2.5 pr-3.5 h-8 text-sm font-bold whitespace-nowrap ${by > 0 ? "bg-live text-ink" : "bg-deep-raised text-canvas"}`}>
        <Icon size={17} strokeWidth={2.4} aria-hidden /> {words}
      </span>
      <span className="block mt-2">{by === 0 ? "as" : "than"} by this time yesterday</span>
    </p>
  );
}

/**
 * A store owner's overview (round 5, the owner's choice A, docs/ui/portal-round-5/README.md):
 * what sold today on the green, then the orders waiting, with their buttons, beside what sells. Every figure is a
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
      select: { id: true, name: true, isOpen: true, isApproved: true, openTime: true, closeTime: true, ...kindSelect, _count: { select: { orders: { where: { ...mine, status: { in: [...WAITING_STATUSES] } } } } } },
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
        items: { select: { quantity: true, product: { select: { name: true, photos: firstPhoto } } } },
      },
    }),
    prisma.orderItem.groupBy({ by: ["productId"], where: { order: deliveredLately }, _sum: { quantity: true, totalPrice: true }, orderBy: { _sum: { quantity: "desc" } }, take: 5 }),
  ]);

  const desk = await pharmacyDesk(session);
  const products = await prisma.product.findMany({
    where: { id: { in: best.map((b) => b.productId) }, store: { merchantId } },
    select: { id: true, name: true, photos: firstPhoto },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const count = (...statuses: string[]) => byStatus.filter((g) => statuses.includes(g.status)).reduce((sum, g) => sum + g._count._all, 0);
  const waiting = count(...WAITING_STATUSES);
  const stages = [
    { key: "new", title: "New", count: count("PENDING") },
    { key: "preparing", title: "Preparing", count: count("CONFIRMED", "PREPARING") },
    { key: "ready", title: "Ready", count: count("READY_FOR_PICKUP") },
    { key: "rider", title: "With a rider", count: count("OUT_FOR_DELIVERY") },
  ];

  const sales = delivered.flatMap((o) => (o.deliveredAt ? [{ at: o.deliveredAt, goods: Number(o.subtotal) }] : []));
  const days = salesByDay(sales, now, DAYS);
  const sold = todayAgainstYesterday(sales, (s) => s.at, (s) => s.goods, now);
  const orders = todayAgainstYesterday(placed, (o) => o.createdAt, () => 1, now);
  const soldInWindow = days.reduce((sum, d) => sum + d.goods, 0);
  const soldOrders = days.reduce((sum, d) => sum + d.orders, 0);
  const usual = usualMinutes(delivered);
  const minutesToReady = median(delivered.flatMap((o) => (o.readyAt ? [(o.readyAt.getTime() - o.createdAt.getTime()) / 60_000] : [])));

  const today = startOfSaDay(now);
  const perHour = new Map<number, number>();
  for (const o of placed) if (o.createdAt >= today) perHour.set(saHour(o.createdAt), (perHour.get(saHour(o.createdAt)) ?? 0) + 1);
  // From 06:00, or the first order if it came earlier, to now, so none is left out.
  const firstHour = Math.min(6, saHour(now), ...perHour.keys());
  const hours = Array.from({ length: saHour(now) - firstHour + 1 }, (_, i) => ({ hour: firstHour + i, orders: perHour.get(firstHour + i) ?? 0 }));
  const mostInAnHour = Math.max(1, ...hours.map((h) => h.orders));
  const mostSold = Math.max(1, ...best.map((b) => b._sum.quantity ?? 0));

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title={`Hello, ${session.name}`}
        subtitle={day(now, { weekday: "long", day: "numeric", month: "long" })}
        action={
          desk && desk.waiting > 0 ? (
            <Link href="/dashboard/pharmacy" className="press inline-flex items-center gap-2.5 min-h-11 py-2 px-5 rounded-pill bg-canvas text-ink text-sm font-semibold hover:bg-surface">
              <Pill size={17} className="shrink-0" aria-hidden />
              <span>
                {desk.waiting} pharmacy {desk.waiting === 1 ? "order waits" : "orders wait"} for the pharmacist
                {desk.questions > 0 ? <span className="font-normal text-muted">, {desk.questions} with a question</span> : null}
              </span>
              <ArrowRight size={16} className="shrink-0" aria-hidden />
            </Link>
          ) : null
        }
      >
        <div className="grid gap-x-8 gap-y-7 items-center mt-7 md:grid-cols-[auto_minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)_230px] 2xl:grid-cols-[auto_minmax(0,1fr)_320px] 2xl:gap-x-12">
          <div className="lg:pr-4">
            <p className="text-sm text-on-deep">Goods sold today</p>
            <p className="mt-2 mb-4 font-display font-extrabold text-[58px] lg:text-[66px] 2xl:text-[82px] leading-none tracking-[-0.045em] whitespace-nowrap">{rand(sold.today)}</p>
            <Against {...sold} />
          </div>
          {sold.today + sold.yesterday > 0 ? <SoldSoFarChart points={soldSoFar(sales, now)} /> : <p className="hidden md:block text-sm text-on-deep-muted max-w-xs justify-self-center">A line of today&apos;s sales draws here from your first delivery.</p>}
          {/* What this business sells, standing on the sheet's edge. */}
          <BusinessPicture kind={businessKind(stores)} className="hidden xl:block relative z-10 self-end w-full h-auto -mb-14 2xl:-mb-16" />
        </div>
      </PageHeader>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4 xl:gap-5 mb-4 xl:mb-5">
        <Figure surface="mint" className="col-span-2 md:col-span-1" label="Orders today" value={String(orders.today)} note={`${orders.yesterday} by this time yesterday`}>
          <div className="flex md:hidden lg:flex items-end gap-1 h-12" aria-hidden>
            {hours.slice(-12).map((h) => (
              <span
                key={h.hour}
                title={`${String(h.hour).padStart(2, "0")}:00: ${h.orders} ${h.orders === 1 ? "order" : "orders"}`}
                className="w-2 xl:w-2.5 h-full flex items-end"
              >
                <span className={`bar-grow w-full rounded-[4px] ${h.orders === 0 ? "bg-line-strong" : h.hour === saHour(now) ? "bar-today" : "bar-earlier"}`} style={{ height: h.orders === 0 ? 3 : `${(h.orders / mostInAnHour) * 100}%` }} />
              </span>
            ))}
          </div>
          <span className="sr-only">{hours.filter((h) => h.orders > 0).map((h) => `${String(h.hour).padStart(2, "0")}:00, ${h.orders}`).join("; ")}</span>
        </Figure>
        <Figure surface="teal" label="Average order" value={soldOrders > 0 ? rand(soldInWindow / soldOrders) : "–"} note={soldOrders > 0 ? `${soldOrders} delivered in ${DAYS} days` : "No deliveries yet"} icon={ReceiptText} />
        <Figure surface="sand" label="Order to ready" value={minutesToReady === null ? "–" : `${Math.round(minutesToReady)} min`} note={minutesToReady === null ? "Shown once orders are ready" : `Typical, last ${DAYS} days`} icon={Timer} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:gap-5 xl:grid-cols-12 mb-4 xl:mb-5">
        <Panel
          title={waiting > 0 ? `${waiting} ${waiting === 1 ? "order needs" : "orders need"} you` : "All caught up"}
          note={<Link href="/dashboard/orders" className="font-semibold text-brand hover:text-brand-strong inline-flex items-center min-h-11 -my-3">Open the board</Link>}
          className="xl:col-span-8"
          surface="lead"
        >
          <StageRoute stages={stages} ground="sheet" />
          {queue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 px-6 pt-10 pb-6 text-center">
              <CheckCircle2 size={26} className="text-ok" aria-hidden />
              <p className="text-sm font-semibold text-ink">Nothing is waiting on you</p>
              <p className="text-sm text-muted">A new order shows here with its Accept button.</p>
            </div>
          ) : (
            <>
              <ul className="mt-5 divide-y divide-line border-t border-line">
                {queue.map((o, i) => (
                  // Done rows leave, and the next in line moves up into its place.
                  <ViewTransition key={o.id} name={`waiting-${o.id}`} enter="card-in" exit="card-out" update="card-move" share="card-travel" default="none">
                  <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
                    <ProductThumb photoId={o.items[0]?.product.photos[0]?.id} />
                    <div className="min-w-0 flex-1 basis-28">
                      <p className="text-sm font-semibold text-ink truncate">
                        {o.customer.name} {stores.length > 1 ? <span className="font-normal text-muted">· {o.store.name}</span> : null}
                      </p>
                      <p className="text-[13px] text-muted line-clamp-2 mt-0.5">{o.items.map((it) => `${it.quantity}× ${it.product.name}`).join(", ")}</p>
                    </div>
                    <div className="shrink-0 w-[104px]">
                      <Waited long={waitsLong(o.createdAt, now, usual)}>{waited(o.createdAt, now)}</Waited>
                      <p className="text-[13px] text-muted mt-0.5">{ORDER_LABEL[o.status] ?? o.status}</p>
                    </div>
                    <span className="hidden lg:block xl:hidden min-[1400px]:block w-20 text-right text-sm font-semibold text-ink tabular-nums">{rand(Number(o.subtotal), true)}</span>
                    <div className="w-full sm:w-auto lg:w-52 flex sm:justify-end"><OrderActions orderId={o.id} status={o.status} layout="row" main={i === 0} /></div>
                  </li>
                  </ViewTransition>
                ))}
              </ul>
              {waiting > queue.length ? (
                <Link href="/dashboard/orders" className="mt-auto -mb-2 pt-1 border-t border-line min-h-12 flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-strong">
                  {waiting - queue.length} more waiting <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </>
          )}
        </Panel>

        <Panel title="Best sellers" note={`Last ${DAYS} days`} surface="warm" className="xl:col-span-4">
          {best.length === 0 ? (
            <p className="text-sm text-muted">What sells most shows here after your first deliveries.</p>
          ) : (
            <ol className="flex-1 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-1 xl:flex xl:flex-col xl:justify-around">
              {best.map((b) => {
                const p = byId.get(b.productId);
                const sold = b._sum.quantity ?? 0;
                return (
                  <li key={b.productId} className="flex items-center gap-3.5">
                    <ProductThumb photoId={p?.photos[0]?.id} className="w-[54px] h-[54px] rounded-[17px]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-semibold text-ink truncate">{p?.name ?? "Product"}</span>
                        <span className="text-ink tabular-nums whitespace-nowrap">{sold} sold</span>
                      </div>
                      <div className="mt-2 h-[7px] rounded-pill bar-track" aria-hidden>
                        <div className="h-full rounded-pill bar-progress" style={{ width: `${(sold / mostSold) * 100}%` }} />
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
        <Panel title="Goods sold" note={`${rand(soldInWindow)} in ${DAYS} days, delivery fees not counted`} className="xl:col-span-8">
          {soldOrders === 0 ? (
            <p className="h-60 flex items-center justify-center text-sm text-muted">Sales show here once your first order is delivered.</p>
          ) : (
            <ColumnChart
              title={`Goods sold per day, last ${DAYS} days`}
              unit="Goods sold"
              crowded
              height={300}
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
        <Panel title={stores.length === 1 ? "Your store" : "Your stores"} note={`${stores.filter((s) => s.isOpen).length} of ${stores.length} open`} className="xl:col-span-4">
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
            {stores.map((s) => (
              <li key={s.id} className={`rounded-[18px] overflow-hidden surface ${s.isOpen ? "s-open" : "s-closed"}`}>
                <Awning open={s.isOpen} className="h-5" />
                <div className="flex items-center justify-between gap-3 pl-4 pr-3 pb-1.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{s.name}</p>
                    <p className="text-[13px] text-ink-2">
                      {!s.isApproved ? "Waiting for approval" : s._count.orders > 0 ? `${s._count.orders} waiting` : "Nothing waiting"}
                      {s.openTime ? <>{" · "}<span className="whitespace-nowrap">{s.openTime} to {s.closeTime}</span></> : null}
                    </p>
                  </div>
                  <StoreToggle key={`${s.id}-${s.isOpen}`} storeId={s.id} storeName={s.name} initialOpen={s.isOpen} />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
