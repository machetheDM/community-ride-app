// Writes ../samples.html (one self-contained file), ../logo-*.svg and ../image-prompts.md.  node build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { LOGOS, A, icon, markOnly, wordmark, layers, unique } from "./logos.mjs";
import { welcome, home, store, details, live, field, road, word } from "./screens.mjs";
import { IMAGES, STYLE, full } from "./images.mjs";
const at = (p) => new URL(p, import.meta.url), b64 = (p) => readFileSync(at(p)).toString("base64");
const root = "../../../../../";
let sharp = null; try { sharp = createRequire(import.meta.url)("sharp"); } catch { /* the "today" pictures need sharp (Next.js brings it) */ }
const today = sharp ? await Promise.all(["customer-sign-in", "customer-home"].map(async (n) => `<img alt="Today: ${n.replace(/-/g, " ")}" src="data:image/webp;base64,${(await sharp(readFileSync(at(`../../${n}.png`))).resize({ height: 720 }).webp({ quality: 72 }).toBuffer()).toString("base64")}">`)) : [];

const TEXT = {
  a: ["Two streets meet and make a <b>K</b>. A map pin leans in as its upper arm, with a home inside it.", "It says both halves of the name: kasi (home) and move (road). It covers rides and deliveries equally, and the pin and dashed road from today’s mark are still there. The letter reads first at every size."],
  b: ["A whole kasi inside a <b>map pin</b>: sunrise, matchbox houses, and a road from the door to you.", "The warmest and most detailed of the three. The cost of that detail: at launcher size you see a pin and a house, and the street behind it turns into texture."],
  c: ["A <b>rider at work</b>, box on the back, against a kasi sun.", "The liveliest, and clearest for food and shopping. The cost: it only shows deliveries, and rides are half of what the app does. Many delivery apps also use a rider."],
};
const card = (L) => `<article class="logo"><h3>${{ a: "A", b: "B", c: "C" }[L.key]}. ${L.name}${L.key === "a" ? '<span class="rec">Recommended</span>' : ""}</h3><div class="bigicon">${icon(L, { size: 420, attrs: `role="img" aria-label="Logo ${L.name}"` })}</div>
<div class="sizes">${[96, 72, 48, 32].map((s) => `<figure>${icon(L, { size: s, round: 235, attrs: 'aria-hidden="true"' })}${s} px</figure>`).join("")}</div>
${["", "dark"].map((d) => { const w = wordmark({ style: L.key, ink: d ? "#fff" : "#141414", accent: d ? "#3fd18f" : "#0b6b4b" }); return `<div class="lock ${d}">${icon(L, { size: 58, round: 235, attrs: 'aria-hidden="true" style="flex:none"' })}<svg class="word" viewBox="${L.key === "c" ? 0 : 40} -880 ${w.w + (L.key === "c" ? 90 : -20)} 900" role="img" aria-label="Kasi Move">${w.svg}</svg></div>`; }).join("")}
<div class="mono"><div>${icon(L, { mono: "#141414", bg: "#fff", size: 200, attrs: 'aria-label="One colour, black" role="img" style="box-shadow:inset 0 0 0 1px #ddd"' })}</div><div>${icon(L, { mono: "#fff", bg: "#141414", size: 200, attrs: 'aria-label="One colour, white" role="img"' })}</div><div>${icon(L, { mono: "#004d3a", bg: "#cde7da", size: 200, attrs: 'aria-label="Android themed icon" role="img"' })}</div></div>
<p>${TEXT[L.key][0]}</p><p>${TEXT[L.key][1]}</p></article>`;
const launch = (c, r) => LOGOS.map((L) => `<figure>${icon(L, { size: 60, round: r, attrs: 'aria-hidden="true"' })}Kasi Move</figure>`).join("");

const Y = layers();
const splash = unique(`<div class="splash" role="img" aria-label="Kasi Move is starting"><svg class="lift" viewBox="0 0 390 1010" width="390" height="1010">${field(850)}${road(850)}</svg>
<svg class="logo-s" viewBox="0 0 1024 1024"><defs>${Y.defs}</defs>${Y.road}<g style="transform-origin:418px 602px" class="ring"><circle cx="418" cy="602" r="230" fill="none" stroke="#fff" stroke-width="26"/></g><g class="pin">${Y.pin}<g class="homeg" style="transform-origin:${Y.head[0]}px ${Y.head[1]}px">${Y.home}</g></g></svg>
<div class="ws"><div class="clip">${word(46)}</div><p>Leeuwfontein &amp; surrounds</p></div></div>`);
const phone = (h, id = "") => `<div class="phone"${id ? ` id="${id}"` : ""}>${h}</div>`;
const cap = (t, p) => `<div class="cap"><h3>${t}</h3><p>${p}</p></div>`;
const kb = (s) => IMAGES.filter((i) => i.set === s).reduce((n, i) => n + i.kb, 0);
const imgCard = (i) => `<article class="img"><h4><span class="num-t">${i.n}</span>${i.name}</h4><div class="spec">${i.where}<br>${i.px[0]} × ${i.px[1]} px · transparent background · under ${i.kb} KB · save as <b>${i.file}.png</b></div><div class="pr" id="p${i.n}" tabindex="0">${full(i)}</div><button class="b" data-copy="p${i.n}">Copy prompt ${i.n}</button></article>`;

const RULES = [
  ["Black is the one main action on a screen.", "On the customer app’s welcome and shopping screens, the main button is yellow with black text. Black stays for the tab bar and basket. The driver app keeps black.", "The reference’s confidence comes from one strong colour. Black on yellow measures 11.2:1; white on yellow only 1.6:1, so white text on yellow stays banned."],
  ["No yellow in the app’s colours.", "Add the pamphlets’ yellow <b>#F5C400</b> and a pale version <b>#FFF3C4</b> to theme.ts, in both apps’ copies.", "The pamphlets already use it; the app does not."],
  ["No gradients.", "Allow one: soft light on the yellow field, on the splash, welcome and home only. The logo artwork may shade too. Everywhere else the check still fails a gradient.", "A cut-out photo looks pasted on without some light behind it."],
  ["Vehicle pictures are our own drawings, never photographs.", "Allow the pictures you approve from the list, on the welcome screen, banners, tiles and the booking screen’s vehicle types.", "These are the drawn images you asked to replace."],
  ["Motion is 120 to 320 ms, on one curve.", "Allow three longer ones: the splash (up to 1.3 s, while the app loads), a card opening into its page (400 ms) and an item flying to the basket (480 ms). Things you drag settle on the spring the app already has.", "They travel further than the rest, so 320 ms looks like a jump. None of them delays a tap."],
];

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kasi Move: new look samples</title><style>
@font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64,${b64(root + "marketing/pamphlets/fonts/geist.woff2")}) format("woff2")}
@font-face{font-family:Ion;src:url(data:font/woff2;base64,${b64("ionicons-subset.woff2")}) format("woff2")}
${readFileSync(at("style.css"), "utf8")}</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><radialGradient id="sunfield" gradientUnits="userSpaceOnUse" cx="225" cy="300" r="420"><stop offset="0" stop-color="#ffdc4d"/><stop offset=".6" stop-color="#f5c400"/><stop offset="1" stop-color="#eab700"/></radialGradient></defs></svg>
<header class="top"><div class="wrap"><h1>A new first impression for Kasi Move</h1><p>Samples for the customer app: three logos, a moving splash, a phone you can use, four screens and the pictures they need. Nothing in the app has changed yet. It waits for your three answers at the bottom.</p><ol><li><a href="#logo">Logo</a></li><li><a href="#splash">Splash</a></li><li><a href="#motion">Motion</a></li><li><a href="#screens">Screens</a></li><li><a href="#pictures">Pictures</a></li><li><a href="#answers">Your answers</a></li></ol></div></header>

<section class="part pale" id="logo"><div class="wrap"><h2>Three logo directions</h2><p class="lead">Each is shown large, at real launcher sizes, beside the name on light and dark, and in one colour for printing, stamps and Android’s themed icons.</p><div class="logos">${LOGOS.map(card).join("")}</div>
<div class="launch"><div class="d">${launch("d", 512)}</div><div class="l">${launch("l", 235)}</div></div><p class="lead">On a phone’s home screen, with round and squared launchers.</p></div></section>

<section class="part grey" id="splash"><div class="wrap"><h2>The splash, working</h2><div class="row">${phone(welcome() + home().replace("<section ", "<section hidden "), "splash-phone")}
<div class="ctl"><p>The lane lines start to run, the pin drops onto the junction, the home appears and the name rises. Then the yellow lifts, and its edge becomes the road on the welcome screen, so there is no cut between the two.</p>
<h3>Play it</h3><div class="btns"><button class="b" data-play='{"ready":1400}'>Normal phone</button><button class="b alt" data-play='{"ready":300}'>App ready early</button><button class="b alt" data-play='{"ready":4000}'>Slow start</button><button class="b alt" data-play='{"ready":1400,"signedIn":true}'>Already signed in</button><button class="b alt" data-play='{"ready":1400,"still":true}'>Reduce motion</button></div><div class="read" id="splash-read" role="status">Press a button to play.</div>
<h3>It never holds anyone back</h3><ul><li>When the app is ready early, the rest of the animation runs seven times faster and clears.</li><li>On a slow start, the lane lines keep running, so the phone never looks frozen.</li><li>With “reduce motion” on, the finished logo stands still and fades.</li></ul>
<h3>What only a real build can show</h3><ul><li>The still splash the phone draws before our code runs, and whether the hand-over has a flash.</li><li>Android 12 and later put their own circle around that still logo.</li><li>The launcher icon itself. Expo Go shows its own icon and loading screen first, so there you will see only our moving part.</li></ul></div></div></div></section>
<template id="splash-tpl">${splash}</template>

<section class="part yellow" id="motion"><div class="wrap"><h2>How it feels in use</h2><p class="lead">This is one working phone. Use it with your mouse or finger: change tabs, open Mama’s Kitchen, open a meal, add it, swipe its photos, pull the page down. Or press a button and watch.</p>
<div class="row">${phone(live(), "live")}<div class="ctl"><div class="demos">${[["tabs", "Moving between tabs"], ["open", "A card opens into its page"], ["add", "Adding to the basket"], ["step", "More and less"], ["press", "Pressing cards and buttons"], ["list", "A list arriving"], ["pull", "Pull to refresh"], ["swipe", "Swiping photos"]].map(([k, t]) => `<button class="b" data-demo="${k}">${t}</button>`).join("")}</div>
<div class="read" id="live-read" role="status">Press something.</div><div class="btns"><button class="b alt" id="t-slow" aria-pressed="false">Slow it down</button><button class="b alt" id="t-still" aria-pressed="false">Reduce motion</button></div>
<h3>The rules it follows</h3><ul><li>A tap answers at once. The basket has counted the item before its photo starts to fly.</li><li>Things you drag stay under your finger.</li><li>Only position, size and fading move, which is what cheap phones do well.</li><li>With “reduce motion” on, everything still changes, but nothing travels.</li></ul>
<h3>What this cannot prove</h3><p>A computer browser is far faster than a phone. Whether it feels smooth on your Redmi can only be judged on the Redmi, after it is built. Ride booking and order tracking get the same motion in that build.</p></div></div></div></section>

<section class="part grey" id="screens"><div class="wrap"><h2>Four screens at phone size</h2><p class="lead">You can scroll and press these. A numbered dashed box is a picture still to be made. A green box is the store’s own photo. Press any box to try a picture from your computer in it; it stays on this page.</p>
<div class="phones"><div>${phone(welcome())}${cap("Welcome and sign-in", "Your number goes straight in here, so signing in is one screen shorter. There is one button because the app has one way in: the same code signs up and signs in. Press the number field to see it make room for the keyboard.")}</div>
<div>${phone(home())}${cap("Home", "Rides stay first: “Where to?” and your current location. Swipe the banners; the kota breaks out of its card. The tab bar is a road and your tab is the stop on it: press one. “Popular now” needs a small server change to send each product’s photo.")}</div>
<div>${phone(store())}${cap("A store", "Every store gets a spaza-shop awning and its name as the sign, so none looks empty before it has photos. Add and remove items: the basket follows the real delivery rule.")}</div>
<div>${phone(details())}${cap("Product details", "A new screen; today a product has no page of its own. The store’s real photo fills the top, edge to edge, and ends on the same road curve. No ratings, calories or delivery times, because the server does not have them for a product.")}</div></div>
${today.length ? `<div class="before">${today.join("")}<p>Today’s sign-in and home, for comparison.</p></div>` : ""}</div></section>

<section class="part pale" id="pictures"><div class="wrap"><h2>The pictures to make</h2><p class="lead">Nine pictures finish these four screens. Together they add at most ${kb(1)} KB to the app. Five more would replace the drawn vehicles on the booking screen, for at most ${kb(2)} KB. These are limits I set, not measured sizes.</p>
<p class="lead">Every prompt already includes the shared style, so the set looks like one shoot. Make each one large; I will resize it. Before you keep one, check the hands, the wheels, and that no writing or logo crept in.</p>
<p class="lead"><b>Products never get a generated picture.</b> They show the store’s own approved photo or “No photo yet”, so customers see what they are buying.</p>
<p style="margin-top:22px"><label class="b" style="display:inline-block;cursor:pointer">Try several pictures in the phones<input id="many" type="file" accept="image/*" multiple style="position:absolute;opacity:0;width:1px"></label> <span id="many-out" role="status">Name them 01 to 09, as below.</span></p>
<div class="imgs">${IMAGES.filter((i) => i.set === 1).map(imgCard).join("")}</div><h3 style="margin-top:48px;font-size:26px;letter-spacing:-.03em">Second set: the booking screen’s vehicles</h3><div class="imgs">${IMAGES.filter((i) => i.set === 2).map(imgCard).join("")}</div></div></section>

<section class="part" id="rules"><div class="wrap"><h2>Five house rules this would change</h2><p class="lead">The project’s own rules (AGENTS.md) forbid some of what you asked for. I will change only the ones you approve.</p><table><thead><tr><th>Rule today</th><th>What would change</th><th>Why</th></tr></thead><tbody>${RULES.map((r) => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</tbody></table>
<p class="lead" style="margin-top:24px">Two things follow from the look but break no rule. The app would use Geist, the pamphlets’ typeface, which adds a font file to the download. And the driver app and the printed pamphlets still carry the old mark; they stay as they are unless you say otherwise.</p></div></section>

<section class="part final" id="answers"><div class="wrap"><h2>Your three answers</h2><p class="lead">Choose here, then copy the answer into the chat. Or just write it in your own words.</p><div class="ask">
<fieldset data-k="Logo"><legend>Which logo?</legend>${["A, the K road", "B, home in the pin", "C, the rider", "None yet, I will say what to change"].map((v) => `<label><input type="radio" name="q1" value="${v}">${v}</label>`).join("")}</fieldset>
<fieldset data-k="Direction and rules"><legend>Is the direction right?</legend>${["Yes, build it, and change all five rules", "Yes, but keep some rules as they are (I will say which)", "Not yet, I will say what to change"].map((v) => `<label><input type="radio" name="q2" value="${v}">${v}</label>`).join("")}</fieldset>
<fieldset data-k="Pictures"><legend>How will you supply the pictures?</legend>${["I will generate them with the prompts", "I will have real photos taken", "Use a paid image service (tell me the cost first)", "Build now with simple placeholders, pictures later"].map((v) => `<label><input type="radio" name="q3" value="${v}">${v}</label>`).join("")}</fieldset></div><button class="b" id="copy-answer">Copy my answer</button><output id="answer"></output></div></section>
<script>${readFileSync(at("page.js"), "utf8")}\n${readFileSync(at("live.js"), "utf8")}</script></body></html>`;
writeFileSync(at("../samples.html"), html);
for (const L of LOGOS) { writeFileSync(at(`../logo-${L.key}.svg`), icon(L, {}) + "\n"); writeFileSync(at(`../logo-${L.key}-one-colour.svg`), markOnly(L, { mono: "#141414" }) + "\n"); }
writeFileSync(at("../image-prompts.md"), `# Pictures for the customer app's new look\n\nWritten by \`src/build.mjs\` from \`src/images.mjs\`. Generated pictures are for the welcome screen, banners, tiles and vehicle types only; a product shows the store's own approved photo or "No photo yet". The weights are limits, not measurements.\n\n${IMAGES.map((i) => `## ${i.n}. ${i.name}\n\n- Where: ${i.where}${i.set === 2 ? " (second set)" : ""}\n- Shown at ${i.pt.join(" × ")} pt; file ${i.px.join(" × ")} px, under ${i.kb} KB\n- Transparent background: yes\n- Save as \`${i.file}.png\`\n\n> ${full(i)}\n`).join("\n")}`);
console.log("samples.html", (html.length / 1024).toFixed(0), "KB; set 1", kb(1), "KB, set 2", kb(2), "KB; today pictures:", today.length);
