import { Bike, Star } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Riders" };
export const dynamic = "force-dynamic";

export default async function RidersPage() {
  const session = await requireAdmin();

  // An explicit select: `include` read every column, the encrypted ID number and
  // its hash among them, even though only the last four were shown.
  const riders = await prisma.rider.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      idNumberLast4: true,
      isOnline: true,
      isApproved: true,
      rating: true,
      user: { select: { name: true, phone: true } },
      vehicle: { select: { color: true, make: true, model: true, licensePlate: true, year: true } },
      _count: { select: { deliveries: true } },
    },
  });
  await auditAdminRead(session, "Rider", riders.length);

  const columns = [
    {
      key: "rider",
      header: "Rider",
      cell: (rider: typeof riders[number]) => (
        <div className="flex items-center gap-3">
          <Avatar name={rider.user.name} size="md" />
          <div>
            <p className="text-ink font-semibold">{rider.user.name}</p>
            <p className="text-muted text-xs">{rider.user.phone}</p>
          </div>
        </div>
      ),
    },
    {
      key: "vehicle",
      header: "Vehicle",
      cell: (rider: typeof riders[number]) =>
        rider.vehicle ? (
          <div>
            <p className="text-ink text-sm font-medium">
              {rider.vehicle.color} {rider.vehicle.make} {rider.vehicle.model}
            </p>
            <p className="text-muted text-xs">{rider.vehicle.licensePlate} · {rider.vehicle.year}</p>
          </div>
        ) : (
          <span className="text-muted text-sm">No vehicle</span>
        ),
    },
    {
      key: "idNumberLast4",
      header: "ID Number",
      cell: (rider: typeof riders[number]) => (
        <span className="text-ink-2 text-xs font-mono">{rider.idNumberLast4 ? `••• ${rider.idNumberLast4}` : "—"}</span>
      ),
    },
    {
      key: "deliveries",
      header: "Deliveries",
      align: "center" as const,
      cell: (rider: typeof riders[number]) => (
        <span className="text-ink font-medium text-sm">{rider._count.deliveries}</span>
      ),
    },
    {
      key: "rating",
      header: "Rating",
      align: "center" as const,
      cell: (rider: typeof riders[number]) => (
        <div className="flex items-center justify-center gap-1">
          <Star size={13} className="text-ink fill-ink" />
          <span className="text-ink font-medium">{rider.rating.toFixed(1)}</span>
        </div>
      ),
    },
    {
      key: "online",
      header: "Online",
      align: "center" as const,
      cell: (rider: typeof riders[number]) => (
        <Badge variant={rider.isOnline ? "success" : "neutral"} dot={rider.isOnline}>
          {rider.isOnline ? "Online" : "Offline"}
        </Badge>
      ),
    },
    {
      key: "approved",
      header: "Approved",
      align: "center" as const,
      cell: (rider: typeof riders[number]) => (
        <Badge variant={rider.isApproved ? "success" : "warning"} dot={!rider.isApproved}>
          {rider.isApproved ? "Approved" : "Pending"}
        </Badge>
      ),
    },
  ];

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Riders" subtitle={`${riders.length} riders registered`} />

      <Card padding="none">
        <DataTable
          columns={columns}
          rows={riders}
          keyExtractor={(rider) => rider.id}
          empty={<EmptyState icon={<Bike size={40} className="text-subtle" />} title="No riders yet" description="Riders will appear here once they register." />}
        />
      </Card>
    </div>
  );
}
