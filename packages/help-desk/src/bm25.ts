import { tokenize } from "./text";
import type { HelpDoc, Ranked, Retriever } from "./retriever";

/**
 * Okapi BM25 over the approved articles (ADR 0013): the non-model baseline, WIRED.
 *
 * Each article is one document made of its title (counted twice, since a title says
 * what the article is about), its example questions and its body. The ranking is
 * plain BM25. The confidence, which decides between answering and handing over, is
 * how much of the question's weight the best article covers: the sum of the IDF of
 * the question's terms that appear in it, over the sum for all the question's terms.
 * A term no article contains counts at the highest IDF, so "how do I book a flight"
 * cannot reach the booking article on "book" alone.
 *
 * Built once per set of articles; a few dozen articles index in well under a
 * millisecond, so the API builds it per request from what is approved right now.
 */
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
const TITLE_WEIGHT = 2;

interface Indexed {
  doc: HelpDoc;
  tf: Map<string, number>;
  length: number;
}

export class Bm25Retriever implements Retriever {
  readonly name = "bm25";
  private readonly docs: Indexed[];
  private readonly df = new Map<string, number>();
  private readonly avgLength: number;

  constructor(docs: HelpDoc[]) {
    this.docs = docs.map((doc) => {
      const terms = [
        ...Array.from({ length: TITLE_WEIGHT }, () => tokenize(doc.title)).flat(),
        ...doc.examples.flatMap((e) => tokenize(e)),
        ...tokenize(doc.body),
      ];
      const tf = new Map<string, number>();
      for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
      return { doc, tf, length: terms.length };
    });
    for (const d of this.docs) for (const t of d.tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    this.avgLength = this.docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, this.docs.length);
  }

  /** Inverse document frequency, the BM25+ form that never goes negative. */
  idf(term: string): number {
    const n = this.docs.length;
    const df = this.df.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  rankSync(question: string, k = 3): Ranked[] {
    if (this.docs.length === 0) return [];
    // Each distinct term once: "cash cash cash" asks no more than "cash".
    const terms = [...new Set(tokenize(question))];
    if (terms.length === 0) return [];
    const weights = terms.map((t) => this.idf(t));
    const total = weights.reduce((a, b) => a + b, 0);

    const scored = this.docs.map((d) => {
      let score = 0;
      let covered = 0;
      terms.forEach((t, i) => {
        const f = d.tf.get(t) ?? 0;
        if (f === 0) return;
        covered += weights[i];
        score += (weights[i] * f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + (BM25_B * d.length) / this.avgLength));
      });
      return { doc: d.doc, score, confidence: total > 0 ? covered / total : 0 };
    });
    return scored
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.doc.slug.localeCompare(b.doc.slug))
      .slice(0, k);
  }

  async rank(question: string, k = 3): Promise<Ranked[]> {
    return this.rankSync(question, k);
  }
}
