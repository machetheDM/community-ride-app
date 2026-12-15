/**
 * The look of the app in one place: colour, type and spacing.
 *
 * Light, high-contrast and plain, the way established ride and delivery apps work: black
 * for the one action that matters on a screen, one brand green for state and links, warm
 * greys for surfaces. No gradients. Both apps keep an identical copy of this file
 * (apps/customer-app/constants/theme.ts and apps/driver-app/constants/theme.ts); change them together.
 */
export const color = {
  canvas: "#FFFFFF",
  surface: "#F4F4F1",
  sunken: "#ECEBE6",
  line: "#E4E3DE",
  ink: "#141414",
  ink2: "#3A3B3C",
  muted: "#6E6F6C",
  subtle: "#8A8B87",
  brand: "#0B6B4B",
  brandSoft: "#E4F1EA",
  onInk: "#FFFFFF",
  danger: "#B42318",
  dangerSoft: "#FDECEA",
  warn: "#B54708",
  warnSoft: "#FEF3E2",
  info: "#1F5FBF",
  infoSoft: "#E8F0FC",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Sizes on a 4-point grid; headings are heavier and slightly tighter than body text. */
export const type = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -0.6, color: color.ink },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.3, color: color.ink },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: "700", color: color.ink },
  body: { fontSize: 15, lineHeight: 21, color: color.ink2 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: color.muted },
  caption: { fontSize: 12, lineHeight: 16, color: color.muted },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", color: color.muted },
} as const;
