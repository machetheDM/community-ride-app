import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { rand } from "@/lib/store-figures";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { StoreDetailsForm, storeDetailSelect } from "@/components/StoreDetailsForm";
import { AddProduct } from "@/components/AddProduct";
import { AddProductForm, CardDetails, EditProductForm, SaleButton, SaleState } from "@/components/ProductForms";

export const metadata = { title: "A store's products" };
export const dynamic = "force-dynamic";

/**
 * One store's products, for an admin setting it up or helping its owner (threat model OC-10).
 * Photos stay with the store: nobody approves a photo they uploaded (UP-5).
 */
export default async function StoreProductsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("stores.products");
  const { id } = await params;
  const store = await prisma.store.findFirst({
    where: { id, isPharmacy: false },
    select: {
      id: true,
      name: true,
      isApproved: true,
      complexId: true,
      ...storeDetailSelect,
      products: {
        orderBy: { name: "asc" },
        select: { id: true, name: true, description: true, price: true, stock: true, isAvailable: true },
      },
    },
  });
  if (!store) notFound();

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader
        title={store.name}
        subtitle={
          store.isApproved
            ? "What this store sells. A change is on the menu at once."
            : store.products.length > 0
              ? "Ready when you are: go back to Stores and press Show."
              : "Add at least one product, then go back to Stores and press Show."
        }
        back={{ href: "/dashboard/stores", label: "All stores" }}
      />

      <Card padding="none" className="mb-6 px-4 [&>details]:border-t-0">
        <CardDetails label="Change where it is, its hours or delivery fee">
          <StoreDetailsForm store={store} fee={!store.complexId} />
        </CardDetails>
      </Card>

      <AddProduct first={store.products.length === 0}>
        <AddProductForm storeId={store.id} />
      </AddProduct>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 items-start">
        {store.products.map((row) => {
          const product = { ...row, price: row.price.toFixed(2) };
          return (
            <Card key={product.id} padding="none" className="p-4 pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ink min-w-0">{product.name}</h3>
                <span className="font-display font-extrabold text-[17px] tracking-[-0.03em] text-ink tabular-nums whitespace-nowrap">{rand(Number(product.price), true)}</span>
              </div>
              {product.description ? <p className="mt-1 text-[13px] text-ink-2">{product.description}</p> : null}
              <div className="mt-2 mb-4 flex flex-wrap items-center justify-between gap-2">
                <SaleState product={product} />
                <SaleButton product={product} />
              </div>
              <CardDetails label="Change name, price or stock">
                <EditProductForm product={product} />
              </CardDetails>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
