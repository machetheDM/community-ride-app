import { describe, expect, it } from "@jest/globals";
import { SUGGEST_RULE, popularNow, youMightLike, type OrderLine } from "@ride/db/suggest";

/** Backlog R5: "Popular now" (a count) and "You might like" (a rule). Neither is a model. */

const now = new Date("2026-12-18T10:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const line = (orderId: string, productId: string, at: Date, storeId = "s1"): OrderLine => ({ orderId, productId, storeId, createdAt: at });

describe("popular now", () => {
  it("counts distinct orders per item over the last hour and day", () => {
    const lines = [
      ...["o1", "o2", "o3"].map((o) => line(o, "pap", minutesAgo(10))),
      line("o1", "pap", minutesAgo(10)), // the same order twice is still one order
      line("o4", "pap", minutesAgo(300)),
    ];
    expect(popularNow(lines, now).items).toEqual([{ id: "pap", lastHour: 3, lastDay: 4 }]);
  });

  it(`never shows a count under ${SUGGEST_RULE.minShownCount}, so it cannot point at one person's order`, () => {
    const lines = [line("o1", "kota", minutesAgo(5)), line("o2", "kota", minutesAgo(5)), line("o3", "kota", minutesAgo(200))];
    // Three in the day is shown; two in the hour is not.
    expect(popularNow(lines, now).items).toEqual([{ id: "kota", lastHour: null, lastDay: 3 }]);
    expect(popularNow(lines.slice(0, 2), now).items).toEqual([]);
  });

  it("leaves out orders older than a day", () => {
    const lines = ["o1", "o2", "o3"].map((o) => line(o, "vetkoek", minutesAgo(24 * 60 + 1)));
    expect(popularNow(lines, now)).toEqual({ items: [], stores: [] });
  });

  it("ranks the busiest hour first, and counts stores the same way", () => {
    const lines = [
      ...["a1", "a2", "a3"].map((o) => line(o, "chips", minutesAgo(400), "s2")),
      ...["a4", "a5", "a6"].map((o) => line(o, "chips", minutesAgo(500), "s2")),
      ...["b1", "b2", "b3"].map((o) => line(o, "wings", minutesAgo(20))),
    ];
    const result = popularNow(lines, now);
    expect(result.items.map((i) => i.id)).toEqual(["wings", "chips"]);
    expect(result.stores).toEqual([
      { id: "s1", lastHour: 3, lastDay: 3 },
      { id: "s2", lastHour: null, lastDay: 6 },
    ]);
  });
});

describe("you might like", () => {
  const mine = [
    { productId: "pap", quantity: 5 },
    { productId: "kota", quantity: 2 },
    { productId: "pap", quantity: 1 },
  ];

  it("starts with what the customer orders most", () => {
    expect(youMightLike(mine, []).favourites).toEqual(["pap", "kota"]);
  });

  it("adds what others buy in the same order, at least twice", () => {
    const baskets = [["pap", "chakalaka"], ["pap", "chakalaka", "cooldrink"], ["kota", "cooldrink"], ["pap", "salad"]];
    expect(youMightLike(mine, baskets).alsoBought).toEqual([
      { productId: "chakalaka", together: 2 },
      { productId: "cooldrink", together: 2 },
    ]);
  });

  it("ignores baskets with none of the favourites, and never repeats a favourite", () => {
    const baskets = [["chips", "wings"], ["chips", "wings"], ["pap", "kota"], ["pap", "kota"]];
    expect(youMightLike(mine, baskets).alsoBought).toEqual([]);
  });

  it("has nothing to say about a customer with no orders", () => {
    expect(youMightLike([], [["pap", "kota"]])).toEqual({ favourites: [], alsoBought: [] });
  });
});
