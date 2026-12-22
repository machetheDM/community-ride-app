// The three logo directions for the customer app, as SVG. Every mark is drawn on a 1024 grid.
// `art` is the full-colour drawing without its tile, `mono` the same idea in one colour
// (cut-outs are masks, so the ground shows through), `tile` the launcher background.
import { readFileSync } from "node:fs";
const word = JSON.parse(readFileSync(new URL("./wordmark.json", import.meta.url)));

export const C = { ink: "#14181d", asphalt: "#22282f", yellow: "#f5c400", sun: "#ffdb4a", deep: "#e0a800",
  green: "#0b6b4b", greenDark: "#074a34", greenLight: "#12895f", live: "#3fd18f", white: "#ffffff", cream: "#fff6d6" };

// ---------------------------------------------------------------- A: the K road
// Stem: a street. Leg: the turn-off that joins it. Arm: a map pin, leaning in, with a home in it.
const STEM = "M318 1100V-80", LEG = "M850 1100C850 806 640 716 484 640C376 588 322 540 318 430";
// Pin drawn upright with its tip at 0,0 and turned 45 degrees, so its head is the K's upper arm.
const PIN = "M0 0C-34 -92 -170 -196 -170 -350A170 170 0 0 1 170 -350C170 -196 34 -92 0 0Z";
const PIN_HALF = "M0 0C34 -92 170 -196 170 -350A170 170 0 0 0 0 -520Z";
const HOUSE = "M0 -84L98 -4H70V74H22V20H-22V74H-70V-4H-98Z";
const pinAt = "translate(418 602) rotate(45)";
const head = [418 + 350 * Math.SQRT1_2, 602 - 350 * Math.SQRT1_2]; // where the pin's head sits
export const A = {
  key: "a", name: "The K road", tile: C.yellow,
  tileArt: `<rect width="1024" height="1024" fill="url(#a-t)"/>`,
  defs: `<radialGradient id="a-t" cx=".72" cy=".2" r="1"><stop offset="0" stop-color="${C.sun}"/><stop offset=".55" stop-color="${C.yellow}"/><stop offset="1" stop-color="${C.deep}"/></radialGradient>
<linearGradient id="a-r" x1="0" y1="0" x2="0" y2="1024" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2d343d"/><stop offset="1" stop-color="${C.ink}"/></linearGradient>
<linearGradient id="a-p" x1="-170" y1="-520" x2="170" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#17a673"/><stop offset=".6" stop-color="${C.green}"/><stop offset="1" stop-color="${C.greenDark}"/></linearGradient>
<clipPath id="a-c"><rect x="150" y="150" width="760" height="724"/></clipPath><clipPath id="a-e"><rect x="410" y="560" width="600" height="400"/></clipPath>`,
  art: (id = "a") => `<g clip-path="url(#a-c)">
<path d="${LEG}" fill="none" stroke="#b98a00" stroke-opacity=".45" stroke-width="190" transform="translate(16 14)" clip-path="url(#a-e)"/>
<g fill="none"><path d="${LEG}" stroke="url(#a-r)" stroke-width="184"/><path d="${LEG}" stroke="#fff" stroke-width="156"/><path d="${LEG}" stroke="url(#a-r)" stroke-width="144"/>
<path d="${STEM}" stroke="url(#a-r)" stroke-width="184"/><path d="M240 1100V-80M396 470V-80M396 1100V708" stroke="#fff" stroke-width="7"/>
<path d="${LEG}" stroke="${C.yellow}" stroke-width="17" stroke-dasharray="58 40" stroke-dashoffset="30" clip-path="url(#a-e)"/><path d="M318 874V560" stroke="${C.yellow}" stroke-width="17" stroke-dasharray="58 40"/><path d="M318 400V150" stroke="${C.yellow}" stroke-width="17" stroke-dasharray="58 40"/></g></g>
<g transform="${pinAt}"><path d="${PIN}" fill="#000" fill-opacity=".26" transform="translate(26 6) scale(1.03)"/><path d="${PIN}" fill="${C.white}" stroke="${C.white}" stroke-width="30" stroke-linejoin="round"/><path d="${PIN}" fill="url(#a-p)"/><path d="${PIN_HALF}" fill="#fff" fill-opacity=".1"/><circle cy="-350" r="118" fill="#fff"/></g>
<g transform="translate(${head[0].toFixed(1)} ${head[1].toFixed(1)}) scale(.86)"><path d="${HOUSE}" fill="${C.ink}" stroke="${C.ink}" stroke-width="10" stroke-linejoin="round"/></g>`,
  mono: (c) => `<mask id="a-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><g clip-path="url(#a-c)"><g fill="none"><path d="${LEG}" stroke="#fff" stroke-width="184"/><path d="${STEM}" stroke="#fff" stroke-width="184"/><path d="${LEG}" stroke="#000" stroke-width="22" stroke-dasharray="58 40" stroke-dashoffset="30"/><path d="M318 874V560M318 400V150" stroke="#000" stroke-width="22" stroke-dasharray="58 40"/></g></g>
<g transform="${pinAt}"><path d="${PIN}" fill="#fff" stroke="#000" stroke-width="56" paint-order="stroke" stroke-linejoin="round"/><circle cy="-350" r="112" fill="#000"/></g><g transform="translate(${head[0].toFixed(1)} ${head[1].toFixed(1)}) scale(.86)"><path d="${HOUSE}" fill="#fff"/></g></mask><rect width="1024" height="1024" fill="${c}" mask="url(#a-m)"/>`,
};

// ---------------------------------------------------------------- B: the kasi in a pin
const BP = "M512 968C446 850 176 660 176 400A336 336 0 0 1 848 400C848 660 578 850 512 968Z";
const row = (x, y, s, wall, roof, win) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-74 0V-78H74V0Z" fill="${wall}"/><path d="M-92 -74L-58 -122H58L92 -74Z" fill="${roof}"/><rect x="-50" y="-52" width="34" height="28" fill="${win}"/><rect x="10" y="-54" width="30" height="54" fill="${roof}"/></g>`;
export const B = {
  key: "b", name: "Home in the pin", tile: C.ink,
  tileArt: `<rect width="1024" height="1024" fill="url(#b-t)"/>`,
  defs: `<radialGradient id="b-t" cx=".5" cy=".36" r=".8"><stop offset="0" stop-color="#2c343d"/><stop offset="1" stop-color="#0f1216"/></radialGradient>
<linearGradient id="b-s" x1="0" y1="80" x2="0" y2="620" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${C.yellow}"/><stop offset="1" stop-color="#ffe88a"/></linearGradient>
<linearGradient id="b-g" x1="0" y1="560" x2="0" y2="960" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#17a673"/><stop offset="1" stop-color="${C.greenDark}"/></linearGradient>
<clipPath id="b-c"><path d="${BP}"/></clipPath>`,
  art: () => `<path d="${BP}" fill="#fff" stroke="#fff" stroke-width="56" stroke-linejoin="round"/><g clip-path="url(#b-c)"><rect width="1024" height="1024" fill="url(#b-s)"/>
${Array.from({ length: 13 }, (_, i) => `<path d="M512 470L${(512 + 620 * Math.cos(Math.PI * (1 + i / 12) - .06)).toFixed(0)} ${(470 + 620 * Math.sin(Math.PI * (1 + i / 12) - .06)).toFixed(0)}L${(512 + 620 * Math.cos(Math.PI * (1 + i / 12) + .06)).toFixed(0)} ${(470 + 620 * Math.sin(Math.PI * (1 + i / 12) + .06)).toFixed(0)}Z" fill="#fff" fill-opacity=".34"/>`).join("")}
<circle cx="512" cy="430" r="196" fill="#fff"/><path d="M100 1000V520C240 470 330 500 420 540L620 540C720 490 800 480 930 530V1000Z" fill="${C.greenLight}"/>
${row(262, 556, 1.02, "#e9a53a", C.ink, C.cream)}${row(766, 556, 1.02, "#e9a53a", C.ink, C.cream)}
<path d="M80 1000V580C260 540 760 540 944 580V1000Z" fill="url(#b-g)"/>
<path d="M452 590H572C590 680 760 700 700 800C650 880 640 930 640 1000H384C384 930 400 860 470 800C560 720 446 690 452 590Z" fill="${C.ink}"/><path d="M512 604C520 700 640 722 588 800C536 868 512 900 512 1000" fill="none" stroke="${C.yellow}" stroke-width="15" stroke-dasharray="40 26"/>
<g transform="translate(512 600)"><path d="M-128 0V-130H128V0Z" fill="#fff"/><path d="M40 0V-130H128V0Z" fill="#e8e4d8"/><path d="M-170 -122L-104 -222H104L170 -122Z" fill="${C.green}"/><path d="M-170 -122L-104 -222H-60L-110 -122Z" fill="${C.greenLight}"/><rect x="64" y="-262" width="36" height="70" fill="${C.ink}"/><rect x="-34" y="-96" width="68" height="96" fill="${C.ink}"/><circle cx="18" cy="-46" r="7" fill="${C.yellow}"/><rect x="-106" y="-92" width="50" height="48" fill="${C.yellow}" stroke="${C.ink}" stroke-width="9"/><rect x="56" y="-92" width="50" height="48" fill="${C.yellow}" stroke="${C.ink}" stroke-width="9"/></g></g>`,
  mono: (c) => `<mask id="b-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><path d="${BP}" fill="#fff" stroke="#fff" stroke-width="56" stroke-linejoin="round"/><path d="${BP}" fill="#000"/><g clip-path="url(#b-c)"><path d="M80 1000V592H944V1000Z" fill="#fff"/><circle cx="512" cy="430" r="205" fill="none" stroke="#fff" stroke-width="22"/><g fill="#fff">${[262, 766].map((x) => `<path d="M${x - 74} 604V478H${x + 74}V604ZM${x - 94} 478L${x - 58} 424H${x + 58}L${x + 94} 478Z"/>`).join("")}</g><g transform="translate(512 600)"><path d="M-160 -8L-190 -122L-112 -244H112L190 -122L160 -8Z" fill="#000"/><path d="M-128 8V-112H128V8Z" fill="#fff"/><path d="M-170 -126L-104 -222H104L170 -126Z" fill="#fff"/><rect x="64" y="-262" width="36" height="70" fill="#fff"/><path d="M-34 0V-86H34V0ZM-106 -86H-58V-40H-106ZM58 -86H106V-40H58Z" fill="#000"/></g><path d="M452 612H572C590 680 760 700 700 800C650 880 640 930 640 1000H384C384 930 400 860 470 800C560 720 446 690 452 612Z" fill="#000"/><path d="M512 620C520 700 640 722 588 800C536 868 512 900 512 1000" fill="none" stroke="#fff" stroke-width="20" stroke-dasharray="44 28"/></g></mask><rect width="1024" height="1024" fill="${c}" mask="url(#b-m)"/>`,
};

// ---------------------------------------------------------------- C: the rider
const wheel = (x, y, r) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${C.ink}"/><circle r="${r * .6}" fill="#fff"/><circle r="${r * .44}" fill="${C.asphalt}"/><circle r="${r * .16}" fill="${C.yellow}"/></g>`;
const RIDER = {
  shell: "M196 742C190 640 250 596 340 592H468C500 592 516 612 520 640L532 704H612C640 704 652 690 648 660L616 470L690 452L742 640C756 690 740 730 700 742L640 768H468C462 700 410 654 344 654C278 654 226 700 222 768C204 766 198 756 196 742Z",
  leg: "M396 560L520 548C556 546 574 566 574 600L578 706H640V744H520L506 632L400 640C352 640 350 566 396 560Z",
  body: "M372 586C356 470 398 372 474 338C520 318 566 340 566 392L556 452L520 576Z",
  arm: "M494 372C530 356 556 376 566 410L586 462L690 446L696 494L574 520C552 524 538 516 528 498L478 420C470 400 474 380 494 372Z",
};
export const R = {
  key: "c", name: "The rider", tile: C.green,
  tileArt: `<rect width="1024" height="1024" fill="url(#c-t)"/>`,
  defs: `<linearGradient id="c-t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#128a60"/><stop offset="1" stop-color="${C.greenDark}"/></linearGradient>
<radialGradient id="c-s" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="#ffe680"/><stop offset="1" stop-color="${C.yellow}"/></radialGradient><clipPath id="c-c"><circle cx="512" cy="500" r="372"/></clipPath>`,
  art: () => `<circle cx="512" cy="500" r="372" fill="url(#c-s)"/><g clip-path="url(#c-c)"><path d="M100 1000V560H176V500L236 456L296 500V540H352V470H470V560H560V500L620 456L680 500V560H740V480H860V1000Z" fill="${C.deep}" fill-opacity=".6"/><rect x="0" y="846" width="1024" height="200" fill="${C.ink}"/><path d="M150 884H900" stroke="${C.yellow}" stroke-width="12" stroke-dasharray="60 36"/></g>
<g stroke="#fff" stroke-width="18" stroke-linecap="round"><path d="M60 560H150M96 632H170M40 704H150"/></g>
${wheel(344, 762, 92)}${wheel(740, 762, 92)}
<path d="M676 452L752 690" stroke="${C.ink}" stroke-width="30" stroke-linecap="round"/><path d="M672 706C676 650 726 632 780 650C824 664 846 700 846 734L800 716C770 690 730 690 706 724Z" fill="#fff"/>
<path d="${RIDER.shell}" fill="#fff"/><path d="M196 742C190 640 250 596 340 592H468C500 592 516 612 519 632C420 612 300 620 222 768C204 766 198 756 196 742Z" fill="${C.cream}"/>
<path d="M352 560H520L526 596H346Z" fill="${C.ink}"/>
<path d="${RIDER.leg}" fill="${C.asphalt}"/><path d="M520 716H636C664 716 676 734 676 756H520Z" fill="${C.ink}"/>
<path d="${RIDER.body}" fill="${C.green}"/><path d="M372 586C356 470 398 372 474 338C440 400 430 480 440 582Z" fill="${C.greenDark}"/>
<path d="M640 430L712 414L722 452L650 468Z" fill="${C.ink}"/><circle cx="742" cy="470" r="26" fill="#ffe680" stroke="${C.ink}" stroke-width="12"/><path d="${RIDER.arm}" fill="${C.greenLight}"/><path d="M672 442C700 432 722 446 722 468C722 490 700 500 678 494Z" fill="#7a4a2b"/>
<path d="M486 356L500 290H572L566 372C540 392 506 386 486 356Z" fill="#6b3f24"/><path d="M470 352C500 330 548 336 572 372L556 396C530 372 500 366 474 372Z" fill="${C.yellow}"/>
<g transform="translate(552 276) rotate(8)"><path d="M-10 60C30 74 70 60 74 18L20 -20L-60 40Z" fill="#7a4a2b"/><path d="M-96 28C-108 -60 -48 -112 22 -106C82 -100 112 -56 108 -14L40 -16C30 -16 26 -8 26 2V58C-20 78 -88 76 -96 28Z" fill="${C.ink}"/><path d="M30 -40L112 -34C116 -8 112 16 102 30L44 22C34 18 28 -10 30 -40Z" fill="#cfe9ff"/><path d="M-60 -78C-20 -110 40 -106 70 -84" fill="none" stroke="${C.yellow}" stroke-width="16" stroke-linecap="round"/></g>
<g transform="rotate(-5 270 470)"><rect x="150" y="346" width="230" height="222" rx="26" fill="${C.ink}"/><rect x="150" y="346" width="230" height="52" rx="26" fill="${C.asphalt}"/><g transform="translate(265 540) scale(.27)"><path d="${PIN}" fill="${C.yellow}"/><g transform="translate(0 -350) scale(1.05)"><path d="${HOUSE}" fill="${C.ink}"/></g></g></g>`,
  mono: (c) => `<mask id="c-m" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><circle cx="512" cy="500" r="372" fill="none" stroke="#fff" stroke-width="26"/><g clip-path="url(#c-c)"><rect x="0" y="852" width="1024" height="200" fill="#fff"/></g>
<g fill="#fff" stroke="#000" stroke-width="26" stroke-linejoin="round" paint-order="stroke"><circle cx="344" cy="762" r="92"/><circle cx="740" cy="762" r="92"/><path d="M672 706C676 650 726 632 780 650C824 664 846 700 846 734L800 716C770 690 730 690 706 724Z"/><path d="${RIDER.shell}"/><path d="${RIDER.leg}"/><path d="${RIDER.body}"/><path d="${RIDER.arm}"/><path d="M640 430L712 414L742 452L722 494L678 494Z"/><rect x="150" y="346" width="230" height="222" rx="26" transform="rotate(-5 270 470)"/><path transform="translate(552 276) rotate(8)" d="M-96 28C-108 -60 -48 -112 22 -106C82 -100 112 -56 108 -14L102 30L26 58C-20 78 -88 76 -96 28Z"/></g>
<g fill="#000"><circle cx="344" cy="762" r="42"/><circle cx="740" cy="762" r="42"/><path transform="translate(552 276) rotate(8)" d="M34 -34L96 -28C98 -8 96 8 90 18L46 12C38 6 34 -14 34 -34Z"/><g transform="translate(262 540) scale(.27)"><path d="${PIN}"/></g></g></mask><rect width="1024" height="1024" fill="${c}" mask="url(#c-m)"/>`,
};
export const LOGOS = [A, B, R];
/** The K road in layers, for the splash: the street, its lane lines, the pin and the home. */
export const layers = () => ({ defs: A.defs,
  road: `<g clip-path="url(#a-c)"><path d="${LEG}" fill="none" stroke="#b98a00" stroke-opacity=".45" stroke-width="190" transform="translate(16 14)" clip-path="url(#a-e)"/><g fill="none"><path d="${LEG}" stroke="url(#a-r)" stroke-width="184"/><path d="${LEG}" stroke="#fff" stroke-width="156"/><path d="${LEG}" stroke="url(#a-r)" stroke-width="144"/><path d="${STEM}" stroke="url(#a-r)" stroke-width="184"/><path d="M240 1100V-80M396 470V-80M396 1100V708" stroke="#fff" stroke-width="7"/><path class="flow" d="${LEG}" stroke="${C.yellow}" stroke-width="17" stroke-dasharray="58 40" stroke-dashoffset="30" clip-path="url(#a-e)"/><path class="flow" d="M318 874V560M318 400V150" stroke="${C.yellow}" stroke-width="17" stroke-dasharray="58 40"/></g></g>`,
  pin: `<g transform="${pinAt}"><path d="${PIN}" fill="${C.white}" stroke="${C.white}" stroke-width="30" stroke-linejoin="round"/><path d="${PIN}" fill="url(#a-p)"/><path d="${PIN_HALF}" fill="#fff" fill-opacity=".1"/><circle cy="-350" r="118" fill="#fff"/></g>`,
  home: `<g transform="translate(${head[0].toFixed(1)} ${head[1].toFixed(1)}) scale(.86)"><path d="${HOUSE}" fill="${C.ink}" stroke="${C.ink}" stroke-width="10" stroke-linejoin="round"/></g>`, head });

// ---------------------------------------------------------------- the name, as outlines
export function wordmark({ style, ink = C.ink, accent = C.green, mono = false }) {
  const w = word[style === "c" ? 900 : 800]; const i = w.glyphs.findIndex((g) => g[0] === "i"), o = w.glyphs.findIndex((g) => g[0] === "o");
  let d = ""; let extra = "";
  w.glyphs.forEach(([ch, x, p], n) => {
    if (n === i) { // the dot of the i becomes the mark's own detail
      d += p.slice(0, p.indexOf("Z") + 1); const cx = x + 146.8;
      extra += style === "c" ? `<path d="M${cx - 86} -598V-734H${cx + 60}L${cx + 116} -666L${cx + 60} -598Z" fill="${accent}"/>`
        : style === "b" ? `<path d="M${cx - 86} -590V-690L${cx} -782L${cx + 86} -690V-590Z" fill="${accent}"/>`
        : `<g transform="translate(${cx} -572) scale(.5)"><path fill-rule="evenodd" d="${PIN}M-70 -350a70 70 0 1 0 140 0a70 70 0 1 0 -140 0Z" fill="${accent}"/></g>`;
    } else d += p;
  });
  const skew = style === "c" ? ` transform="skewX(-10)"` : "";
  return { w: w.width, svg: `<g${skew}><path d="${d}" fill="${ink}"/>${extra}</g>` };
}
let uid = 0;
/** Ids are made unique per drawing, because many copies share one page. */
export function unique(svg) { const n = ++uid; return svg.replace(/id="([abc]-\w+)"/g, `id="$1-${n}"`).replace(/url\(#([abc]-\w+)\)/g, `url(#$1-${n})`); }
export const icon = (L, { mono, bg, size = 1024, round = 0, attrs = "" } = {}) => unique(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" ${attrs}><defs>${L.defs}<clipPath id="a-x"><rect width="1024" height="1024" rx="${round}"/></clipPath></defs><g clip-path="url(#a-x)">${mono ? `<rect width="1024" height="1024" fill="${bg}"/>${L.mono(mono)}` : L.tileArt + L.art()}</g></svg>`);
export const markOnly = (L, { mono, size = 1024, attrs = "" } = {}) => unique(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" ${attrs}><defs>${L.defs}</defs>${mono ? L.mono(mono) : L.art()}</svg>`);
