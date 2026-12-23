import Image from "next/image";
import type { BusinessKind } from "@/lib/business-kind";
import basket from "@/images/basket.png";
import fashion from "@/images/fashion.png";
import hardware from "@/images/hardware.png";
import kota from "@/images/kota.png";
import parcel from "@/images/parcel.png";
import pharmacyBag from "@/images/pharmacy-bag.png";

const PICTURE = { pharmacy: pharmacyBag, food: kota, grocery: basket, fashion, hardware, mixed: parcel } satisfies Record<BusinessKind, unknown>;

/**
 * What this business sells, as one of our own 3D renders: decoration on the green top, never shown
 * as a product (those are the store's own approved photos). A parcel stands for several kinds.
 */
export function BusinessPicture({ kind, className }: { kind: BusinessKind; className: string }) {
  return <Image src={PICTURE[kind]} alt="" unoptimized loading="eager" className={className} />;
}
