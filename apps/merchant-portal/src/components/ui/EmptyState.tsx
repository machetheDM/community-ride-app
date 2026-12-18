import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
}

export function EmptyState({
  title = "No data yet",
  description = "There is nothing to display here at the moment.",
  icon = <Inbox size={28} className="text-subtle" />,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-4 w-16 h-16 rounded-full bg-surface flex items-center justify-center">{icon}</div>
      <h3 className="text-ink font-semibold text-base mb-1">{title}</h3>
      <p className="text-muted text-sm max-w-xs">{description}</p>
    </div>
  );
}
