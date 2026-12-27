import { ChevronDown } from "lucide-react";
import { ActionForm, type FieldSpec } from "@/components/ActionForm";
import { PhotoButton } from "@/components/PhotoButton";
import { addProductAction, editProductAction, setProductOnSaleAction } from "@/lib/product-actions";

/** A product as the forms need it; the price is a string, so no decimal crosses to the browser. */
export interface EditableProduct {
  id: string;
  name: string;
  description: string | null;
  price: string;
  stock: number | null;
  isAvailable: boolean;
}

function productFields(product?: EditableProduct): FieldSpec[] {
  return [
    { name: "name", label: "Name", required: true, placeholder: "e.g. Kota with chips", defaultValue: product?.name },
    { name: "price", label: "Price (R)", required: true, placeholder: "e.g. 35", defaultValue: product?.price },
    { name: "description", label: "What is in it", placeholder: "One short line for customers", defaultValue: product?.description ?? undefined },
    {
      name: "stock",
      label: "How many you have",
      type: "number",
      defaultValue: product?.stock?.toString(),
      hint: "Leave empty if you make it to order. If you count, it leaves the menu at 0.",
    },
  ];
}

export function AddProductForm({ storeId }: { storeId: string }) {
  return (
    <ActionForm
      action={addProductAction}
      hidden={{ storeId }}
      fields={productFields()}
      submitLabel="Add product"
      successMessage="Added, and on sale. Add the next one."
    />
  );
}

export function EditProductForm({ product }: { product: EditableProduct }) {
  return (
    <ActionForm
      action={editProductAction}
      hidden={{ productId: product.id, stockSeen: product.stock?.toString() ?? "" }}
      fields={productFields(product).map((f) => ({ ...f, wide: true }))}
      submitLabel="Save changes"
      submitVariant="quiet"
    />
  );
}

/** What a customer finds today: on sale, sold out or not on sale. */
export function saleState(product: Pick<EditableProduct, "isAvailable" | "stock">): string {
  if (!product.isAvailable) return "Not on sale";
  if (product.stock === null) return "On sale";
  return product.stock > 0 ? `On sale, ${product.stock} left` : "Sold out";
}

export function SaleState({ product }: { product: EditableProduct }) {
  const selling = product.isAvailable && product.stock !== 0;
  return (
    <span className="flex items-center gap-1.5 text-[13px] text-muted">
      <span className={`w-2 h-2 rounded-full ${selling ? "bg-ok" : "bg-line-strong"}`} aria-hidden />
      {saleState(product)}
    </span>
  );
}

export function SaleButton({ product }: { product: EditableProduct }) {
  return (
    <PhotoButton
      action={setProductOnSaleAction}
      hidden={{ productId: product.id, to: product.isAvailable ? "off" : "on" }}
      label={product.isAvailable ? "Take off sale" : "Put on sale"}
      pendingLabel="Saving…"
    />
  );
}

/** A row on a product's card that opens its form. */
export function CardDetails({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group border-t border-line -mx-4 px-4">
      <summary className="flex items-center justify-between h-12 cursor-pointer list-none text-sm font-semibold text-brand hover:text-brand-strong [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-4 space-y-4">{children}</div>
    </details>
  );
}
