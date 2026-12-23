/**
 * How many wait behind a menu link: ink on yellow (11.2:1), and in words for a screen reader. The
 * one place besides the logo where the portal is yellow (the owner's choice A, 23 December 2026).
 */
export function CountBadge({ count, className = "" }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span key={count} className={`count-pop min-w-6 h-6 px-1.5 rounded-pill bg-spark text-ink text-xs leading-6 font-bold text-center tabular-nums ${className}`}>
      {count > 99 ? "99+" : count}
      <span className="sr-only"> waiting for you</span>
    </span>
  );
}
