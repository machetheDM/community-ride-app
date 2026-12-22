// The four mock-ups, 390 x 844. Content is the demo seed's (packages/db/prisma/seed.ts); fees follow
// the server's rule: R18 x items x (1 - discount), 40% off for two, 5% more for each further item, up to 60%.
import { readFileSync } from "node:fs";
import { A, markOnly, wordmark } from "./logos.mjs";
import { IMAGES } from "./images.mjs";
const ion = JSON.parse(readFileSync(new URL("./ionicons.json", import.meta.url)));
export const I = (n, s = 22, extra = "") => { if (!ion[n]) throw new Error("no icon " + n); return `<i class="ion" aria-hidden="true" style="font-size:${s}px;${extra}">&#${ion[n]};</i>`; };
const word = (h, o = {}) => { const w = wordmark({ style: "a", ...o }); return `<svg class="word" role="img" aria-label="Kasi Move" viewBox="40 -860 ${w.w - 60} 880" height="${h}">${w.svg}</svg>`; };
export { word };
const status = (c = "") => `<div class="status ${c}"><b>09:41</b><span><svg viewBox="0 0 60 14" width="60" height="14" aria-hidden="true"><path d="M0 10h3v4H0zM5 7h3v7H5zM10 4h3v10h-3zM15 1h3v13h-3z" fill="currentColor"/><path d="M29 14l-3-3.4a4.4 4.4 0 0 1 6 0zM23.500 8a8 8 0 0 1 11 0l1.600-1.800a10.500 10.500 0 0 0-14.200 0zM20 4a13.200 13.200 0 0 1 18 0" fill="currentColor"/><rect x="42.500" y="1.500" width="15" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="44.500" y="3.500" width="9" height="7" rx="1.500" fill="currentColor"/></svg></span></div>`;
/** A picture we would generate: an open slot that can be filled from the page. */
const slot = (n, cls = "") => { const im = IMAGES.find((i) => i.n === n); return `<label class="slot ${cls}" data-img="${n}" title="Try your own picture ${n} here"><input type="file" accept="image/*"><span class="tag">${n}</span><span class="slot-name">${im.name}</span><span class="slot-hint">cut-out picture goes here</span></label>`; };
/** The store's own approved photo: never generated. */
const photo = (id, name, cls = "") => `<label class="photo ${cls}" data-img="${id}" title="Try a store photo here"><input type="file" accept="image/*">${I("camera-outline", 24)}<span>${name}</span></label>`;

// The route that ends the welcome field: one curve in brand green, a live line on it, and its stops.
const onCurve = (x, y, dip) => { const t = (x + 24) / 438; return ((1 - t) ** 2 + t * t) * (y - 17) + 2 * t * (1 - t) * (y + dip + 2); };
export const road = (y, dip = 142, w = 34) => `<path d="M-24 ${y - 17}Q195 ${y + dip + 2} 414 ${y - 17}" fill="none" stroke="#0B6B4B" stroke-width="${w}"/><path d="M-24 ${y - 17}Q195 ${y + dip + 2} 414 ${y - 17}" fill="none" stroke="#3FD18F" stroke-width="5"/>${[34, 195, 356].map((x) => `<circle cx="${x}" cy="${onCurve(x, y, dip).toFixed(1)}" r="8" fill="#fff" stroke="#3FD18F" stroke-width="5"/>`).join("")}`;
export const field = (y, dip = 142) => `<path d="M0 0H390V${y}Q195 ${y + dip} 0 ${y}ZM-4 0H1V${y}H-4ZM389 0H394V${y}H389Z" fill="url(#ground)"/><path d="M0 0H390V${y}Q195 ${y + dip} 0 ${y}Z" fill="url(#grid)"/>`;

/** Where the welcome screen's green field meets the screen edge; the splash lifts to exactly here. */
export const EDGE = 440;
export const welcome = () => `<section class="screen welcome" aria-label="Welcome and sign-in">
<div class="hero"><svg class="field" viewBox="0 0 390 580" width="390" height="580" aria-hidden="true">${field(EDGE)}${road(EDGE)}</svg>
${status()}
<div class="w-lock">${markOnly(A, { size: 38, attrs: 'aria-hidden="true"' })}${word(21, { ink: "#fff", accent: "#3fd18f" })}</div>
<h3 class="w-head">Kasi,<br>let’s move.</h3>
<svg class="route" viewBox="0 0 390 580" width="390" height="580" aria-hidden="true"><path d="M322 232H350L376 258V372L352 396"/><circle cx="376" cy="314" r="6"/><circle class="end" cx="352" cy="396" r="7"/><path d="M60 262L14 308V392L42 420"/><circle cx="14" cy="350" r="6"/><circle class="end" cx="60" cy="262" r="7"/></svg>
<span class="pill p1">${I("storefront-outline", 16)}From the shops</span><span class="pill p2">${I("location-outline", 16)}To your gate</span>
${slot(1, "s-rider")}</div>
<div class="w-form"><h4>Rides, food and shopping</h4><p>Leeuwfontein &amp; surrounds</p>
<div class="num"><b>+27</b><span></span><input inputmode="tel" placeholder="Nine digits after +27" aria-label="Mobile number, the nine digits after plus 27" maxlength="11"></div>
<button class="cta">Send me a code <span class="go">${I("arrow-forward", 20)}</span></button><small>One six-digit code by SMS. No password.</small></div>
<div class="keys" aria-hidden="true">${"1 2 3 4 5 6 7 8 9 _ 0 _".split(" ").map((k) => `<span>${k === "_" ? "" : k}</span>`).join("")}</div>
</section>`;

export const tabs = (on = 0) => { const T = [["Home", "home"], ["Stores", "storefront"], ["Events", "ticket"], ["Orders", "bag-handle"], ["Profile", "person"]];
  return `<nav class="tabs" style="--on:${on}" aria-label="Main"><svg class="tabroad" viewBox="0 0 358 66" width="358" height="66" aria-hidden="true"><path d="M42 25H316"/></svg><span class="stop"></span>${T.map(([l, i], n) => `<button class="${n === on ? "on" : ""}">${I(i + "-outline", 22)}<em>${l}</em></button>`).join("")}</nav>`; };

const tile = (n, l) => `<div class="tile">${slot(n, "s-tile")}<b>${l}</b></div>`;
const pop = (id, name, store, price, note) => `<article class="item">${photo(id, "Store’s photo")}<div class="it"><b>${name}</b><span>${store}</span><div class="ir"><strong>${price}</strong><button class="plus" aria-label="Open ${name}">${I("arrow-forward", 20)}</button></div><small>${note}</small></div></article>`;
export const home = () => `<section class="screen home" aria-label="Home"><div class="scroll">
<svg class="hometop" viewBox="0 0 390 330" width="390" height="330" aria-hidden="true">${field(196, 96)}</svg>
${status()}
<header class="h-top">${markOnly(A, { size: 52, attrs: 'role="img" aria-label="Kasi Move"' })}<div><b>Hi Lerato</b><span>${I("location", 13)}Leeuwfontein &amp; surrounds</span></div><button class="round" aria-label="Help">${I("chatbubble-ellipses-outline", 22)}</button><button class="ava" aria-label="Your profile">L</button></header>
<div class="where"><button class="wt">${I("search", 20)}<b>Where to?</b></button><button class="here" aria-label="Use my current location">${I("locate", 24)}</button></div>
<div class="banners"><article class="ban y"><div><small>Hungry?</small><h3>Kasi food,<br>right at<br>your gate</h3><button>Order food</button></div>${slot(2, "s-kota")}</article>
<article class="ban k"><div><small>Group trips</small><h3>Going to<br>an event?</h3><button>See events</button></div>${slot(3, "s-bus")}</article></div>
<div class="dots" aria-hidden="true"><i class="on"></i><i></i></div>
<div class="tiles">${tile(4, "Ride")}${tile(5, "Food")}${tile(6, "Grocery")}${tile(7, "Pharmacy")}${tile(8, "Fashion")}${tile(9, "Hardware")}</div>
<div class="sec"><h4>Popular now</h4><button>All stores</button></div>
<div class="grid">${pop("p1", "Pap &amp; Vleis", "Mama’s Kitchen", "R65.00", "6 orders in the last day")}${pop("p2", "Chakalaka Plate", "Mama’s Kitchen", "R45.00", "4 orders in the last day")}</div>
<p class="basis">${I("information-circle-outline", 14)}Counted from orders near you. Demo numbers.</p>
<div class="sec"><h4>Stores near you</h4><button>See all</button></div>
<div class="shops">${[["Mama’s Kitchen", "Food · R18 delivery"], ["TownSquare Grocery", "Grocery · R15 delivery"], ["Kasi Fashion Hub", "Fashion · R30 delivery"]].map(([n, m]) => `<article class="shop"><div class="awn">${awning(200)}<b>${n}</b></div><span>${m}</span></article>`).join("")}</div>
</div>${tabs(0)}</section>`;

/** A spaza-shop awning: how every store is recognised until it has its own photos. */
export function awning(w, n = 8, h = 30, r = 11) { const s = w / n; return `<svg class="awning" viewBox="0 0 ${w} ${h + r}" width="${w}" height="${h + r}" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<path d="M${(i * s).toFixed(2)} 0H${((i + 1) * s + .3).toFixed(2)}V${h}A${s / 2} ${r} 0 0 1 ${(i * s).toFixed(2)} ${h}Z" fill="${i % 2 ? "#fff" : "#08573D"}"/>`).join("")}</svg>`; }

const prod = (id, name, desc, price, q = 0, kind = "photo") => `<article class="item prod" data-price="${price}" data-q="${q}">${kind === "photo" ? photo(id, "Store’s photo") : `<div class="nophoto">${awning(168, 7, 20, 9)}<span>No photo yet</span></div>`}<div class="it"><b>${name}</b><span class="desc">${desc}</span><div class="ir"><strong>R${price}.00</strong></div></div><span class="step"><button class="minus" aria-label="Remove one ${name}">${I("remove", 20)}</button><output>${q}</output><button class="plus" aria-label="Add ${name}">${I("add", 22)}</button></span></article>`;
/** The phone that moves: the same screens, joined together. Pictures cannot be picked here; it copies the others. */
export function live() {
  const fixed = (h) => h.replace(/<label( class="(?:photo|slot)[^"]*" data-img="[^"]*")[^>]*><input[^>]*>/g, "<div$1>").replace(/<\/label>/g, "</div>");
  const ptr = `<div class="ptr" role="status" aria-label="Refreshing"><svg viewBox="0 0 390 100" width="390" height="100" aria-hidden="true"><path d="M95 78H295" stroke="#0B6B4B" stroke-width="22" stroke-linecap="round"/><path class="lane" d="M99 78H291" stroke="#3FD18F" stroke-width="4" stroke-dasharray="14 10"/></svg><span class="pin-i">${I("location", 38)}</span></div>`;
  const pullable = (h) => h.replace('<div class="scroll">', `<div class="scroll pull">${ptr}<div class="pullbody">`);
  const p = { p1: ["Soft pap with braai beef and gravy", 2], p2: ["Spicy bean relish with rice", 2] };
  let h = fixed(home()).replace(/<nav class="tabs"[\s\S]*<\/nav>/, "").replace("</section>", "</div></section>").replace(/<article class="item"><div class="photo " data-img="(p\d)"/g, (m, id) => m.replace('class="item"', `class="item" data-desc="${p[id][0]}" data-photos="2"`)).replace('<article class="shop">', '<article class="shop" data-store role="button" tabindex="0">');
  const s = fixed(store()).replace(/<article class="item prod"([^>]*)><div class="photo " data-img="(p[125])"/g, '<article class="item prod" data-photos="2"$1><div class="photo " data-img="$2"').replace('<button class="basket">', '<button class="basket">');
  const d = fixed(details()).replace(/<div class="photo big"[\s\S]*?<\/div>/, `<div class="pager"><div class="track"><div class="photo big">${I("camera-outline", 24)}<span>Store’s photo 1</span></div><div class="photo big two">${I("camera-outline", 24)}<span>Store’s photo 2</span></div></div></div>`).replace('aria-label="Basket">', 'aria-label="Basket" data-bag><span class="bag-n" hidden></span>').replace('class="round" aria-label="Basket"', 'class="round bag" aria-label="Basket"').replace("<p>Soft pap with braai beef and gravy.</p>", '<p class="about"></p>');
  const list = [["Mama’s Kitchen", "Food · Open till 20:00 · R18 delivery", 1], ["TownSquare Grocery", "Grocery · Open till 22:00 · R15 delivery"], ["Kasi Fashion Hub", "Fashion · R30 delivery"], ["Pharm24", "Pharmacy · R25 delivery"]];
  const plain = (t, x) => `<section class="screen tabpage plain" hidden aria-label="${t}"><div class="scroll">${status()}<h3>${t}</h3>${x}</div></section>`;
  const same = (t) => plain(t, `<p class="item same">This tab keeps today’s design in these samples. It is here to show the move.</p>`);
  return `<div class="base">${pullable(h).replace('class="screen home"', 'class="screen home tabpage"')}${plain("Stores", list.map(([n, m, o]) => `<article class="row-shop"${o ? ' data-store role="button" tabindex="0"' : ""}><div class="awn">${awning(350, 14, 26, 11)}<b>${n}</b></div><span>${m}</span></article>`).join(""))}${same("Events")}${same("Orders")}${same("Profile")}${tabs(0)}</div>
${pullable(s).replace('<section class="screen store"', '<section hidden class="screen store"').replace('</div><button class="basket">', '</div></div><button class="basket">')}<div class="scrim"></div>${d.replace('<section class="screen details"', '<section hidden class="screen details"')}`;
}
export const store = () => `<section class="screen store" aria-label="A store and its products"><div class="scroll">
<div class="front"><div class="big-awn">${awning(390, 10, 84, 20)}</div>${status("dark")}
<button class="round back" aria-label="Back">${I("chevron-back", 22)}</button>
<div class="sign"><h3>Mama’s<br>Kitchen</h3><p>Home-cooked African meals delivered fresh to your door.</p>
<ul><li>${I("time-outline", 16)}<b>Open</b> till 20:00</li><li>${I("bicycle-outline", 17)}From <b>R18</b></li><li>${I("bag-outline", 16)}Minimum <b>R50</b></li></ul></div></div>
<div class="cats"><button class="on">All</button><button>Food</button><button>Sides &amp; Drinks</button></div>
<div class="grid">${prod("p1", "Pap &amp; Vleis", "Soft pap with braai beef and gravy", 65)}${prod("p2", "Chakalaka Plate", "Spicy bean relish with rice", 45, 2)}${prod("p3", "Mogodu (Tripe)", "Traditional slow-cooked tripe", 70, 0, "none")}${prod("p4", "Walkie Talkies", "Grilled chicken feet &amp; heads", 35)}${prod("p5", "Mageu", "Non-alcoholic fermented drink, 1L", 22)}${prod("p6", "Amasi (Sour Milk)", "Traditional fermented milk, 500ml", 18)}</div>
</div><button class="basket"><span class="n">2</span><span class="bt">View basket<small></small></span><b></b></button></section>`;

export const details = () => `<section class="screen details" aria-label="Product details"><div class="scroll">
<div class="d-hero">${photo("p1", "Mama’s Kitchen’s own photo of this plate, edge to edge", "big")}<svg viewBox="0 0 390 510" width="390" height="510" aria-hidden="true"><path d="M0 416Q195 520 390 416V511H0Z" fill="#fff"/><path d="M-24 403Q195 524 414 403" fill="none" stroke="#0B6B4B" stroke-width="16"/><path d="M-24 403Q195 524 414 403" fill="none" stroke="#3FD18F" stroke-width="4"/></svg>${status()}
<div class="d-bar"><button class="round" aria-label="Back">${I("chevron-back", 22)}</button><button class="round" aria-label="Basket">${I("bag-handle-outline", 21)}</button></div></div>
<div class="d-body"><div class="dots" aria-label="Photo 1 of 2"><i class="on"></i><i></i></div>
<div class="d-title"><h3>Pap &amp; Vleis</h3><strong>R65.00</strong></div>
<ul class="facts"><li>${I("storefront-outline", 17)}Mama’s Kitchen</li><li>${I("time-outline", 17)}Open until 20:00</li></ul>
<h4>About this meal</h4><p>Soft pap with braai beef and gravy.</p><hr>
<dl><div><dt>Delivery for <span class="dq">2 items</span></dt><dd class="fee"></dd></div><div class="tot"><dt>To pay in cash</dt><dd class="sum"></dd></div></dl></div>
</div><div class="d-foot"><span class="step wide" data-q="2"><button class="minus" aria-label="One less">${I("remove", 22)}</button><output>2</output><button class="plus" aria-label="One more">${I("add", 22)}</button></span><button class="cta add">Add to basket</button></div></section>`;
