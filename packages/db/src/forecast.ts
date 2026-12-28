/**
 * The two-week demand forecast on the owner's analytics page (docs/ai/demand-forecast.md).
 *
 * Poisson regression on the weekday, the days around payday and a slow growth term, fitted on
 * every load from daily counts: a few hundred numbers and nine weights, so it needs no training
 * job and no stored model. Two rules keep it honest (PRACTICES ML-1, ML-2):
 *
 * - **It refuses under eight full weeks**, or under one request a day on average.
 * - **It must beat the simple rule**, "the same as this weekday last week", on days it had not
 *   seen. When it does not, the page shows the simple rule and says so.
 *
 * Pure: no database and no clock.
 */

export const FORECAST_VERSION = "demand-poisson-v1";
export const FORECAST = {
  minWeeks: 8,
  minPerDay: 1,
  /** How far ahead, and how far ahead each test looks. */
  horizonDays: 14,
  /** The shortest history a test may learn from, and how many tests at most. */
  minTrainDays: 28,
  maxTests: 8,
} as const;

const DAY_MS = 86_400_000;

/** Days as "YYYY-MM-DD", South African calendar days. */
export interface DailyCount {
  day: string;
  count: number;
}

const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(toUtc(day) + n * DAY_MS).toISOString().slice(0, 10);

/** Salaries and grants arrive around the end of the month: the 25th to the 1st. */
const isPayday = (day: string) => Number(day.slice(8)) >= 25 || Number(day.slice(8)) === 1;

/** Intercept, six weekdays against Monday, payday, and growth in tens of weeks. */
function features(day: string, origin: string): number[] {
  const weekday = (new Date(toUtc(day)).getUTCDay() + 6) % 7;
  const x = [1, 0, 0, 0, 0, 0, 0, isPayday(day) ? 1 : 0, (toUtc(day) - toUtc(origin)) / DAY_MS / 70];
  if (weekday > 0) x[weekday] = 1;
  return x;
}

/** Pulls each weight towards zero: growth hardest, since it is what runs away over two weeks. */
const RIDGE = [0, 1, 1, 1, 1, 1, 1, 2, 8];

/** Gaussian elimination with pivoting; the ridge keeps the matrix invertible. */
function solve(a: number[][], b: number[]): number[] {
  const m = a.map((row, i) => [...row, b[i] as number]);
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    [m[c], m[p]] = [m[p]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Penalised Poisson regression by iteratively reweighted least squares. */
function fit(history: DailyCount[], origin: string): number[] {
  const X = history.map((d) => features(d.day, origin));
  const y = history.map((d) => d.count);
  const mean = y.reduce((s, v) => s + v, 0) / y.length;
  let w = RIDGE.map((_, i) => (i === 0 ? Math.log(Math.max(mean, 0.1)) : 0));
  for (let step = 0; step < 25; step++) {
    const A = RIDGE.map((r, i) => RIDGE.map((_, j) => (i === j ? r : 0)));
    const b = RIDGE.map(() => 0);
    X.forEach((x, n) => {
      const eta = Math.min(12, x.reduce((s, v, i) => s + v * w[i]!, 0));
      const mu = Math.max(Math.exp(eta), 1e-6);
      const z = eta + (y[n]! - mu) / mu;
      x.forEach((xi, i) => {
        if (xi === 0) return;
        b[i]! += xi * mu * z;
        x.forEach((xj, j) => (A[i]![j]! += xi * xj * mu));
      });
    });
    const next = solve(A, b);
    const moved = Math.max(...next.map((v, i) => Math.abs(v - w[i]!)));
    w = next;
    if (moved < 1e-7) break;
  }
  return w;
}

function modelAhead(history: DailyCount[], days: number): number[] {
  const last = history[history.length - 1]!.day;
  const w = fit(history, last);
  return Array.from({ length: days }, (_, i) => Math.exp(Math.min(12, features(addDays(last, i + 1), last).reduce((s, v, k) => s + v * w[k]!, 0))));
}

/** "The same as this weekday last week", for as many weeks as asked. */
function ruleAhead(history: DailyCount[], days: number): number[] {
  const week = history.slice(-7);
  return Array.from({ length: days }, (_, i) => week[i % 7]!.count);
}

export interface ForecastTest {
  /** The first day it had to predict. */
  from: string;
  /** Average miss a day, in requests. */
  modelMiss: number;
  ruleMiss: number;
}

export interface Forecast {
  ready: true;
  method: "model" | "rule";
  days: { day: string; expected: number; low: number; high: number }[];
  modelMiss: number;
  ruleMiss: number;
  tests: ForecastTest[];
  /** Per test, the scaled misses of the method shown: what `projectShare` replays. */
  misses: number[][];
}

export interface ForecastNotReady {
  ready: false;
  reason: "weeks" | "volume";
  weeks: number;
  perDay: number;
}

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

export function quantile(values: number[], q: number): number {
  const v = [...values].sort((a, b) => a - b);
  const at = (v.length - 1) * q;
  const low = Math.floor(at);
  return v[low]! + (v[Math.min(low + 1, v.length - 1)]! - v[low]!) * (at - low);
}

/** `history`: every full day without a gap, oldest first, up to and including yesterday. */
export function forecastDemand(history: DailyCount[]): Forecast | ForecastNotReady {
  const weeks = Math.floor(history.length / 7);
  const perDay = history.length ? mean(history.map((d) => d.count)) : 0;
  if (weeks < FORECAST.minWeeks) return { ready: false, reason: "weeks", weeks, perDay };
  if (perDay < FORECAST.minPerDay) return { ready: false, reason: "volume", weeks, perDay };

  const h = FORECAST.horizonDays;
  const tests: ForecastTest[] = [];
  const misses = { model: [] as number[][], rule: [] as number[][] };
  for (let back = FORECAST.maxTests - 1; back >= 0; back--) {
    const cut = history.length - h - back * 7;
    if (cut < FORECAST.minTrainDays) continue;
    const seen = history.slice(0, cut);
    const actual = history.slice(cut, cut + h).map((d) => d.count);
    const ahead = { model: modelAhead(seen, h), rule: ruleAhead(seen, h) };
    const miss = (p: number[]) => mean(p.map((v, i) => Math.abs(v - actual[i]!)));
    tests.push({ from: history[cut]!.day, modelMiss: miss(ahead.model), ruleMiss: miss(ahead.rule) });
    // A count's spread grows with its square root, so a miss is kept on that scale.
    for (const m of ["model", "rule"] as const) misses[m].push(ahead[m].map((p, i) => (actual[i]! - p) / Math.sqrt(Math.max(p, 1))));
  }
  const modelMiss = mean(tests.map((t) => t.modelMiss));
  const ruleMiss = mean(tests.map((t) => t.ruleMiss));
  const method = modelMiss < ruleMiss ? "model" : "rule";
  const expected = method === "model" ? modelAhead(history, h) : ruleAhead(history, h);
  const all = misses[method].flat();
  const [low, high] = [Math.min(0, quantile(all, 0.1)), Math.max(0, quantile(all, 0.9))];
  const last = history[history.length - 1]!.day;
  return {
    ready: true,
    method,
    days: expected.map((e, i) => {
      const spread = Math.sqrt(Math.max(e, 1));
      return { day: addDays(last, i + 1), expected: e, low: Math.max(0, e + low * spread), high: e + high * spread };
    }),
    modelMiss,
    ruleMiss,
    tests,
    misses: misses[method],
  };
}

/** A small seeded generator (mulberry32), so the same data always shows the same range. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SHARE_RUNS = 10_000;

/**
 * Our share over the forecast's two weeks, as a range that eight in ten replays fall inside. Each
 * replay takes the forecast, adds a whole week of misses it made before (so a slow week stays a
 * slow week), and what a request brought us in one of the past weeks (`sharePerRequest`).
 */
export function projectShare(forecast: Forecast, sharePerRequest: number[], runs = SHARE_RUNS): { low: number; middle: number; high: number } | null {
  if (sharePerRequest.length === 0) return null;
  const random = seeded(20261228);
  const pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)]!;
  const totals: number[] = [];
  for (let run = 0; run < runs; run++) {
    let total = 0;
    for (const start of [0, 7]) {
      const missed = pick(forecast.misses);
      let requests = 0;
      for (let d = start; d < start + 7; d++) {
        const e = forecast.days[d]!.expected;
        requests += Math.max(0, e + missed[d]! * Math.sqrt(Math.max(e, 1)));
      }
      total += requests * pick(sharePerRequest);
    }
    totals.push(total);
  }
  return { low: quantile(totals, 0.1), middle: quantile(totals, 0.5), high: quantile(totals, 0.9) };
}
