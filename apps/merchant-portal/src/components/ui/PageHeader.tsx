import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DeepGround } from "@/components/brand/DeepGround";

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  /** Beside the name: what this business sells (`BusinessPicture`). */
  picture?: React.ReactNode;
  /** The list this page came from, above its name. */
  back?: { href: string; label: string };
  /** What the page puts on the green under its name: the overview's figures, the board's stages. */
  children?: React.ReactNode;
}

/**
 * The top of every page (round 5, docs/ui/portal-round-5/README.md): the page's name on the green
 * ground, and the rounded edge of the light sheet that holds the rest. It is as wide as the page
 * area (`@container` in dashboard/layout.tsx) whatever padding the page has, and it is the one
 * dark field a page may have (scripts/check-app-look.mjs).
 */
export function PageHeader({ title, subtitle, action, picture, back, children }: PageHeaderProps) {
  return (
    <header className="page-top on-deep relative isolate -mt-6 lg:-mt-8 mb-1 md:mb-0 pt-6 md:pt-8 pb-14 md:pb-16 text-canvas">
      <div className="absolute inset-y-0 left-1/2 w-[100cqw] -translate-x-1/2 -z-10 overflow-hidden" aria-hidden>
        <DeepGround />
        <div className="absolute inset-x-0 bottom-0 h-8 sheet-edge rounded-t-[26px] md:rounded-tr-none md:rounded-tl-[34px]" />
      </div>
      {back ? (
        <Link href={back.href} className="inline-flex items-center gap-1.5 min-h-11 -mt-3 text-sm text-on-deep-muted hover:text-canvas">
          <ArrowLeft size={15} aria-hidden /> {back.label}
        </Link>
      ) : null}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-4">
        <div className="min-w-0 sm:flex-1 sm:basis-80 flex items-center gap-3 md:gap-4">
          {picture}
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-[30px] md:text-[34px] leading-[1.05] tracking-[-0.035em] break-words">{title}</h1>
            {subtitle && <p className="text-on-deep-muted text-sm mt-2 max-w-3xl">{subtitle}</p>}
          </div>
        </div>
        {action && <div className="max-w-full">{action}</div>}
      </div>
      {children}
    </header>
  );
}
