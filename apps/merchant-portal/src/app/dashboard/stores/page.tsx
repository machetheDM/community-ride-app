import Link from "next/link";
import { MapPin, Phone, Store, Star } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm, type FieldSpec } from "@/components/ActionForm";
import { PhotoButton } from "@/components/PhotoButton";
import { SEEN_BY_CUSTOMERS, STORE_KINDS, storeKinds } from "@ride/db/stores";
import { registerStoreAction, setStoreApprovalAction, setStoreKindAction } from "@/lib/store-actions";
import { OTHER_KIND, STAND_ALONE } from "@/lib/store-form";

export const metadata = { title: "Stores" };
export const dynamic = "force-dynamic";

const KIND_OPTIONS = STORE_KINDS.map((k) => ({ value: k, label: k }));

function storeFields(complexes: { id: string; name: string }[]): FieldSpec[] {
  return [
    { name: "ownerName", label: "Owner's name", required: true, placeholder: "Name and surname" },
    { name: "ownerPhone", label: "Owner's mobile number", type: "tel", required: true, placeholder: "e.g. 082 123 4567", hint: "They sign in to this portal with it. Each business has its own login." },
    { name: "sameOwner", label: "Second shop", type: "checkbox", placeholder: "This owner already has a store with us", wide: true },
    { name: "name", label: "Store name", required: true, placeholder: "As customers will see it" },
    { name: "phone", label: "Store phone", type: "tel", hint: "Leave empty to use the owner's number." },
    {
      name: "kind",
      label: "What kind of store is this?",
      type: "select",
      required: true,
      options: [...KIND_OPTIONS, { value: OTHER_KIND, label: "Other (no tile in the app)" }],
      hint: "Customers find it under this tile. A store marked Other shows only under All and in search. Medicines are ordered through the partner pharmacy, never from a store's shelf.",
      wide: true,
    },
    { name: "description", label: "What it sells", placeholder: "One short line for customers", wide: true },
    {
      name: "complexId",
      label: "Where it is",
      type: "select",
      required: true,
      options: [...complexes.map((c) => ({ value: c.id, label: c.name })), { value: STAND_ALONE, label: "A shop on its own" }],
      hint: "A complex sets the delivery fee and area for its stores.",
    },
    { name: "address", label: "Address", required: true, placeholder: "e.g. Shop 4, 1 Main Road, Town" },
    { name: "lat", label: "Latitude", placeholder: "e.g. -24.6", hint: "Needed for a shop on its own. In a complex, leave empty to use the complex's." },
    { name: "lng", label: "Longitude", placeholder: "e.g. 29.9" },
    { name: "deliveryFee", label: "Delivery fee (R)", type: "number", placeholder: "e.g. 20", hint: "Only for a shop on its own." },
    { name: "minimumOrder", label: "Smallest order (R)", type: "number", placeholder: "e.g. 0" },
    { name: "openTime", label: "Opens", placeholder: "e.g. 08:00" },
    { name: "closeTime", label: "Closes", placeholder: "e.g. 18:00" },
  ];
}

/**
 * Every store, adding one with its owner's sign-in, and showing it to customers
 * or hiding it. A new store starts closed and hidden (threat model OC-7).
 */
export default async function StoresPage() {
  // Every store and its merchant's phone: ADMIN only, and the view is recorded.
  const session = await requireAdmin();

  const complexes = await prisma.complex.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const stores = await prisma.store.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      merchant: { include: { user: { select: { name: true, phone: true } } } },
      categories: { select: { name: true } },
      // A store's own sales: an errand only collects there (ADR 0017).
      _count: { select: { products: { where: SEEN_BY_CUSTOMERS }, orders: { where: { errandId: null } } } },
    },
  });
  await auditAdminRead(session, "Store", stores.length);
  const listed = stores.filter((s) => !s.isPharmacy);

  const columns = [
    {
      key: "store",
      header: "Store",
      cell: (store: typeof stores[number]) => (
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
            <Store size={18} className="text-brand" />
          </div>
          <div>
            <p className="text-ink font-semibold">{store.name}</p>
            <p className="text-muted text-xs flex items-center gap-1 mt-0.5">
              <Phone size={11} /> {store.phone}
            </p>
            <p className="text-muted text-xs mt-0.5">
              {store.isPharmacy ? "Partner pharmacy" : storeKinds(store.categories).join(", ") || "Under no tile"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "merchant",
      header: "Merchant",
      cell: (store: typeof stores[number]) => (
        <div>
          <p className="text-ink text-sm font-medium">{store.merchant.user.name}</p>
          <p className="text-muted text-xs">{store.merchant.user.phone}</p>
        </div>
      ),
    },
    {
      key: "address",
      header: "Address",
      cell: (store: typeof stores[number]) => (
        <div className="flex items-center gap-1.5 text-muted text-xs max-w-[200px]">
          <MapPin size={12} className="shrink-0" />
          <span className="truncate">{store.address}</span>
        </div>
      ),
    },
    {
      key: "products",
      header: "On sale",
      align: "center" as const,
      cell: (store: typeof stores[number]) => (
        <div className="flex flex-col items-center">
          <span className="text-ink font-medium text-sm">{store._count.products}</span>
          {store.isPharmacy ? null : (
            <Link href={`/dashboard/stores/${store.id}`} className="inline-flex items-center min-h-11 px-2 text-sm font-semibold text-brand hover:text-brand-strong" aria-label={`Products of ${store.name}`}>
              Products
            </Link>
          )}
        </div>
      ),
    },
    {
      key: "orders",
      header: "Orders",
      align: "center" as const,
      cell: (store: typeof stores[number]) => (
        <span className="text-ink font-medium text-sm">{store._count.orders}</span>
      ),
    },
    {
      key: "rating",
      header: "Rating",
      align: "center" as const,
      cell: (store: typeof stores[number]) => (
        <div className="flex items-center justify-center gap-1">
          <Star size={13} className="text-ink fill-ink" />
          <span className="text-ink font-medium">{store.rating.toFixed(1)}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center" as const,
      cell: (store: typeof stores[number]) => (
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-2">
            <Badge variant={store.isApproved ? "success" : "warning"} dot={!store.isApproved}>
              {store.isApproved ? "Shown" : "Hidden"}
            </Badge>
            <Badge variant={store.isOpen ? "success" : "neutral"}>
              {store.isOpen ? "Open" : "Closed"}
            </Badge>
          </div>
          {store.isApproved ? (
            <PhotoButton action={setStoreApprovalAction} hidden={{ storeId: store.id, to: "hide" }} label="Hide" pendingLabel="Hiding…" />
          ) : store._count.products > 0 || store.isPharmacy ? (
            <PhotoButton action={setStoreApprovalAction} hidden={{ storeId: store.id, to: "show" }} label="Show" pendingLabel="Saving…" />
          ) : (
            <span className="text-muted text-xs">Nothing on sale yet</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="All Stores" subtitle={`${stores.length} ${stores.length === 1 ? "store" : "stores"} registered. Customers see the ones marked Shown.`} />

      <Card padding="none">
        <DataTable
          columns={columns}
          rows={stores}
          keyExtractor={(store) => store.id}
          empty={<EmptyState icon={<Store size={40} className="text-subtle" />} title="No stores yet" description="Add the first one below." />}
        />
      </Card>

      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-ink">Add a store</h2>
        <p className="text-muted text-sm mt-1 mb-5">It starts closed and hidden. Its owner adds products after signing in, or you do it under Products in the list. Then press Show.</p>
        <ActionForm action={registerStoreAction} fields={storeFields(complexes)} submitLabel="Add store" successMessage="Store added. Its owner can sign in now." />
      </Card>

      {listed.length > 0 && (
        <Card className="mt-6">
          <h2 className="text-lg font-semibold text-ink">Change what kind of store it is</h2>
          <p className="text-muted text-sm mt-1 mb-5">Moves it to another tile in the customer app.</p>
          <ActionForm
            action={setStoreKindAction}
            fields={[
              { name: "storeId", label: "Store", type: "select", required: true, options: listed.map((s) => ({ value: s.id, label: s.name })) },
              { name: "kind", label: "Kind", type: "select", required: true, options: KIND_OPTIONS },
            ]}
            submitLabel="Save kind"
            submitVariant="quiet"
          />
        </Card>
      )}
    </div>
  );
}
