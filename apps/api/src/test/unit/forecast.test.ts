import { describe, expect, it } from "@jest/globals";
import { addDays, forecastDemand, projectShare, type DailyCount, type Forecast } from "@ride/db/forecast";

/** The owner's demand forecast (docs/ai/demand-forecast.md). Every series here is made up. */

const START = "2026-06-01"; // a Monday

/** A repeatable draw, so a failure can be run again. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
/** A Poisson count (Knuth), what daily requests look like. */
function poisson(mean: number, r: () => number) {
  const limit = Math.exp(-mean);
  let k = 0;
  for (let p = r(); p > limit; p *= r()) k++;
  return k;
}
const series = (days: number, mean: (i: number, day: string) => number, seed = 7): DailyCount[] => {
  const r = random(seed);
  return Array.from({ length: days }, (_, i) => ({ day: addDays(START, i), count: poisson(mean(i, addDays(START, i)), r) }));
};
const WEEK = [20, 18, 20, 22, 40, 45, 25];
const weekly = (i: number) => WEEK[i % 7]!;
const ready = (h: DailyCount[]) => {
  const f = forecastDemand(h);
  if (!f.ready) throw new Error(`not ready: ${f.reason}`);
  return f;
};

describe("when it refuses", () => {
  it("under eight full weeks, and says how many there are", () => {
    expect(forecastDemand(series(55, weekly))).toMatchObject({ ready: false, reason: "weeks", weeks: 7 });
    expect(forecastDemand([])).toEqual({ ready: false, reason: "weeks", weeks: 0, perDay: 0 });
    expect(forecastDemand(series(56, weekly)).ready).toBe(true);
  });

  it("under one request a day", () => {
    const quiet = series(84, () => 0).map((d, i) => ({ ...d, count: i % 3 === 0 ? 1 : 0 }));
    expect(forecastDemand(quiet)).toMatchObject({ ready: false, reason: "volume" });
  });
});

describe("the model against the simple rule", () => {
  it("is used when it misses by less on days it had not seen", () => {
    const f = ready(series(140, weekly));
    expect(f.method).toBe("model");
    expect(f.modelMiss).toBeLessThan(f.ruleMiss);
    expect(f.tests).toHaveLength(8);
    // Friday to Sunday against Monday: the pattern put into the series comes back out.
    expect(f.days).toHaveLength(14);
    expect(f.days[0]!.day).toBe(addDays(START, 140));
    f.days.forEach((d, i) => expect(Math.abs(d.expected - weekly(140 + i))).toBeLessThan(8));
  });

  it("gives way when the simple rule does better, and shows the rule's figures", () => {
    // Each weekday holds its level, then jumps to a new pattern: last week knows, the regression lags.
    const h = series(112, () => 0).map((d, i) => ({ ...d, count: Math.floor(i / 28) % 2 ? WEEK[(i + 3) % 7]! * 3 : WEEK[i % 7]! }));
    const f = ready(h);
    expect(f.method).toBe("rule");
    expect(f.ruleMiss).toBeLessThanOrEqual(f.modelMiss);
    expect(f.days.map((d) => d.expected)).toEqual([...h.slice(-7), ...h.slice(-7)].map((d) => d.count));
  });

  it("is judged only on days after the ones it learnt from", () => {
    const h = series(98, weekly);
    const before = ready(h);
    // Changing the last day may change the last test's score, never an earlier one's.
    const changed = ready([...h.slice(0, -1), { ...h[97]!, count: 400 }]);
    expect(changed.tests.slice(0, -1)).toEqual(before.tests.slice(0, -1));
    expect(changed.tests.at(-1)).not.toEqual(before.tests.at(-1));
  });
});

describe("its range", () => {
  it("holds about eight in ten of the days that then happened", () => {
    let inside = 0;
    let days = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const full = series(154, weekly, seed * 101);
      const f = ready(full.slice(0, 140));
      f.days.forEach((d, i) => {
        const actual = full[140 + i]!.count;
        expect(d.low).toBeLessThanOrEqual(d.expected);
        expect(d.high).toBeGreaterThanOrEqual(d.expected);
        if (actual >= d.low && actual <= d.high) inside += 1;
        days += 1;
      });
    }
    expect(inside / days).toBeGreaterThan(0.72);
    expect(inside / days).toBeLessThan(0.9);
  });

  it("stays finite after a run of days with no requests at all", () => {
    const f = ready(series(140, (i) => (i > 125 ? 0 : 6)));
    for (const d of f.days) for (const v of [d.expected, d.low, d.high]) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });
});

describe("our share, replayed", () => {
  const f = (): Forecast => ready(series(140, weekly));

  it("is a range around the forecast's requests times what a request brought us", () => {
    const forecast = f();
    const requests = forecast.days.reduce((s, d) => s + d.expected, 0);
    const share = projectShare(forecast, [10, 10, 10])!;
    expect(share.low).toBeLessThan(share.middle);
    expect(share.middle).toBeLessThan(share.high);
    expect(Math.abs(share.middle - requests * 10) / (requests * 10)).toBeLessThan(0.1);
  });

  it("is the same every time for the same data, and nothing without a past week", () => {
    const forecast = f();
    expect(projectShare(forecast, [8, 12])).toEqual(projectShare(forecast, [8, 12]));
    expect(projectShare(forecast, [])).toBeNull();
  });
});
