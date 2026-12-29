/**
 * The faded township behind the pages (the owner's request, 29 December 2026: a plain page was
 * "ugly"). Four scenes, drawn as flat outlines on one 400 by 340 field, each as a few long paths
 * so a cheap phone paints it once: `far` hills, `mid` buildings, `near` ground, and the `route`.
 * No place, shop or sign that exists. `PageGround.tsx` draws them.
 */
export type SceneName = "homes" | "shops" | "road" | "gather";
export interface Scene { far: string; mid: string; near: string; route: string; stops: readonly (readonly [number, number])[] }

export const SCENE = { width: 400, height: 340 } as const;

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
/** A hole in the shape around it: the same box, the other way round. */
const hole = (x: number, y: number, w: number, h: number) => `M${x} ${y}v${h}h${w}v${-h}z`;
const disc = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0z`;
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** A four-roomed house: a pitched roof wider than its walls, a door and two windows. */
const house = (x: number, base: number, w: number, h = 34, roof = 20) =>
  `M${x - 6} ${base - h}L${x + w * 0.2} ${base - h - roof}H${x + w * 0.8}L${x + w + 6} ${base - h}z` + box(x, base - h, w, h) +
  hole(x + w * 0.42, base - 22, 11, 22) + hole(x + w * 0.12, base - 24, 13, 11) + hole(x + w * 0.72, base - 24, 13, 11);
/** A round-headed tree. */
const tree = (x: number, base: number, r = 17) =>
  box(x - 2, base - r * 1.5, 4, r * 1.5) + disc(x, base - r * 2, r) + disc(x - r * 0.7, base - r * 1.5, r * 0.66) + disc(x + r * 0.75, base - r * 1.55, r * 0.7);
/** A water tank on its stand. */
const tank = (x: number, base: number) =>
  `M${x} ${base - 46}q13 -9 26 0v26h-26z` + box(x - 2, base - 20, 30, 4) + box(x + 1, base - 16, 3, 16) + box(x + 22, base - 16, 3, 16);
const pole = (x: number, base: number, h = 92) => box(x - 1.5, base - h, 3, h) + box(x - 12, base - h + 8, 24, 3) + box(x - 9, base - h + 18, 18, 2.4);
/** The wire between two poles, as a thin shape that hangs. */
const wire = (x1: number, x2: number, y: number, sag = 12) => `M${x1} ${y}Q${(x1 + x2) / 2} ${y + sag * 2} ${x2} ${y}v1.4Q${(x1 + x2) / 2} ${y + sag * 2 + 1.4} ${x1} ${y + 1.4}z`;
/** A shop: a flat front, a sign board, a scalloped awning, a window and a door. */
const shop = (x: number, base: number, w: number, h: number) => {
  const n = Math.round(w / 12);
  const s = w / n;
  let awning = `M${x - 4} ${base - 40}L${x} ${base - 50}h${w}l4 10`;
  const drop = (w + 8) / n;
  for (let i = 0; i < n; i++) awning += `a${drop / 2} ${s * 0.45} 0 0 1 ${-drop} 0`;
  return box(x, base - h, w, h - 50) + box(x - 3, base - h - 4, w + 6, 4) + hole(x + w * 0.18, base - h + 7, w * 0.64, Math.max(5, h - 66)) + `${awning}z` +
    box(x, base - 34, 3, 34) + box(x + w - 3, base - 34, 3, 34) + box(x, base - 12, w * 0.55, 12) + box(x + w * 0.55, base - 34, 3, 34) + box(x, base - 3, w, 3);
};
const lamp = (x: number, base: number) => box(x - 1.5, base - 84, 3, 84) + `M${x - 1.5} ${base - 84}q0 -9 12 -9h9v5h-9q-9 0 -9 6z`;
/** A minibus, side on. */
const minibus = (x: number, base: number) =>
  `M${x} ${base - 9}v-24q0 -9 9 -9h54q9 0 14 9l7 13q3 3 3 7v4q0 3 -3 3h-84z` +
  hole(x + 6, base - 36, 14, 11) + hole(x + 24, base - 36, 14, 11) + hole(x + 42, base - 36, 14, 11) + `M${x + 60} ${base - 36}v11h16l-5 -9q-1 -2 -4 -2z` +
  disc(x + 19, base - 8, 8) + ring(x + 19, base - 8, 3) + disc(x + 67, base - 8, 8) + ring(x + 67, base - 8, 3);
const sign = (x: number, base: number) => box(x - 1.5, base - 50, 3, 50) + `M${x - 16} ${base - 58}h28l9 9l-9 9h-28z`;
/** A marquee: three peaks and their poles. */
const tent = (x: number, base: number, w: number) => {
  const p = w / 3;
  let d = `M${x} ${base - 40}`;
  for (let i = 0; i < 3; i++) d += `q${p * 0.42} -8 ${p / 2} -38q${p * 0.08} 30 ${p / 2} 38`;
  d += `l0 0v7`;
  for (let i = 0; i < 6; i++) d += `a${p / 4} 5 0 0 1 ${-p / 2} 0`;
  d += "z";
  for (let i = 0; i <= 3; i++) d += box(x + i * p - (i === 3 ? 3 : 0), base - 34, 3, 34);
  return d;
};
/** Flags on a string. */
const bunting = (x1: number, x2: number, y: number, sag: number, n: number) => {
  let d = wire(x1, x2, y, sag);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const px = x1 + (x2 - x1) * t;
    const py = y + 4 * sag * t * (1 - t);
    d += `M${(px - 5).toFixed(1)} ${py.toFixed(1)}h10l-5 11z`;
  }
  return d;
};

const HILLS = "M0 118Q70 64 150 96T300 72Q360 58 400 86V340H0z";
const LOW_HILLS = "M0 144Q90 96 190 126T400 102V340H0z";
/** The ground everything stands on, `BASE` from the top of the field, and the road that crosses it. */
const BASE = 204;
const GROUND = `M0 ${BASE - 2}Q100 ${BASE - 8} 200 ${BASE - 2}T400 ${BASE - 3}V340H0z`;
const ROAD = "M-10 262C60 262 84 226 160 226S270 250 330 236S390 214 412 214";
const STOPS = [[160, 226], [330, 236]] as const;

export const SCENES: Record<SceneName, Scene> = {
  homes: {
    far: HILLS,
    mid: pole(28, BASE) + wire(28, 196, BASE - 84) + pole(196, BASE) + wire(196, 372, BASE - 84) + pole(372, BASE) +
      house(48, BASE, 66) + tree(136, BASE, 17) + house(216, BASE, 58, 32, 18) + tank(284, BASE) + house(318, BASE, 44, 30, 17) + tree(8, BASE, 14) + tree(166, BASE, 11),
    near: GROUND, route: ROAD, stops: STOPS,
  },
  shops: {
    far: LOW_HILLS,
    mid: shop(16, BASE, 74, 76) + shop(98, BASE, 60, 88) + lamp(174, BASE) + shop(200, BASE, 84, 72) + tree(306, BASE, 16) + shop(326, BASE, 66, 82),
    near: GROUND, route: ROAD, stops: STOPS,
  },
  road: {
    far: HILLS,
    mid: tree(10, BASE, 13) + sign(56, BASE) + house(92, BASE, 40, 24, 14) + tree(152, BASE, 15) + minibus(196, BASE + 1) + lamp(300, BASE) + tree(338, BASE, 18) + tree(376, BASE, 12),
    near: GROUND, route: ROAD, stops: STOPS,
  },
  gather: {
    far: LOW_HILLS,
    mid: bunting(24, 206, BASE - 104, 13, 11) + bunting(206, 384, BASE - 104, 13, 11) + pole(24, BASE, 108) + pole(206, BASE, 108) + pole(384, BASE, 108) +
      tent(44, BASE, 138) + tree(232, BASE, 18) + tent(262, BASE, 96) + tree(6, BASE, 14),
    near: GROUND, route: ROAD, stops: STOPS,
  },
};

/**
 * The streets above the town, in the logo's own angles (upright and at 45 degrees), as straight
 * pieces on a 360 by 440 field whose foot is the top of the hills; they run on behind them and off the page. `PageGround` lays each down as a
 * plain view, so a whole page of them costs no picture in memory.
 */
export const TRACE = { width: 360, height: 440 } as const;
type Piece = readonly [x1: number, y1: number, x2: number, y2: number];
export const STREETS: readonly Piece[] = [[70, -240, 70, 560], [70, 250, 420, -100], [60, 560, 420, 200], [-60, 500, 70, 370]];
/** The live route: up a street, across, and up again to the pin. */
export const TRAIL: readonly Piece[] = [[150, 560, 150, 380], [150, 380, 296, 234], [296, 234, 296, 104]];
export const TRAIL_PIN = { x: 296, y: 92 } as const;
export const RINGS = [34, 62, 92, 124] as const;
