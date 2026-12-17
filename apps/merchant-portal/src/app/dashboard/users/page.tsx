import { Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Users" };
export const dynamic = "force-dynamic";

/** Roles read as words, not colours: red said "error" to an admin reading "ADMIN". */
const roleLabel: Record<string, string> = {
  CUSTOMER: "Customer",
  DRIVER: "Driver",
  RIDER: "Rider",
  MERCHANT: "Merchant",
  ADMIN: "Admin",
};

const ROLE_ORDER = ["CUSTOMER", "DRIVER", "RIDER", "MERCHANT", "ADMIN"];

export default async function UsersPage() {
  // Every user's phone number: ADMIN only, and the view is recorded.
  const session = await requireAdmin();

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      isVerified: true,
      isActive: true,
      _count: { select: { rides: true, orders: true } },
    },
  });
  await auditAdminRead(session, "User", users.length);

  const roleCounts = users.reduce(
    (acc, u) => {
      acc[u.role] = (acc[u.role] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const columns = [
    {
      key: "user",
      header: "User",
      cell: (user: typeof users[number]) => (
        <div className="flex items-center gap-3">
          <Avatar name={user.name} size="md" />
          <div>
            <p className="text-ink font-semibold">{user.name}</p>
            {user.email && <p className="text-muted text-xs">{user.email}</p>}
          </div>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      cell: (user: typeof users[number]) => (
        <span className="text-ink-2 text-xs font-mono">{user.phone}</span>
      ),
    },
    {
      key: "role",
      header: "Role",
      align: "center" as const,
      cell: (user: typeof users[number]) => <Badge variant="default">{roleLabel[user.role] ?? user.role}</Badge>,
    },
    {
      key: "verified",
      header: "Verified",
      align: "center" as const,
      cell: (user: typeof users[number]) => (
        <Badge variant={user.isVerified ? "success" : "neutral"}>
          {user.isVerified ? "Verified" : "Pending"}
        </Badge>
      ),
    },
    {
      key: "active",
      header: "Active",
      align: "center" as const,
      cell: (user: typeof users[number]) => (
        <Badge variant={user.isActive ? "success" : "danger"} dot>
          {user.isActive ? "Active" : "Suspended"}
        </Badge>
      ),
    },
    {
      key: "rides",
      header: "Rides",
      align: "center" as const,
      cell: (user: typeof users[number]) => (
        <span className="text-ink font-medium text-sm">{user._count.rides}</span>
      ),
    },
    {
      key: "orders",
      header: "Orders",
      align: "center" as const,
      cell: (user: typeof users[number]) => (
        <span className="text-ink font-medium text-sm">{user._count.orders}</span>
      ),
    },
  ];

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Users" subtitle={`${users.length} users registered`} />

      {/* One strip of counts instead of seven cards. The wallet total and column are gone:
          there is no wallet (cash only, AGENTS.md non-negotiable 2), so a balance is not a
          feature to show. */}
      <dl className="flex flex-wrap gap-x-8 gap-y-3 mb-6 rounded-xl border border-line bg-canvas px-5 py-4">
        {ROLE_ORDER.filter((r) => roleCounts[r]).map((role) => (
          <div key={role}>
            <dt className="text-xs text-muted">{roleLabel[role]}s</dt>
            <dd className="text-xl font-semibold text-ink tabular-nums">{roleCounts[role]}</dd>
          </div>
        ))}
      </dl>

      <Card padding="none">
        <DataTable
          columns={columns}
          rows={users}
          keyExtractor={(user) => user.id}
          empty={<EmptyState icon={<Users size={40} className="text-subtle" />} title="No users yet" description="Users will appear once they sign up." />}
        />
      </Card>
    </div>
  );
}
