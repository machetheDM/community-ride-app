import { ActionForm } from "@/components/ActionForm";
import { editStoreAction } from "@/lib/store-actions";
import type { Prisma } from "@ride/db";

export const storeDetailSelect = {
  description: true,
  address: true,
  lat: true,
  lng: true,
  minimumOrder: true,
  openTime: true,
  closeTime: true,
  deliveryFee: true,
} satisfies Prisma.StoreSelect;

type Details = Prisma.StoreGetPayload<{ select: typeof storeDetailSelect }> & { id: string };

/** Where a rider is sent, on a map the shop can check. A link: the portal loads no map of its own. */
export function mapLink(store: Pick<Details, "lat" | "lng">): string {
  return `https://www.google.com/maps/search/?api=1&query=${store.lat}%2C${store.lng}`;
}

/** Corrects a store's details. `fee` is for an admin and a shop on its own; `editStore` checks both again. */
export function StoreDetailsForm({ store, fee }: { store: Details; fee: boolean }) {
  return (
    <ActionForm
      action={editStoreAction}
      hidden={{ storeId: store.id }}
      submitLabel="Save details"
      submitVariant="quiet"
      successMessage="Saved. Customers see it now."
      fields={[
        { name: "address", label: "Address", required: true, defaultValue: store.address, wide: true },
        {
          name: "position",
          label: "Where it is on the map",
          required: true,
          defaultValue: `${store.lat}, ${store.lng}`,
          hint: "Riders are sent here. In Google Maps on a phone, press and hold on the shop, then copy the two numbers.",
          wide: true,
        },
        { name: "openTime", label: "Opens", placeholder: "e.g. 08:00", defaultValue: store.openTime ?? undefined },
        { name: "closeTime", label: "Closes", placeholder: "e.g. 18:00", defaultValue: store.closeTime ?? undefined },
        { name: "minimumOrder", label: "Smallest order (R)", type: "number", defaultValue: store.minimumOrder.toString() },
        ...(fee ? [{ name: "deliveryFee", label: "Delivery fee (R)", type: "number" as const, required: true, defaultValue: store.deliveryFee.toString(), hint: "The rider is paid from it." }] : []),
        { name: "description", label: "What it sells", placeholder: "One short line for customers", defaultValue: store.description ?? undefined, wide: true },
      ]}
    />
  );
}
