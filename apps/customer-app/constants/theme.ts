/**
 * The look of the app in one place: colour, type, spacing, size, depth and motion.
 *
 * Light, high-contrast and plain, the way established ride and delivery apps work: black
 * for the one action that matters on a screen, one brand green for state and links, warm
 * greys for surfaces. No gradients but one: the soft light on the customer app's deep green
 * ground (the owner's decision, 22 December 2026). Both apps keep an identical copy of this file and of
 * components/ui (apps/customer-app and apps/driver-app); `node scripts/check-app-look.mjs`
 * fails the lint job when they drift.
 *
 * Contrast (WCAG 2.2, measured 17 December 2026): ink, ink2, muted, brand, danger, warn and
 * info are 4.5:1 or more on canvas, surface and sunken, so any of them may carry small text.
 * `subtle` is 4.5:1 on canvas only and 3:1 elsewhere: use it for icons, placeholders and
 * borders that carry meaning, never for body text on a grey surface.
 */
export const color = {
  canvas: "#FFFFFF",
  surface: "#F4F4F1",
  sunken: "#ECEBE6",
  line: "#E4E3DE",
  lineStrong: "#D6D5CF",
  ink: "#141414",
  ink2: "#3A3B3C",
  muted: "#62635F",
  subtle: "#767772",
  brand: "#0B6B4B",
  brandStrong: "#08573D",
  brandSoft: "#E4F1EA",
  onInk: "#FFFFFF",
  /** Secondary text on an ink surface (11:1). */
  onInkMuted: "#C9C8C2",
  /**
   * Live green marks three things: the route, the tab you are on and where you are (the owner's
   * decision, 22 December 2026). An icon on it is ink (9.41:1). On `deep` it is 8.07:1; on white
   * it is under 2:1, so it is never text there.
   */
  live: "#3FD18F",
  /**
   * The customer app's ground: launcher icon, splash, welcome, top of home, tab bar and basket
   * bar. White is 15.80:1 on it. `deepLight` is the brightest point of the one soft light on it
   * (components/brand/DeepGround.tsx) and is nothing else; white is 9.17:1 there.
   */
  deep: "#06281D",
  deepLight: "#0F523B",
  /**
   * A small mark: the light in the logo's home and the count of things in the basket, with ink on
   * it (11.21:1). Never a field, a button or a word: check-app-look.mjs lists the files that may.
   */
  spark: "#F5C400",
  danger: "#B42318",
  dangerSoft: "#FDECEA",
  warn: "#B54708",
  warnSoft: "#FEF3E2",
  info: "#1F5FBF",
  infoSoft: "#E8F0FC",
  /** Behind a sheet or dialog. */
  scrim: "rgba(20,20,20,0.45)",
  /**
   * Round 3 (docs/ui/round-2-direction.md, "Layered"): a frosted panel over the map is this
   * translucent white over a blur, with a brighter hairline on top as its bevel. Measured 19
   * December 2026 at the worst case, 88% white over an ink map feature with no blur (#e3e3e3):
   * muted text 4.72:1, ink 14:1. `subtle` is not text on it.
   */
  frost: "rgba(255,255,255,0.88)",
  frostEdge: "rgba(255,255,255,0.95)",
  /**
   * The destination pin and nothing else: one red mark on a grey map, as in the booking reference.
   * The same value as `danger`, named apart so `danger` keeps meaning a problem. Never text.
   */
  pin: "#B42318",
  /** The drawn map's streets and blocks, on `sunken`. Decoration only. */
  street: "#FFFFFF",
  block: "#E2E1DB",
  /**
   * The faded township behind the pages (components/brand/PageGround.tsx; the owner's request, 29
   * December 2026): hills, then buildings and ground, then its route. Decoration that words pass
   * over: ink2, muted, brand and danger are 4.5:1 or more on each, which check-app-look.mjs measures.
   * `warn` is not, so a warning stands on a card.
   */
  traceFar: "#EAF0EA",
  traceNear: "#D9E8DF",
  traceRoute: "#C9EEDB",
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

/**
 * Sizes. Every control a thumb presses is at least `touch` high and wide (WCAG 2.5.8 asks
 * 24, Apple and Google ask 44 and 48); the main action on a screen is `button`.
 */
export const size = { touch: 44, button: 52, buttonSm: 44, field: 52, icon: 20, avatar: 40 } as const;

/** Depth, used sparingly: a sticky bar or a sheet lifts off the page, cards do not. */
export const shadow = {
  raised: {
    shadowColor: color.ink,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -2 },
    elevation: 6,
  },
  card: {
    shadowColor: color.ink,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  /** A card floating over a map (the live trip): enough lift to read against streets. */
  float: {
    shadowColor: color.ink,
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
} as const;

/**
 * Motion (docs/ui/round-2-direction.md). Durations in milliseconds: feedback is fast, content
 * arriving is a little slower, and the blocks of a new step arrive `stagger` apart. One curve
 * for everything (`ease`, fast out, gentle in: Easing.bezier's four numbers) and one spring
 * for things that slide in or give under a finger. Every helper in components/ui/Motion.tsx
 * shows the end state at once when the phone's "reduce motion" setting is on.
 *
 * Three movements may take longer than `slow` (the owner's decision, 22 December 2026): the
 * opening (`splash`, played in full when the app starts since 29 December 2026; a tap hurries it), a
 * card opening into its page (`travel`), and an item flying to the basket (`fly`). The last two
 * never hold up a tap.
 */
export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  stagger: 40,
  splash: 2500,
  travel: 400,
  fly: 480,
  ease: [0.2, 0, 0, 1] as const,
  spring: { damping: 20, stiffness: 240, mass: 1 },
} as const;

/** Figures of one width; a mutable array, because React Native's style type wants one. */
const tabularNums: "tabular-nums"[] = ["tabular-nums"];

/** Sizes on a 4-point grid; headings are heavier and slightly tighter than body text. */
export const type = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: "800", letterSpacing: -0.6, color: color.ink },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.3, color: color.ink },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: "700", color: color.ink },
  body: { fontSize: 15, lineHeight: 21, color: color.ink2 },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: color.ink },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: color.muted },
  caption: { fontSize: 12, lineHeight: 16, color: color.muted },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", color: color.muted },
  /** Money and counts: figures of one width, so a column of amounts lines up. */
  amount: { fontSize: 17, lineHeight: 22, fontWeight: "800", color: color.ink, fontVariant: tabularNums },
  amountLarge: { fontSize: 28, lineHeight: 34, fontWeight: "800", letterSpacing: -0.5, color: color.ink, fontVariant: tabularNums },
  /** The intro's headline: large, uppercase, tight (round 3). */
  hero: { fontSize: 34, lineHeight: 36, fontWeight: "900", letterSpacing: -0.8, textTransform: "uppercase", color: color.ink },
  /** A small uppercase caption under an address: "YOUR LOCATION". */
  caps: { fontSize: 11, lineHeight: 14, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: color.muted },
} as const;

/** Rands as the server sent them, with two decimals: "R45.50". */
export function rands(value: number | string | null | undefined): string {
  const n = Number(value);
  return Number.isFinite(n) ? `R${n.toFixed(2)}` : "—";
}
