interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

/** A page's name, large enough to read across a counter on a tablet, and its one action. */
export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 md:mb-8">
      <div className="min-w-0">
        <h1 className="text-[26px] md:text-[28px] xl:text-[32px] leading-tight font-semibold text-ink tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted text-[15px] mt-1.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
