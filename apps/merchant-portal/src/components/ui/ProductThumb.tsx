import { ImageOff } from "lucide-react";

/** A product's own approved photo, or a plain "no photo" mark: never a stock picture. */
export function ProductThumb({ photoId, className = "w-12 h-12 rounded-[14px]" }: { photoId?: string; className?: string }) {
  return photoId ? (
    // eslint-disable-next-line @next/next/no-img-element -- served by our own route, to this merchant only
    <img src={`/product-photo/${photoId}`} alt="" className={`object-cover bg-sunken thumb shrink-0 ${className}`} />
  ) : (
    <span className={`thumb s-closed text-muted flex items-center justify-center shrink-0 ${className}`} aria-hidden>
      <ImageOff size={17} />
    </span>
  );
}
