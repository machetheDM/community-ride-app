interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: "none" | "sm" | "md" | "lg";
  noBackground?: boolean;
}

const paddingMap = {
  none: "",
  sm: "p-4",
  md: "p-5 md:p-6",
  lg: "p-6 md:p-8",
};

/** A white panel on the grey canvas: soft corners, a hairline edge, almost no shadow. */
export function Card({ children, className = "", padding = "md", noBackground = false }: CardProps) {
  return (
    <div
      className={`
        rounded-panel border border-line
        ${noBackground ? "" : "bg-canvas shadow-[0_1px_2px_rgba(20,20,20,0.04)]"}
        ${paddingMap[padding]}
        ${className}
      `}
    >
      {children}
    </div>
  );
}
