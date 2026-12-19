interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

/**
 * The page's name in a floating capsule (round 3, the dashboard reference): very large, light
 * type on frosted white over the sheet, with the page's one action on the right. Large enough
 * to read across a counter from a tablet.
 */
export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <div className="mb-6 md:mb-8 rounded-[28px] bg-canvas/85 backdrop-blur border border-canvas shadow-[0_10px_30px_rgba(20,20,20,0.07)] px-6 py-5 md:px-8 md:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[36px] md:text-[48px] xl:text-[60px] leading-[1.02] font-light text-ink tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="text-muted text-sm mt-2">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
