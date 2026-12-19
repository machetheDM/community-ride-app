import type { HelpDoc, Ranked, Retriever } from "./retriever";

/**
 * A Vertex AI embedding retriever (ADR 0013): CONFIGURED, never run. There is no GCP
 * project, so no embedding has been made and no number about it exists. It sits
 * behind the same `Retriever` interface as BM25 so the evaluation can score both on
 * the same questions once a live run is possible.
 *
 * It still never writes an answer: it only ranks the approved articles, like BM25.
 * Confidence is the cosine similarity, which is on a different scale from BM25's
 * coverage, so it has no default threshold: `HELP_VERTEX_MIN_CONFIDENCE` must be set
 * from a live evaluation, and until it is, the configuration is refused.
 *
 * The region has no default either. It decides where a person's question is
 * processed (POPIA s72), the same rule as the poster reader's region.
 */

export type EmbedTask = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";
export type Embedder = (texts: string[], task: EmbedTask) => Promise<number[][]>;

export interface VertexHelpConfig {
  project: string;
  region: string;
  model: string;
  minConfidence: number;
}

export type HelpRetrieverConfig = { kind: "bm25" } | ({ kind: "vertex" } & VertexHelpConfig);

/**
 * Which retriever the API uses. BM25 unless `HELP_RETRIEVER=vertex`, and then only
 * with every Vertex setting present: a half-set configuration is an error, never a
 * silent fall back to something the operator did not choose.
 */
export function helpRetrieverConfig(env: Record<string, string | undefined>): HelpRetrieverConfig {
  const kind = (env.HELP_RETRIEVER ?? "bm25").trim().toLowerCase();
  if (kind === "bm25" || kind === "") return { kind: "bm25" };
  if (kind !== "vertex") throw new Error(`HELP_RETRIEVER must be bm25 or vertex, not "${kind}"`);
  const project = env.HELP_VERTEX_PROJECT?.trim();
  const region = env.HELP_VERTEX_REGION?.trim();
  const min = Number(env.HELP_VERTEX_MIN_CONFIDENCE);
  const missing = [
    !project && "HELP_VERTEX_PROJECT",
    !region && "HELP_VERTEX_REGION",
    !(min > 0 && min < 1) && "HELP_VERTEX_MIN_CONFIDENCE (between 0 and 1, from a live evaluation)",
  ].filter(Boolean);
  if (missing.length) throw new Error(`HELP_RETRIEVER=vertex needs ${missing.join(", ")}`);
  return {
    kind: "vertex",
    project: project as string,
    region: region as string,
    model: env.HELP_VERTEX_MODEL?.trim() || "text-embedding-005",
    minConfidence: min,
  };
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}

/** The text an article is embedded as: what it is about, how people ask, and what it says. */
export function documentText(doc: HelpDoc): string {
  return [doc.title, ...doc.examples, doc.body].join("\n");
}

export class VertexEmbeddingRetriever implements Retriever {
  readonly name = "vertex-embedding";
  private vectors: Promise<number[][]> | null = null;

  constructor(
    private readonly docs: HelpDoc[],
    private readonly embed: Embedder
  ) {}

  async rank(question: string, k = 3): Promise<Ranked[]> {
    if (this.docs.length === 0 || !question.trim()) return [];
    this.vectors ??= this.embed(this.docs.map(documentText), "RETRIEVAL_DOCUMENT");
    const [docVectors, [query]] = await Promise.all([this.vectors, this.embed([question], "RETRIEVAL_QUERY")]);
    return this.docs
      .map((doc, i) => {
        const similarity = cosine(query, docVectors[i] ?? []);
        return { doc, score: similarity, confidence: Math.max(0, similarity) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

/**
 * Calls Vertex AI's text embedding endpoint. `accessToken` comes from Application
 * Default Credentials in the caller (no key file, threat model PU-2). Not run: no
 * GCP project exists.
 */
export function vertexEmbedder(config: VertexHelpConfig, accessToken: () => Promise<string>, fetchFn: typeof fetch = fetch): Embedder {
  const url =
    `https://${config.region}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(config.project)}` +
    `/locations/${config.region}/publishers/google/models/${encodeURIComponent(config.model)}:predict`;
  return async (texts, task) => {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ instances: texts.map((content) => ({ content, task_type: task })) }),
    });
    if (!res.ok) throw new Error(`Vertex AI embeddings answered ${res.status}`);
    const json = (await res.json()) as { predictions?: { embeddings?: { values?: number[] } }[] };
    const vectors = (json.predictions ?? []).map((p) => p.embeddings?.values ?? []);
    if (vectors.length !== texts.length) throw new Error("Vertex AI returned a different number of embeddings");
    return vectors;
  };
}
