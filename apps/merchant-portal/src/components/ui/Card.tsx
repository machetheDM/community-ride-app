interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: "none" | "sm" | "md" | "lg";
  noBackground?: boolean;
}

const paddingMap = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

export function Card({ children, className = "", padding = "md", noBackground = false }: CardProps) {
  return (
    <div
      className={`
        rounded-xl border border-line
        ${noBackground ? "" : "bg-canvas shadow-[0_1px_2px_rgba(20,20,20,0.04)]"}
        ${paddingMap[padding]}
        ${className}
      `}
    >
      {children}
    </div>
  );
}
