import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface FeaturePanelProps {
  /** A word or two over the title: "Now", "Waiting on you". */
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  action?: { href: string; label: string };
  /** One picture (round 3): an approved product photo, served by /product-photo/[id] to this merchant only. */
  image?: { src: string; alt: string };
  /** `column` (round 4): from `xl` the panel is a tall column beside the work, picture above. */
  layout?: "wide" | "column";
}

/**
 * The page's one dark panel: what is happening now (docs/ui/round-2-direction.md, P1, approved
 * by the owner on 19 December 2026). Plain `ink`, no gradient; text is `on-ink` (18.4:1) or
 * `on-ink-muted` (11.0:1). At most one per page: `scripts/check-app-look.mjs` fails a page that
 * renders two. Its button is the page's main action, so the panel's own button is white.
 */
export function FeaturePanel({ eyebrow, title, children, action, image, layout = "wide" }: FeaturePanelProps) {
  const column = layout === "column";
  return (
    <section
      className={`rounded-[28px] bg-ink text-on-ink p-6 md:p-8 shadow-[0_18px_40px_rgba(20,20,20,0.18)] grid gap-6 md:grid-cols-[1fr_minmax(0,240px)] items-center ${
        column ? "xl:rounded-panel xl:p-6 xl:flex xl:flex-col-reverse xl:items-stretch xl:justify-end xl:gap-5" : ""
      }`}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-on-ink-muted">
          <span className="relative flex w-2 h-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full rounded-full bg-live opacity-60 animate-ping" />
            <span className="relative inline-flex w-2 h-2 rounded-full bg-live" />
          </span>
          {eyebrow}
        </p>
        <h2 className="mt-3 text-[32px] md:text-[40px] xl:text-[34px] leading-[1.05] font-light tracking-[-0.02em]">{title}</h2>
        {children ? <div className="mt-3 text-sm text-on-ink-muted space-y-1">{children}</div> : null}
        {action ? (
          <Link
            href={action.href}
            className="press mt-6 inline-flex items-center gap-2 h-12 px-6 rounded-pill bg-canvas text-ink text-sm font-semibold hover:bg-surface"
          >
            {action.label}
            <ArrowRight size={16} aria-hidden />
          </Link>
        ) : null}
      </div>
      {image ? (
        <div
          className={`relative aspect-square w-full max-w-[240px] justify-self-center md:justify-self-end rounded-[22px] overflow-hidden ring-1 ring-on-ink/10 ${
            column ? "xl:max-w-none xl:aspect-auto xl:flex-1 xl:min-h-36 xl:rounded-2xl" : ""
          }`}
        >
          <Image src={image.src} alt={image.alt} fill sizes={column ? "(min-width: 1280px) 480px, 240px" : "240px"} unoptimized loading="eager" className="object-cover" />
        </div>
      ) : null}
    </section>
  );
}
