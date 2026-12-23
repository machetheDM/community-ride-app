interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: "none" | "sm" | "md" | "lg";
  noBackground?: boolean;
  /** Which blend it wears (globals.css): one or two lead a page, the rest are plain. */
  surface?: "plain" | "lead" | "mint" | "teal" | "sand" | "warm";
}

const blend = { plain: "s-plain", lead: "s-lead", mint: "s-mint", teal: "s-teal", sand: "s-sand", warm: "s-warm" };

const paddingMap = {
  none: "",
  sm: "p-4",
  md: "p-5 md:p-6",
  lg: "p-6 md:p-8",
};

/** A panel on the light sheet: soft corners, one of the approved blends and a soft shadow (round 5). */
export function Card({ children, className = "", padding = "md", noBackground = false, surface = "plain" }: CardProps) {
  return (
    <div
      className={`
        rounded-panel
        ${noBackground ? "border border-line" : `surface ${blend[surface]}`}
        ${paddingMap[padding]}
        ${className}
      `}
    >
      {children}
    </div>
  );
}
