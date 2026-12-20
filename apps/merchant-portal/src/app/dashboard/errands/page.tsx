import { ShoppingBasket, UserCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { saveErrandSettingsAction, setShopperAction } from "@/lib/errand-actions";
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
  const [config, counts, riders] = await Promise.all([
    prisma.errandConfig.findUnique({ where: { id: "default" } }),
    prisma.errand.groupBy({ by: ["kind", "status"], _count: { _all: true } }),
    prisma.user.findMany({
      where: { role: "RIDER", riderProfile: { isApproved: true } },
      select: { id: true, name: true, shopperProfile: { select: { isApproved: true } }, payeeAccount: { select: { last4: true } } },
      orderBy: { name: "asc" },
      take: 100,
    }),
  ]);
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
            ? "The three fee amounts are placeholders until the owner decides them (ADR 0017). Tick the box once they are his."
            : "The fee amounts are the owner's decision."}{" "}
          The R600 limit and the 50% deposit are the owner&apos;s decisions of 20 December 2026.
        </p>
        <ActionForm
          action={saveErrandSettingsAction}
          submitLabel="Save settings"
          fields={[
            { name: "shopperFeeBase", label: "Shopper fee, fixed part (R)", type: "number", required: true, defaultValue: config?.shopperFeeBase.toFixed(2) ?? "25.00" },
            { name: "shopperFeePerStore", label: "Shopper fee per store (R)", type: "number", required: true, defaultValue: config?.shopperFeePerStore.toFixed(2) ?? "10.00" },
            { name: "pharmacyServiceFee", label: "Pharmacy service fee (R)", type: "number", required: true, defaultValue: config?.pharmacyServiceFee.toFixed(2) ?? "15.00" },
            { name: "orderLimit", label: "Goods limit per errand (R)", type: "number", required: true, defaultValue: config?.orderLimit.toFixed(2) ?? "600.00" },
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

      <section className="space-y-3" aria-labelledby="shoppers-heading">
        <h2 id="shoppers-heading" className="text-sm font-semibold text-ink flex items-center gap-2">
          <UserCheck size={16} aria-hidden /> Shoppers
        </h2>
        <p className="text-sm text-muted">
          Until the owner decides who shoppers are, a shopper is an approved scooter rider you mark here. They need their own bank
          account saved in the driver app before they can take a list.
        </p>
        {riders.length === 0 ? (
          <EmptyState title="No approved riders" description="Approve a scooter rider in Members first." />
        ) : (
          riders.map((r) => {
            const isShopper = r.shopperProfile?.isApproved === true;
            return (
              <Card key={r.id} padding="sm">
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <span className="font-semibold text-ink">{r.name}</span>
                  {isShopper ? <Badge variant="success" dot>Shopper</Badge> : <Badge>Rider</Badge>}
                  <span className="text-sm text-muted">{r.payeeAccount ? `Account ending ${r.payeeAccount.last4}` : "No account saved"}</span>
                </div>
                <ActionForm
                  action={setShopperAction}
                  hidden={{ userId: r.id, approve: isShopper ? "false" : "true" }}
                  fields={[]}
                  submitLabel={isShopper ? "Stop shopping" : "Make a shopper"}
                  submitVariant={isShopper ? "quiet" : "primary"}
                />
              </Card>
            );
          })
        )}
      </section>
    </div>
  );
}
