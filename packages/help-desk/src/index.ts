export { tokenize, stem } from "./text";
export {
  asksForPerson,
  decide,
  MAX_QUESTION_CHARS,
  MIN_CONFIDENCE,
  type HandoverReason,
  type HelpDecision,
  type HelpDoc,
  type Ranked,
  type Retriever,
} from "./retriever";
export { Bm25Retriever, BM25_B, BM25_K1 } from "./bm25";
export {
  cosine,
  documentText,
  helpRetrieverConfig,
  VertexEmbeddingRetriever,
  vertexEmbedder,
  type Embedder,
  type EmbedTask,
  type HelpRetrieverConfig,
  type VertexHelpConfig,
} from "./vertex";

/** Which audiences a signed-in role reads: its own and BOTH. */
export function audiencesFor(role: string): ("CUSTOMER" | "OPERATOR" | "BOTH")[] {
  if (role === "CUSTOMER") return ["CUSTOMER", "BOTH"];
  if (role === "DRIVER" || role === "RIDER") return ["OPERATOR", "BOTH"];
  return [];
}
