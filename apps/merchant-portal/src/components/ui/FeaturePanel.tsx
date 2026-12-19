import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface FeaturePanelProps {
  /** A word or two over the title: "Now", "Waiting on you". */
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  action?: { href: string; label: string };
}

/**
 * The page's one dark panel: what is happening now (docs/ui/round-2-direction.md, P1, approved
 * by the owner on 19 December 2026). Plain `ink`, no gradient; text is `on-ink` (18.4:1) or
 * `on-ink-muted` (11.0:1). At most one per page: `scripts/check-app-look.mjs` fails a page that
 * renders two. Its button is the page's main action, so the panel's own button is white.
 */
export function FeaturePanel({ eyebrow, title, children, action }: FeaturePanelProps) {
  return (
    <section className="rounded-panel bg-ink text-on-ink p-6 md:p-7 shadow-[0_8px_24px_rgba(20,20,20,0.12)]">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-on-ink-muted">
        <span className="relative flex w-2 h-2" aria-hidden>
          <span className="absolute inline-flex h-full w-full rounded-full bg-live opacity-60 animate-ping" />
          <span className="relative inline-flex w-2 h-2 rounded-full bg-live" />
        </span>
        {eyebrow}
      </p>
      <h2 className="mt-2 text-[22px] md:text-2xl font-semibold tracking-tight">{title}</h2>
      {children ? <div className="mt-2 text-sm text-on-ink-muted space-y-1">{children}</div> : null}
      {action ? (
        <Link
          href={action.href}
          className="press mt-5 inline-flex items-center gap-2 h-11 px-5 rounded-pill bg-canvas text-ink text-sm font-semibold hover:bg-surface"
        >
          {action.label}
          <ArrowRight size={16} aria-hidden />
        </Link>
      ) : null}
    </section>
  );
}
