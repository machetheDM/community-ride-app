import { ShoppingBasket, UserCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { ERRAND_CLOSE_REASONS, depositReference } from "@ride/db/errands";
import { closeErrandAction, saveErrandSettingsAction } from "@/lib/errand-actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";

export const metadata = { title: "Errands" };
export const dynamic = "force-dynamic";

/**
 * Shopper and pharmacy errands, the admin's side (backlog R9 and R10, ADR 0017): the
 * settings, who may shop, and counts by state. No list contents, prices or medicines are
 * shown here: those belong to the customer, the shopper and the pharmacy (ER-3, ER-5).
 */
export default async function ErrandsPage() {
  await requireCapability("errands.configure");
  const [config, counts, riders, pricing, openErrands] = await Promise.all([
    prisma.errandConfig.findUnique({ where: { id: "default" } }),
    prisma.errand.groupBy({ by: ["kind", "status"], _count: { _all: true } }),
    prisma.user.findMany({
      where: { role: "ERRAND_AGENT" },
      select: { id: true, name: true, shopperProfile: { select: { isApproved: true } }, payeeAccount: { select: { last4: true } } },
      orderBy: { name: "asc" },
      take: 100,
    }),
    // The fee every lane takes, read as the API reads it: never a number typed on this page.
    prisma.pricingConfig.findFirst({ where: { name: "Standard Ride", isActive: true }, select: { platformFeePercent: true } }),
    // States only. Neither the customer's name nor what was ordered: that someone uses the
    // pharmacy is itself about their health (ER-5). The customer gives support the reference.
    prisma.errand.findMany({
      where: { status: { in: ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"] } },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        kind: true,
        status: true,
        createdAt: true,
        depositConfirmedAt: true,
        payee: { select: { name: true } },
        order: { select: { delivery: { select: { status: true } } } },
      },
    }),
  ]);
  const feePercent = pricing?.platformFeePercent ?? 30;
  const placeholder = !config?.feesSetAt;
  const statuses = ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED", "DELIVERED", "CANCELLED", "DECLINED"];
  const count = (kind: string, status: string) => counts.find((c) => c.kind === kind && c.status === status)?._count._all ?? 0;

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-8 page-enter">
      <PageHeader
        title="Errands"
        subtitle="The shopper (R9) and pharmacy delivery (R10). Customers pay goods straight to the shopper or pharmacy; we record our fees as owed."
      />

      <Card>
        <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
          <ShoppingBasket size={18} aria-hidden /> Settings {placeholder && <Badge variant="warning">PLACEHOLDER fees</Badge>}
        </h2>
        <p className="text-sm text-muted mb-5">
          {placeholder
            ? "These fee amounts are marked as placeholders. Tick the box once they are the owner's."
            : "The owner's decisions of 20 December 2026: R10 an order for one or two stores, 40% more (R14) from three stores, a R10 pharmacy service fee, a R600 limit and a 50% deposit."}{" "}
          We take our {feePercent}% from each of the two fees; the Errand Agent or pharmacy keeps the rest.
        </p>
        <ActionForm
          action={saveErrandSettingsAction}
          submitLabel="Save settings"
          fields={[
            { name: "shopperFeeBase", label: "Shopping fee, 1 or 2 stores (R)", type: "number", required: true, defaultValue: config?.shopperFeeBase.toFixed(2) ?? "10.00" },
            { name: "bigListStores", label: "A bigger list from this many stores", type: "number", required: true, defaultValue: String(config?.shopperFeeBigListStores ?? 3) },
            { name: "bigListPercent", label: "A bigger list costs this % more (once)", type: "number", required: true, defaultValue: String(config?.shopperFeeBigListPercent ?? 40) },
            { name: "pharmacyServiceFee", label: "Pharmacy service fee (R)", type: "number", required: true, defaultValue: config?.pharmacyServiceFee.toFixed(2) ?? "10.00" },
            { name: "orderLimit", label: "Goods limit per errand (R)", type: "number", required: true, defaultValue: config?.orderLimit.toFixed(2) ?? "600.00" },
            {
              name: "minCompletedJobs",
              label: "Completed rides or deliveries before a first list",
              type: "number",
              required: true,
              defaultValue: String(config?.minCompletedJobs ?? 1),
              hint: "The owner's answer to question 22: 1.",
            },
            { name: "depositPercent", label: "Deposit (%)", type: "number", required: true, defaultValue: String(config?.depositPercent ?? 50) },
            { name: "ownerDecided", label: "These fee amounts are the owner's decision", type: "checkbox", defaultValue: placeholder ? "" : "on" },
          ]}
        />
      </Card>

      <section className="space-y-3" aria-labelledby="counts-heading">
        <h2 id="counts-heading" className="text-sm font-semibold text-ink">Errands by state</h2>
        <Card padding="sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-2 pr-4 font-medium">State</th>
                <th className="py-2 pr-4 font-medium">Shopper</th>
                <th className="py-2 font-medium">Pharmacy</th>
              </tr>
            </thead>
            <tbody>
              {statuses.map((s) => (
                <tr key={s} className="border-t border-line">
                  <td className="py-2 pr-4 text-ink">{s.replace("_", " ").toLowerCase()}</td>
                  <td className="py-2 pr-4 tabular-nums">{count("SHOPPER", s)}</td>
                  <td className="py-2 tabular-nums">{count("PHARMACY", s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section className="space-y-3" aria-labelledby="open-heading">
        <h2 id="open-heading" className="text-sm font-semibold text-ink">Open errands</h2>
        <p className="text-sm text-muted">
          Close one only when it cannot finish: the customer is freed to send another, and any rider holding it is freed too. We never
          held the money. If a deposit was paid, closing records that the Errand Agent or pharmacy is to return it; it does not return it.
        </p>
        {openErrands.length === 0 ? (
          <EmptyState title="Nothing open" description="Lists and pharmacy orders appear here until they are delivered." />
        ) : (
          openErrands.map((e) => (
            <Card key={e.id} padding="sm">
              <div className="flex flex-wrap items-center gap-3 mb-3">
                <span className="font-semibold text-ink tabular-nums">{depositReference(e.id)}</span>
                <Badge>{e.kind === "PHARMACY" ? "Pharmacy" : "Errand Agent"}</Badge>
                <Badge variant={e.order?.delivery?.status === "FAILED" ? "danger" : "info"}>
                  {e.order?.delivery?.status === "FAILED" ? "delivery failed" : e.status.replace("_", " ").toLowerCase()}
                </Badge>
                <span className="text-sm text-muted">
                  Sent {e.createdAt.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" })}
                  {e.payee ? ` · ${e.payee.name}` : " · nobody has taken it"}
                  {e.depositConfirmedAt ? " · deposit paid" : ""}
                </span>
              </div>
              <ActionForm
                action={closeErrandAction}
                hidden={{ errandId: e.id }}
                submitLabel="Close this errand"
                submitVariant="quiet"
                successMessage="Closed. Both sides have been told."
                fields={[
                  {
                    name: "reason",
                    label: "Why",
                    type: "select",
                    required: true,
                    options: Object.entries(ERRAND_CLOSE_REASONS).map(([value, label]) => ({ value, label })),
                  },
                ]}
              />
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3" aria-labelledby="agents-heading">
        <h2 id="agents-heading" className="text-sm font-semibold text-ink flex items-center gap-2">
          <UserCheck size={16} aria-hidden /> Errand Agents
        </h2>
        <p className="text-sm text-muted">
          Errand Agents are their own team, registered and approved in Members, with their own fee plan (Fees). Each saves their
          own bank account in the driver app before taking a list.
        </p>
        {riders.length === 0 ? (
          <EmptyState title="No Errand Agents yet" description="Register one in Members." />
        ) : (
          riders.map((r) => (
            <Card key={r.id} padding="sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-ink">{r.name}</span>
                {r.shopperProfile?.isApproved ? <Badge variant="success" dot>Approved</Badge> : <Badge variant="warning">Waiting for approval</Badge>}
                <span className="text-sm text-muted">{r.payeeAccount ? `Account ending ${r.payeeAccount.last4}` : "No account saved"}</span>
              </div>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
