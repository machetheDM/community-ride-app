/**
 * promptfoo's provider for the poster reader's live run (docs/PLAN.md 4.6, ADR 0008).
 *
 * It sends each evaluation poster through the reader's own Vertex AI call
 * (src/model.ts: the same system instruction, response schema, temperature,
 * token cap and timeout as production), so what promptfoo scores is what the
 * portal would have received. The prompt text promptfoo shows is a label only.
 *
 * It costs money and needs Google credentials, so it answers with an error
 * rather than calling anything unless POSTER_READER_LIVE=yes and the reader's
 * own switch (src/config.ts) is on. CI never runs it; see README.md.
 *
 * A provider's `config.model` may name a different Gemini model, to compare two
 * side by side; the project, region and prices still come from the settings.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { callCost, readerConfig } from "../../src/config";
import { ModelError, VertexGemini } from "../../src/model";
import { sastToday } from "../../src/reader";
import { loadSet } from "../score";

/** The same rules as src/config.ts and eval/live.ts: plain names only. */
const MODEL_NAME = /^[a-z0-9][a-z0-9.\-_]{1,62}$/;
const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** The parts of promptfoo's provider interface this file uses; promptfoo itself is not a dependency. */
interface ProviderOptions {
  id?: string;
  config?: { model?: string };
}
interface CallContext {
  vars?: Record<string, unknown>;
}
interface ProviderResponse {
  output?: string;
  error?: string;
  cost?: number;
  tokenUsage?: { prompt?: number; completion?: number; total?: number };
  metadata?: Record<string, unknown>;
}

export default class PosterReaderProvider {
  private readonly model: string | undefined;

  constructor(options: ProviderOptions = {}) {
    this.model = options.config?.model;
  }

  id(): string {
    return `poster-reader:${this.model ?? process.env.POSTER_READER_MODEL ?? "unset"}`;
  }

  async callApi(_prompt: string, context?: CallContext): Promise<ProviderResponse> {
    if (process.env.POSTER_READER_LIVE !== "yes") {
      return { error: "A live run calls a paid model once per poster. Set POSTER_READER_LIVE=yes to run it." };
    }
    const config = readerConfig();
    if (!config.enabled) return { error: config.reason };
    if (this.model !== undefined && !MODEL_NAME.test(this.model)) return { error: "config.model is not a plain model name" };

    const id = String(context?.vars?.id ?? "");
    const set = loadSet();
    // The file name comes from our own case list, never from the model or the config.
    if (!SAFE_ID.test(id) || !set.cases.some((c) => c.id === id)) return { error: "Not a case in eval/cases.json" };
    const image = readFileSync(path.join(__dirname, "..", "posters", `${id}.png`));

    try {
      const gemini = new VertexGemini({ ...config, model: this.model ?? config.model });
      // The labels assume the evaluation date as "today", so the model is told the same day.
      const answer = await gemini.answer(image, "image/png", sastToday(new Date(set.evalDate)));
      const prompt = answer.inputTokens ?? undefined;
      const completion = answer.outputTokens ?? undefined;
      const cost = callCost(config.price, answer.inputTokens, answer.outputTokens);
      return {
        output: answer.text,
        tokenUsage: { prompt, completion, total: prompt !== undefined && completion !== undefined ? prompt + completion : undefined },
        ...(cost !== null ? { cost: Number(cost) } : {}),
        metadata: { model: MODEL_NAME.test(answer.model) ? answer.model : "unrecognised-model-name" },
      };
    } catch (error) {
      return { error: error instanceof ModelError ? `${error.kind}: ${error.message}` : "The call failed" };
    }
  }
}
