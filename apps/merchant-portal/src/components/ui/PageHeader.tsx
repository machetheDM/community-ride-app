interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

/**
 * The page's name. On a phone and a tablet it is the floating capsule of round 3: very large,
 * light type on frosted white, readable across a counter. From `xl` (a desktop, read from
 * arm's length) it is one plain line, so the work starts at the top of the screen
 * (docs/ui/round-2-direction.md, "Round 4").
 */
export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <div className="mb-6 md:mb-8 xl:mb-6 rounded-[28px] bg-canvas/85 backdrop-blur border border-canvas shadow-[0_10px_30px_rgba(20,20,20,0.07)] px-6 py-5 md:px-8 md:py-6 xl:rounded-none xl:border-0 xl:bg-transparent xl:shadow-none xl:backdrop-blur-none xl:p-0 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-4">
      <div className="min-w-0 sm:flex-1 sm:basis-80">
        <h1 className="text-[36px] md:text-[48px] xl:text-[34px] leading-[1.02] xl:leading-tight font-light text-ink tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="text-muted text-sm mt-2 xl:mt-1">{subtitle}</p>}
      </div>
      {action && <div className="max-w-full">{action}</div>}
    </div>
  );
}
