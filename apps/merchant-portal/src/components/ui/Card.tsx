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

/** A white panel on the light sheet: soft corners and a soft shadow, no edge line (round 5). */
export function Card({ children, className = "", padding = "md", noBackground = false }: CardProps) {
  return (
    <div
      className={`
        rounded-panel
        ${noBackground ? "border border-line" : "bg-canvas shadow-card"}
        ${paddingMap[padding]}
        ${className}
      `}
    >
      {children}
    </div>
  );
}
