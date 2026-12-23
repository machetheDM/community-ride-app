/** One made-up day for the demo merchant, 23 December 2026 at 13:40. Every figure on the mock-ups is added up from these rows. */
const P = {
  pap: ["Pap & Vleis", 65, "pap-vleis-1"], chak: ["Chakalaka Plate", 45, "chakalaka-1"], mog: ["Mogodu (Tripe)", 70, "mogodu-1"],
  walk: ["Walkie Talkies", 35, "walkie-talkies-1"], amasi: ["Amasi (Sour Milk)", 18, "amasi-1"], mageu: ["Mageu", 22, "mageu-1"],
  maize: ["ACE Maize Meal 5kg", 55], bread: ["Albany White Bread", 20], eggs: ["Free Range Eggs (12)", 38], oil: ["Sunflower Oil 2L", 48],
  tee: ["SA Graphic Tee", 220], slides: ["Kasi Slides", 150],
};
const K = "Mama's Kitchen", T = "TownSquare Grocery", F = "Kasi Fashion Hub", H = "Pharm24";
const o = (name, store, status, wait, items, address, extra = {}) => {
  const list = items.map(([q, k]) => ({ q, name: P[k][0], price: P[k][1], photo: P[k][2] }));
  return { name, store, status, wait, items: list, goods: list.reduce((s, i) => s + i.q * i.price, 0), address, ...extra };
};
export const orders = [
  o("Kabelo M", K, "PREPARING", 31, [[2, "pap"], [1, "mog"]], "16 Test Street, Fakecity"),
  o("Johannes P", T, "PREPARING", 19, [[1, "maize"], [2, "bread"], [1, "eggs"]], "9 Test Street, Fakecity"),
  o("Lerato C", K, "PREPARING", 12, [[1, "walk"], [2, "pap"]], "5 Demo Lane, Demo Township", { note: "Extra gravy please" }),
  o("Naledi S", K, "CONFIRMED", 8, [[2, "chak"], [2, "mageu"]], "21 Test Street, Fakecity"),
  o("Sipho N", T, "PENDING", 5, [[2, "bread"], [1, "oil"]], "11 Test Street, Fakecity"),
  o("Thandi K", K, "PENDING", 3, [[1, "mog"], [1, "amasi"]], "14 Test Street, Fakecity"),
  o("Mpho D", K, "PENDING", 1, [[3, "walk"]], "2 Demo Lane, Demo Township"),
  o("Busi R", K, "READY", 26, [[1, "pap"], [1, "chak"], [2, "mageu"]], "18 Test Street, Fakecity"),
  o("Andile Z", T, "READY", 17, [[1, "eggs"], [1, "bread"]], "17 Test Street, Fakecity"),
  o("Refilwe T", K, "RIDER", 44, [[2, "walk"], [1, "pap"]], "20 Test Street, Fakecity"),
  o("Pieter V", F, "RIDER", 38, [[1, "tee"]], "19 Test Street, Fakecity"),
];
export const COLUMNS = [
  { title: "New", icon: "bell-ring", key: "new", statuses: ["PENDING"] },
  { title: "Preparing", icon: "chef-hat", key: "prep", statuses: ["CONFIRMED", "PREPARING"] },
  { title: "Ready", icon: "package-check", key: "ready", statuses: ["READY"] },
  { title: "With a rider", icon: "bike", key: "rider", statuses: ["RIDER"] },
].map((c) => { const cards = orders.filter((x) => c.statuses.includes(x.status)); return { ...c, cards, goods: cards.reduce((s, x) => s + x.goods, 0) }; });
export const queue = orders.filter((x) => ["PENDING", "CONFIRMED", "PREPARING"].includes(x.status));

/** Delivered: [hour of delivery, goods, store]. */
const today = [[8, 65, K], [9, 83, T], [9, 130, K], [10, 93, T], [10, 150, F], [10, 100, K], [11, 135, K], [11, 87, K], [11, 220, F], [12, 165, K], [12, 141, T], [12, 200, K], [12, 88, K], [13, 175, K], [13, 113, T], [13, 130, K], [13, 105, K]];
const before = [[8, 45, K], [9, 110, K], [10, 73, T], [10, 130, K], [11, 160, K], [11, 95, T], [12, 220, F], [12, 135, K], [12, 100, K], [13, 145, K], [13, 78, T]];
const sum = (r) => r.reduce((s, x) => s + x[1], 0);
const running = (r) => [7, 8, 9, 10, 11, 12, 13].map((h) => sum(r.filter((x) => x[0] <= h)));
const past = [[1610, 12], [1985, 14], [2240, 15], [1320, 10], [1475, 10], [1720, 12], [1890, 13], [2105, 14], [2460, 17], [2890, 19], [1530, 11], [1780, 12], [2010, 14]];
const days = [...past, [sum(today), today.length]].map(([goods, n], i) => ({ day: 10 + i, goods, n }));
const windowGoods = days.reduce((s, d) => s + d.goods, 0), windowOrders = days.reduce((s, d) => s + d.n, 0);
const perHour = [[8, 2], [9, 3], [10, 4], [11, 5], [12, 8], [13, 7]];
export const fig = {
  sold: sum(today), soldBefore: sum(before), run: running(today), runBefore: running(before), days, windowGoods, windowOrders,
  average: Math.round(windowGoods / windowOrders), perHour, orders: perHour.reduce((s, x) => s + x[1], 0), ordersBefore: 21, ready: 14, delivered: today.length,
};
// Placed today = delivered + on the go + one cancelled.
if (fig.orders !== today.length + orders.length + 1) throw new Error(`orders today ${fig.orders} do not add up`);
export const best = [["pap", 96], ["walk", 71], ["chak", 58], ["bread", 54], ["mageu", 47]].map(([k, sold]) => ({ name: P[k][0], photo: P[k][2], price: P[k][1], sold }));
export const stores = [[K, true, "08:00 to 20:00"], [T, true, "06:00 to 22:00"], [H, true, "00:00 to 23:59"], [F, false, "09:00 to 18:00"]].map(([name, open, hours]) => ({
  name, open, hours, waiting: queue.filter((x) => x.store === name).length, sold: sum(today.filter((x) => x[2] === name)),
}));
