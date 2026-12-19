/**
 * Turning a question into terms the retriever can count (ADR 0013).
 *
 * Deliberately small and readable: lower case, words and numbers only, common words
 * dropped, a light suffix stemmer, and a short list of words people use for the same
 * thing. Every rule here can be read and argued with, which is the point of a
 * non-model baseline: when it answers wrongly, the reason is on this page.
 */

/** Words that carry no meaning for matching. Kept short: "not", "no" and "why" are kept on purpose. */
const STOPWORDS = new Set(
  (
    "a an the and or but if of to in on at by for from with about into over after before " +
    "is are was were be been being am do does did doing have has had having " +
    "i me my mine we us our you your it its this that these those there here " +
    "what which who whom whose when where how can could would should will shall may might must " +
    "please hi hello hey thanks thank ok okay just so too very also still then than " +
    "get got im ive id dont cant wont isnt " +
    // Words that say how someone feels about asking, not what they ask about.
    "need want now like know tell way possible anymore really"
  ).split(" ")
);

/**
 * Words people use for the same thing, mapped to the word the articles use. Only
 * pairs that mean the same in every flow of this app; "driver" and "operator" are
 * the same person here, a scooter rider is too.
 */
const SYNONYMS: Record<string, string> = {
  taxi: "ride",
  cab: "ride",
  lift: "ride",
  trip: "ride",
  trips: "ride",
  driver: "operator",
  drivers: "operator",
  rider: "operator",
  riders: "operator",
  owner: "operator",
  commission: "fee",
  cut: "fee",
  percentage: "fee",
  percent: "fee",
  owe: "owed",
  owing: "owed",
  debt: "owed",
  settle: "pay",
  money: "pay",
  cash: "cash",
  card: "card",
  pin: "code",
  otp: "code",
  password: "code",
  parcel: "delivery",
  package: "delivery",
  courier: "delivery",
  deliver: "delivery",
  delivered: "delivery",
  food: "order",
  groceries: "order",
  shopping: "order",
  shop: "store",
  shops: "store",
  logout: "signout",
  "log-out": "signout",
  seat: "seat",
  seats: "seat",
  ticket: "seat",
  concert: "event",
  festival: "event",
  party: "event",
  complain: "report",
  complaint: "report",
  rude: "report",
  unsafe: "safety",
  danger: "safety",
  dangerous: "safety",
  emergency: "safety",
  police: "safety",
  stolen: "lost",
  privacy: "popia",
  personal: "popia",
  delete: "erase",
  remove: "erase",
  refund: "refund",
  cancelled: "cancel",
  canceled: "cancel",
  cancelling: "cancel",
  canceling: "cancel",
  number: "number",
  plate: "plate",
  registration: "plate",
};

/** Two-word phrases joined before splitting, so "sign out" is one term and not "sign" + "out". */
const PHRASES: [RegExp, string][] = [
  [/\bsign(?:ing|ed)?[\s-]+out\b/g, "signout"],
  [/\blog(?:ging|ged)?[\s-]+out\b/g, "signout"],
  [/\bsign(?:ing|ed)?[\s-]+in\b/g, "signin"],
  [/\blog(?:ging|ged)?[\s-]+in\b/g, "signin"],
  [/\bboarding[\s-]+code\b/g, "boarding code"],
  [/\bcheck[\s-]+in\b/g, "boarding"],
  [/\bno[\s-]+show\b/g, "noshow"],
  [/\bcell\s*phone\b/g, "phone"],
  [/\bcellphone\b/g, "phone"],
];

/** A light English suffix stemmer: enough that "booking", "booked" and "books" meet "book". */
export function stem(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  const rules: [RegExp, string][] = [
    [/ies$/, "y"],
    [/ied$/, "y"],
    [/(ss)es$/, "$1"],
    [/(sh|ch|x|z)es$/, "$1"],
    [/([^s])s$/, "$1"],
    [/ing$/, ""],
    [/ed$/, ""],
    [/ly$/, ""],
  ];
  for (const [pattern, replacement] of rules) {
    if (pattern.test(word)) {
      const out = word.replace(pattern, replacement);
      // Keep at least three letters, and undo a doubled consonant: "stopped" -> "stop".
      if (out.length < 3) return word;
      return /([b-df-hj-np-tv-z])\1$/.test(out) && !/(ll|ss|zz)$/.test(out) ? out.slice(0, -1) : out;
    }
  }
  return word;
}

/** The terms of `text`, in order, repeats kept (BM25 counts them). */
export function tokenize(text: string): string[] {
  let s = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  // "R500" and "R 500" are one amount; "30%" is the number 30.
  s = s.replace(/\br\s?(\d+)/g, "r$1").replace(/(\d+)\s?%/g, "$1");
  for (const [pattern, joined] of PHRASES) s = s.replace(pattern, joined);
  const words = s.replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  const out: string[] = [];
  for (const raw of words) {
    if (STOPWORDS.has(raw)) continue;
    const mapped = SYNONYMS[raw] ?? raw;
    const term = stem(mapped);
    if (term.length < 2 && !/\d/.test(term)) continue;
    out.push(SYNONYMS[term] ?? term);
  }
  return out;
}
