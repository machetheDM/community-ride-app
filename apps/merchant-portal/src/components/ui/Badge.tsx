interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "danger" | "info" | "neutral";
  dot?: boolean;
  className?: string;
}

const variantMap = {
  default: "bg-sunken text-ink-2",
  success: "bg-ok-soft text-ok",
  warning: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  neutral: "bg-sunken text-muted",
};

export function Badge({ children, variant = "default", dot = false, className = "" }: BadgeProps) {
  const colorMap: Record<string, string> = {
    default: "bg-ink-2",
    success: "bg-ok",
    warning: "bg-warn",
    danger: "bg-danger",
    info: "bg-info",
    neutral: "bg-subtle",
  };

  return (
    <span
      className={`
        inline-flex items-center gap-1.5 text-xs font-medium
        px-2.5 py-0.5 rounded-pill
        ${variantMap[variant]}
        ${className}
      `}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${colorMap[variant]}`} />}
      {children}
    </span>
  );
}
