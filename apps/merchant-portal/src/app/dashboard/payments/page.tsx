import { DollarSign, CreditCard, Banknote } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatCard } from "@/components/ui/StatCard";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

const statusVariant: Record<string, "default" | "success" | "warning" | "danger" | "info" | "neutral"> = {
  PENDING: "info",
  COMPLETED: "success",
  FAILED: "danger",
  REFUNDED: "warning",
};

const methodIcon: Record<string, React.ReactNode> = {
  CASH: <Banknote size={14} className="text-ok" />,
  CARD: <CreditCard size={14} className="text-info" />,
  YOCO: <CreditCard size={14} className="text-violet" />,
  OZOW: <CreditCard size={14} className="text-info" />,
  WALLET: <DollarSign size={14} className="text-brand" />,
};

export default async function PaymentsPage() {
  const session = await requireAdmin();

  const payments = await prisma.payment.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { name: true, phone: true } },
      ride: { select: { id: true, pickupAddress: true, dropoffAddress: true } },
      order: { select: { id: true, store: { select: { name: true } } } },
    },
  });
  // Customers' names, phones and trip addresses beside money: audited like the people pages.
  await auditAdminRead(session, "Payment", payments.length);

  const totalRevenue = payments
    .filter((p) => p.status === "COMPLETED")
    .reduce((sum, p) => sum + Number(p.amount), 0);

  const pending = payments.filter((p) => p.status === "PENDING").reduce((s, p) => s + Number(p.amount), 0);
  const failed = payments.filter((p) => p.status === "FAILED").reduce((s, p) => s + Number(p.amount), 0);

  const columns = [
    {
      key: "customer",
      header: "Customer",
      cell: (payment: typeof payments[number]) => (
        <div>
          <p className="text-ink font-semibold">{payment.user.name}</p>
          <p className="text-muted text-xs">{payment.user.phone}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      cell: (payment: typeof payments[number]) =>
        payment.ride ? (
          <Badge variant="info">Ride</Badge>
        ) : payment.order ? (
          <Badge variant="neutral">Order · {payment.order.store.name}</Badge>
        ) : (
          <span className="text-muted text-sm">—</span>
        ),
    },
    {
      key: "reference",
      header: "Reference",
      cell: (payment: typeof payments[number]) => (
        <span className="text-muted text-xs font-mono">
          {payment.reference ? payment.reference.slice(0, 12) + "…" : "—"}
        </span>
      ),
    },
    {
      key: "method",
      header: "Method",
      align: "center" as const,
      cell: (payment: typeof payments[number]) => (
        <div className="flex items-center justify-center gap-1.5">
          {methodIcon[payment.method] ?? <CreditCard size={14} className="text-muted" />}
          <span className="text-ink-2 text-xs">{payment.method}</span>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right" as const,
      cell: (payment: typeof payments[number]) => (
        <span className="text-ink font-medium">R {Number(payment.amount).toFixed(2)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center" as const,
      cell: (payment: typeof payments[number]) => (
        <Badge variant={statusVariant[payment.status] ?? "neutral"}>{payment.status}</Badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      align: "right" as const,
      cell: (payment: typeof payments[number]) => (
        <span className="text-muted text-xs">
          {new Date(payment.createdAt).toLocaleDateString("en-ZA", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      ),
    },
  ];

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Payments" subtitle={`${payments.length} transactions`} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <StatCard label="Total Revenue" value={`R ${totalRevenue.toFixed(2)}`} icon={DollarSign} color="emerald" />
        <StatCard label="Pending" value={`R ${pending.toFixed(2)}`} icon={CreditCard} color="blue" />
        <StatCard label="Failed" value={`R ${failed.toFixed(2)}`} icon={CreditCard} color="red" />
      </div>

      <Card padding="none">
        <DataTable
          columns={columns}
          rows={payments}
          keyExtractor={(payment) => payment.id}
          empty={<EmptyState icon={<DollarSign size={40} className="text-subtle" />} title="No payments yet" description="Transactions will appear here once customers pay." />}
        />
      </Card>
    </div>
  );
}
