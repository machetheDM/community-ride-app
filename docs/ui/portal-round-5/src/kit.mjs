import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { orders, fig } from "./data.mjs";
const icons = join(dirname(createRequire(import.meta.url).resolve("lucide-react/package.json")), "dist/esm/icons");
const cache = {};
/** A lucide icon (ISC licence, already the portal's icon set), as inline SVG. */
export function icon(name, size = 18, width = 1.9) {
  cache[name] ??= (() => {
    const text = readFileSync(join(icons, `${name}.mjs`), "utf8");
    const node = new Function(`return ${text.match(/node: (\[[\s\S]*\])\s*\}\s*;?\s*__iconData/)[1]}`)();
    return node.map(([t, a]) => `<${t} ${Object.entries(a).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  })();
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${cache[name]}</svg>`;
}
export const rand = (n, cents) => `R ${Math.abs(n).toFixed(cents ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;
export const photo = (p) => `../../../../packages/db/prisma/demo-photos/${p}.jpg`;
export const look = (p) => `../../../../apps/customer-app/assets/images/look/${p}.png`;
/** The K route without its ground (docs/ui/kasi-move/new-look/logo-a.svg). `ring` is what shows through the home. */
export const kmark = (size, stem = "#fff", ground = "#06281D") => `<svg width="${size}" height="${size}" viewBox="180 110 720 850"><path d="M288 200V824" stroke="${stem}" stroke-width="112" stroke-linecap="round"/><path d="M288 680L448 520" stroke="${stem}" stroke-width="112"/><path d="M744,816L448,520L560 408" fill="none" stroke="${ground}" stroke-width="152" stroke-linecap="round" stroke-linejoin="round"/><path d="M744,816L448,520L560 408" fill="none" stroke="#3FD18F" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/><path d="M744,816L448,520L560 408" fill="none" stroke="#08573D" stroke-width="16"/><circle cx="744" cy="816" r="34" fill="#06281D"/><circle cx="744" cy="816" r="15" fill="#fff"/><path d="M532 436V288A148 148 0 1 1 680 436Z" fill="#3FD18F"/><circle cx="680" cy="288" r="110" fill="#06281D"/><path d="M680 230.6L748 298.6H734V344H626V298.6H612Z" fill="#fff"/><path d="M660 349V293H700V349Z" fill="#F5C400"/></svg>`;
export const awning = (n = 12, h = 26, a = "#08573D", b = "#fff") => `<svg class="awn" width="100%" height="${h}" viewBox="0 0 ${n * 24} ${h}" preserveAspectRatio="none">${Array.from({ length: n }, (_, i) => `<path d="M${i * 24} 0H${i * 24 + 24.3}V${h - 9}A12 9 0 0 1 ${i * 24} ${h - 9}Z" fill="${i % 2 ? b : a}"/>`).join("")}</svg>`;
/** Goods sold so far today against yesterday, running total by the hour. */
export function runChart(w, h, { line, faint, label, grid, fill }) {
  const top = 2400, x = (i) => 8 + (i / 6) * (w - 70), y = (v) => h - 26 - (v / top) * (h - 44);
  const path = (r) => r.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const end = fig.run.at(-1), endB = fig.runBefore.at(-1);
  return `<svg class="chart" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Goods sold so far today and by the same time yesterday">
  ${[0, 1200, 2400].map((v) => `<path d="M8 ${y(v)}H${w - 62}" stroke="${grid}"/><text x="${w - 54}" y="${y(v) + 4}" fill="${label}">${rand(v)}</text>`).join("")}
  <path d="${path(fig.run)}L${x(6)} ${y(0)}L${x(0)} ${y(0)}Z" fill="${fill}"/>
  <path d="${path(fig.runBefore)}" fill="none" stroke="${faint}" stroke-width="2" stroke-dasharray="3 5" stroke-linecap="round"/>
  <path d="${path(fig.run)}" fill="none" stroke="${line}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${x(6)}" cy="${y(endB)}" r="4" fill="${faint}"/><circle cx="${x(6)}" cy="${y(end)}" r="7" fill="${line}"/><circle cx="${x(6)}" cy="${y(end)}" r="13" fill="${line}" opacity=".25"/>
  <text x="${x(6) - 18}" y="${y(end) - 4}" text-anchor="end" fill="${line}" style="font-weight:700">Today</text><text x="${x(6) - 6}" y="${y(endB) + 36}" text-anchor="end" fill="${label}">Yesterday</text>
  ${["07:00", "", "09:00", "", "11:00", "", "Now"].map((t, i) => (t ? `<text x="${x(i)}" y="${h - 4}" text-anchor="${i ? "middle" : "start"}" fill="${label}">${t}</text>` : "")).join("")}</svg>`;
}
/** Goods per day, 14 days. HTML columns, as the portal's ColumnChart draws them. */
export function dayColumns(h, { every = 1 } = {}) {
  const top = 3000;
  const peak = Math.max(...fig.days.map((d) => d.goods));
  return `<div class="cols" style="height:${h}px">${[3000, 2000, 1000, 0].map((v) => `<i class="gl" style="bottom:${(v / top) * 100}%"><b>${rand(v)}</b></i>`).join("")}<div class="bars">${fig.days.map((d, i) => `<span class="${i === 13 ? "now" : ""}">${d.goods === peak || i === 13 ? `<em>${rand(d.goods)}</em>` : ""}<u style="height:${(d.goods / top) * 100}%"></u></span>`).join("")}</div></div>
  <div class="xs">${fig.days.map((d, i) => `<span class="${i === 13 ? "now" : ""}">${(13 - i) % every ? "" : i === 13 ? "Today" : `${d.day} Dec`}</span>`).join("")}</div>`;
}
export const hourBars = () => `<div class="hb">${fig.perHour.map(([h, n]) => `<span><u style="height:${(n / 8) * 100}%"></u></span>`).join("")}</div>`;
export const STATUS = { PENDING: "New", CONFIRMED: "Accepted", PREPARING: "Preparing" };
const ACTIONS = { PENDING: [["Accept", "check", "main"], ["Reject", "x", "no"]], CONFIRMED: [["Start preparing", "chef-hat", "main"]], PREPARING: [["Ready for pickup", "package-check", "main"]] };
export const actions = (o, row) => (ACTIONS[o.status] ? `<div class="acts">${ACTIONS[o.status].map(([t, i, k]) => `<button class="btn ${k}">${icon(i, 16, 2.2)}${t}</button>`).join("")}</div>` : row ? "" : `<p class="idle">${o.status === "READY" ? "Waiting for a rider to collect it" : "With the rider"}</p>`);
/** Before Ready, a wait past twice the store's usual time to ready is marked. */
export const slow = (o) => o.wait > fig.ready * 2 && STATUS[o.status];
export const thumb = (o) => (o.items[0].photo ? `<img class="th" src="${photo(o.items[0].photo)}">` : `<span class="th none">${icon("image-off", 17)}</span>`);
export const list = (o) => o.items.map((i) => `${i.q}× ${i.name}`).join(", ");
/** One order on the board; each direction dresses it with its own stylesheet. */
export const card = (o) => `<article class="ord ${o.status.toLowerCase()} ${slow(o) ? "slow" : ""}">
<header>${thumb(o)}<div><h3>${o.name}</h3><p>${o.store}</p></div><time>${slow(o) ? icon("clock-alert", 14, 2.2) : ""}${o.wait} min</time></header>
${o.status === "CONFIRMED" ? `<span class="tag">Accepted, not started</span>` : ""}
<ul>${o.items.map((i) => `<li><b>${i.q}×</b>${i.name}</li>`).join("")}</ul>${o.note ? `<p class="note">“${o.note}”</p>` : ""}
<p class="adr">${icon("map-pin", 13)}${o.address}</p><footer><span>Goods</span><b>${rand(o.goods, true)}</b></footer>${actions(o)}</article>`;
export const NAV = [["Overview", "layout-dashboard"], ["Orders", "shopping-bag"], ["My Store", "store"], ["Products", "package"], ["Pharmacy orders", "pill"]];
export const toggle = (on) => `<span class="tg ${on ? "on" : ""}"><i></i></span>`;
export const page = (cls, css, body) => `<!DOCTYPE html><html><meta charset="utf-8"><link rel="stylesheet" href="base.css"><link rel="stylesheet" href="${css}"><body class="${cls}">${body}</body></html>`;
export { orders };
