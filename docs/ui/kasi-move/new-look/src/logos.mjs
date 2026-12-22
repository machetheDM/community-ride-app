// The three logo directions for the customer app, as SVG, round 2. Every mark sits on a 1024 tile
// ruled in 64s, uses only 0, 45 and 90 degree lines, and takes its colours from palette.mjs.
// `art` is the drawing without its tile; `mono` the same idea in one colour (cut-outs are masks, so
// the ground shows through).
import { readFileSync } from "node:fs";
import { P } from "./palette.mjs";
const word = JSON.parse(readFileSync(new URL("./wordmark.json", import.meta.url)));
export const C = P;
const LIFT = "#0C4431", MIST = "#CFE0D7"; // deep green catching light; white in shade
const f = (n) => +n.toFixed(1);

/** The shared ground: deep green, one soft light, and the map's grid as faint dots. */
const tile = (k, cx, cy) => ({
  tile: P.deep, tileArt: `<rect width="1024" height="1024" fill="url(#${k}-t)"/><rect width="1024" height="1024" fill="url(#${k}-g)"/>`,
  tileDefs: `<radialGradient id="${k}-t" cx="${cx}" cy="${cy}" r=".78"><stop offset="0" stop-color="${LIFT}"/><stop offset="1" stop-color="${P.deep}"/></radialGradient>
<pattern id="${k}-g" width="64" height="64" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="4.5" fill="${P.live}" fill-opacity=".2"/><circle cx="64" cy="0" r="4.5" fill="${P.live}" fill-opacity=".2"/><circle cx="0" cy="64" r="4.5" fill="${P.live}" fill-opacity=".2"/><circle cx="64" cy="64" r="4.5" fill="${P.live}" fill-opacity=".2"/></pattern>` });

/** A pin made of a circle and one square corner; the corner points down and to the left. */
const leaf = (x, y, r) => `M${x - r} ${y + r}V${y}A${r} ${r} 0 1 1 ${x} ${y + r}Z`;
/** A home with a 45 degree roof, w wide, centred on x with its floor on y. */
const home = (x, y, w, h = w * .42) => { const e = w * .13; return `M${x} ${f(y - h - w / 2 - e)}L${f(x + w / 2 + e)} ${f(y - h)}H${x + w / 2}V${y}H${x - w / 2}V${f(y - h)}H${f(x - w / 2 - e)}Z`; };
const door = (x, y, w, h) => `M${x - w / 2} ${y}V${y - h}H${x + w / 2}V${y}Z`;

// ---------------------------------------------------------------- A: the K route
// A street with a side road (white) and the route that turns off it to a home (live green): start, bend,
// pin. The bend is the K's junction. Faint streets run on to the tile's edge.
const HX = 680, HY = 288, HR = 148, START = [744, 816], BEND = [448, 520]; // the pin's head (its corner is at 532,436); the start; the bend
const STEM = "M288 200V824", SIDE = "M288 680L448 520", LEG = `M${START}L${BEND}L560 408`, PIN = leaf(HX, HY, HR), HOME = home(HX, HY + 56, 108);
const ring = (r, o) => `<circle class="ring" cx="${START[0]}" cy="${START[1]}" r="${r}" stroke="${P.live}" stroke-opacity="${o}" stroke-width="12" fill="none"/>`;
const aStreets = `<path class="streets" fill="none" stroke="#14553F" stroke-opacity=".6" stroke-width="32" d="M288 -40V1064M-40 520H1064M448 520L1064 -96M448 520L992 1064M288 680L-40 1008M288 360L-40 32M872 -40V1064"/>`;
const aRoad = `<path d="${STEM}" stroke="#fff" stroke-width="112" stroke-linecap="round"/><path d="${SIDE}" stroke="#fff" stroke-width="112"/>`;
const aRoute = `<path class="rt" pathLength="1" d="${LEG}" fill="none" stroke="${P.deep}" stroke-width="152" stroke-linecap="round" stroke-linejoin="round"/><path class="rt" pathLength="1" d="${LEG}" fill="none" stroke="${P.live}" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/>`;
const aNodes = `<path class="rt" pathLength="1" d="${LEG}" fill="none" stroke="${P.brandStrong}" stroke-width="16" stroke-linejoin="round"/><circle cx="596" cy="668" r="20" fill="${P.brandStrong}"/>`;
const aStart = `<circle cx="${START[0]}" cy="${START[1]}" r="34" fill="${P.deep}"/><circle cx="${START[0]}" cy="${START[1]}" r="15" fill="#fff"/>`;
const aPin = `<path d="${PIN}" fill="${P.live}" stroke="${P.live}" stroke-width="16" stroke-linejoin="round"/><circle cx="${HX}" cy="${HY}" r="110" fill="${P.deep}"/>`;
const aHome = `<path d="${HOME}" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>`;
const aDoor = `<path class="lamp" d="${door(HX, HY + 61, 40, 56)}" fill="${P.spark}"/>`;
const at = tile("a", .66, .3);
export const A = { key: "a", name: "The K route", ...at, tileArt: at.tileArt + aStreets, defs: at.tileDefs,
  art: () => ring(92, .6) + ring(128, .3) + aRoad + aRoute + aNodes + aStart + aPin + aHome + aDoor,
  mono: (c) => `<mask id="a-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">${ring(94, 1).replace(P.live, "#fff")}<g fill="none" stroke="#fff" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"><path d="${STEM}"/><path d="${SIDE}" stroke-linecap="butt"/><path d="${LEG}" stroke="#000" stroke-width="152"/><path d="${LEG}"/></g><path d="${PIN}" fill="#fff" stroke="#fff" stroke-width="16" stroke-linejoin="round"/><circle cx="${HX}" cy="${HY}" r="110" fill="#000"/><path d="${HOME}" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/><path d="${door(HX, HY + 64, 40, 58)}" fill="#000"/><circle cx="${START[0]}" cy="${START[1]}" r="28" fill="#000"/></mask><rect width="1024" height="1024" fill="${c}" mask="url(#a-m)"/>`,
};

// ---------------------------------------------------------------- B: home in the pin
// The pin's sides are 45 degree lines, so its tip is square. The rings are the live location.
const BX = 512, BY = 424, BR = 296, q = BR * Math.SQRT1_2, FLOOR = 552;
const BPIN = `M${f(BX - q)} ${f(BY + q)}A${BR} ${BR} 0 1 1 ${f(BX + q)} ${f(BY + q)}L${BX} ${f(BY + 2 * q)}Z`;
const BWAY = `M512 ${FLOOR}V772`;
const bt = tile("b", .5, .4);
const nb = (x) => `<path d="${home(x, FLOOR, 128)}" fill="#1B8A63"/><path d="${home(x, FLOOR, 128)}" fill="#14754F" clip-path="url(#b-r${x < 512 ? 1 : 2})"/><path d="${door(x, FLOOR, 30, 36)}" fill="${P.deep}"/>`;
export const B = { key: "b", name: "Home in the pin", ...bt,
  defs: `${bt.tileDefs}<clipPath id="b-c"><path d="${BPIN}"/></clipPath><clipPath id="b-r1"><rect x="200" y="300" width="120" height="300"/></clipPath><clipPath id="b-r2"><rect x="704" y="300" width="200" height="300"/></clipPath>`,
  art: () => `<path d="${BPIN}" fill="${P.live}" stroke="${P.live}" stroke-width="104" stroke-linejoin="round"/><path d="${BPIN}" fill="${P.deep}"/><g clip-path="url(#b-c)">
<circle cx="512" cy="440" r="336" fill="#0A3B2A"/><circle cx="512" cy="440" r="248" fill="${P.brandStrong}"/><circle cx="512" cy="440" r="168" fill="${P.brand}"/>
<rect y="${FLOOR}" width="1024" height="500" fill="${P.deep}"/><path d="M512 640L200 952M512 640L824 952M512 728L736 504M512 728L288 504" stroke="${P.brandStrong}" stroke-width="24" clip-path="url(#b-f)"/>${nb(320)}${nb(704)}
<path d="M200 ${FLOOR + 8}H824" stroke="${P.live}" stroke-width="16"/></g>
<path d="${BWAY}" stroke="${P.live}" stroke-width="40" stroke-linecap="round"/><circle cx="512" cy="648" r="34" fill="${P.live}"/><circle cx="512" cy="648" r="15" fill="${P.deep}"/><circle cx="512" cy="768" r="36" fill="#fff"/><circle cx="512" cy="768" r="15" fill="${P.brand}"/>
<path d="${home(512, FLOOR, 232)}" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M584 ${FLOOR - 82}h36v36h-36ZM404 ${FLOOR - 82}h36v36h-36Z" fill="${P.brand}"/><path d="${door(512, FLOOR + 8, 72, 96)}" fill="${P.spark}"/>`,
  mono: (c) => `<mask id="b-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><path d="${BPIN}" fill="#fff" stroke="#fff" stroke-width="104" stroke-linejoin="round"/><path d="${BPIN}" fill="#000"/><g clip-path="url(#b-c)"><circle cx="512" cy="440" r="222" fill="none" stroke="#fff" stroke-width="20"/><path d="M180 ${FLOOR + 8}H844V1000H180Z" fill="#000"/></g><path d="${home(512, FLOOR, 232)}" fill="#fff" stroke="#000" stroke-width="56" paint-order="stroke"/><path d="M180 ${FLOOR + 8}H844" stroke="#fff" stroke-width="24" clip-path="url(#b-c)"/>
<path d="${BWAY}" stroke="#fff" stroke-width="36" stroke-linecap="round"/><path d="${door(512, FLOOR - 2, 72, 90)}" fill="#000"/><circle cx="512" cy="768" r="38" fill="#fff"/><circle cx="512" cy="768" r="15" fill="#000"/><circle cx="512" cy="648" r="34" fill="#fff"/><circle cx="512" cy="648" r="14" fill="#000"/></mask><rect width="1024" height="1024" fill="${c}" mask="url(#b-m)"/>`,
};

// ---------------------------------------------------------------- C: the M route
// One line from a shop to a home. Its two 45 degree roofs draw the M of Move.
const MWAY = "M192 784V432L352 272L512 432L672 272L832 432V784";
const ct = tile("c", .5, .3);
const awning = [0, 1, 2, 3].map((i) => `<path d="M${256 + i * 48} 504h48v44a24 24 0 0 1 -48 0Z" fill="${i % 2 ? P.live : "#fff"}"/>`).join("");
export const R = { key: "c", name: "The M route", ...ct, defs: ct.tileDefs,
  art: () => `<path d="M192 784V432L352 272L512 432V784Z" fill="${P.brandStrong}"/><path d="M512 784V432L672 272L832 432V784Z" fill="${P.brand}"/>
<rect x="264" y="560" width="96" height="112" fill="${P.brandSoft}"/><rect x="384" y="560" width="64" height="224" fill="${P.deep}"/><rect x="256" y="488" width="192" height="20" fill="#fff"/>${awning}
<rect x="624" y="592" width="96" height="192" fill="${P.spark}"/><rect x="632" y="436" width="80" height="80" fill="${P.brandSoft}"/><path d="M672 436V516M632 476H712" stroke="${P.brand}" stroke-width="12"/>
<path d="M512 432V784" stroke="${P.deep}" stroke-width="16"/>
<path d="${MWAY}" fill="none" stroke="${P.deep}" stroke-width="112" stroke-linejoin="round"/><path class="rt" pathLength="1" d="${MWAY}" fill="none" stroke="${P.live}" stroke-width="80" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="192" cy="784" r="100" fill="none" stroke="${P.live}" stroke-opacity=".5" stroke-width="12"/><circle cx="192" cy="784" r="64" fill="${P.live}"/><circle cx="192" cy="784" r="34" fill="${P.deep}"/><circle cx="192" cy="784" r="15" fill="#fff"/>
<circle cx="352" cy="272" r="18" fill="${P.brandStrong}"/><circle cx="512" cy="432" r="18" fill="${P.brandStrong}"/><circle cx="672" cy="272" r="18" fill="${P.brandStrong}"/><circle cx="832" cy="784" r="64" fill="#fff"/><circle cx="832" cy="784" r="26" fill="${P.brand}"/>`,
  mono: (c) => `<mask id="c-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><path d="${MWAY}" fill="none" stroke="#fff" stroke-width="80" stroke-linejoin="round" stroke-linecap="round"/><path d="M272 512H432V548H272ZM384 580H432V784H384ZM272 580H352V672H272ZM624 560H720V784H624Z" fill="#fff"/><circle cx="192" cy="784" r="64" fill="#fff"/><circle cx="192" cy="784" r="28" fill="#000"/><circle cx="832" cy="784" r="64" fill="#fff"/><circle cx="832" cy="784" r="28" fill="#000"/></mask><rect width="1024" height="1024" fill="${c}" mask="url(#c-m)"/>`,
};
export const LOGOS = [A, B, R];
/** The K route in layers, for the splash. */
export const layers = () => ({ defs: A.defs, rings: ring(92, .6) + ring(128, .3), road: aRoad, route: aRoute, start: aStart, nodes: aNodes, pin: aPin, home: aHome, lamp: aDoor, head: [HX, HY], tip: [HX - HR, HY + HR], from: START });

// ---------------------------------------------------------------- the name, as outlines
export function wordmark({ style, ink = P.ink, accent = P.brand }) {
  const w = word[800]; const i = w.glyphs.findIndex((g) => g[0] === "i");
  let d = ""; let extra = "";
  w.glyphs.forEach(([, x, p], n) => {
    if (n === i) { // the dot of the i becomes the mark's own detail
      d += p.slice(0, p.indexOf("Z") + 1); const cx = x + 146.8;
      extra += style === "c" ? `<rect x="${cx - 84}" y="-768" width="168" height="168" rx="36" fill="${accent}"/><circle cx="${cx}" cy="-684" r="34" fill="${ink === "#fff" || ink === P.canvas ? P.deep : "#fff"}"/>`
        : style === "b" ? `<path d="${home(cx, -590, 164)}" fill="${accent}"/>`
        : `<path fill-rule="evenodd" d="${leaf(cx + 6, -700, 96)}M${cx - 32} -700a38 38 0 1 0 76 0a38 38 0 1 0 -76 0Z" fill="${accent}"/>`;
    } else d += p;
  });
  return { w: w.width, svg: `<g><path d="${d}" fill="${ink}"/>${extra}</g>` };
}
let uid = 0;
/** Ids are made unique per drawing, because many copies share one page. */
export function unique(svg) { const n = ++uid; return svg.replace(/id="([abc]-\w+)"/g, `id="$1-${n}"`).replace(/url\(#([abc]-\w+)\)/g, `url(#$1-${n})`); }
export const icon = (L, { mono, bg, size = 1024, round = 0, attrs = "" } = {}) => unique(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" ${attrs}><defs>${L.defs}<clipPath id="a-x"><rect width="1024" height="1024" rx="${round}"/></clipPath></defs><g clip-path="url(#a-x)">${mono ? `<rect width="1024" height="1024" fill="${bg}"/>${L.mono(mono)}` : L.tileArt + L.art()}</g></svg>`);
export const markOnly = (L, { mono, size = 1024, attrs = "" } = {}) => unique(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" ${attrs}><defs>${L.defs}</defs>${mono ? L.mono(mono) : L.art()}</svg>`);
