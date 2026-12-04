/**
 * One drafted post: ask the model, check the answer, and describe the call
 * (docs/PLAN.md 4.7, ADR 0008; PRACTICES ML-7). The same shape as readPoster:
 * the caller stores `call` whatever happened, in `ModelCall` with feature
 * "post.draft", and shows `result` to an admin, who edits and approves it.
 *
 * Nothing here posts anything. There are no Meta credentials, and the approved
 * text is shown for the admin to copy.
 */
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { callCost } from "./config";
import { ModelError, type PostModel } from "./model";
import { checkPostAnswer, type PostCheckResult } from "./post-check";
import { POST_PROMPT_VERSION, type PostInput } from "./post-fields";
import { sastToday, type CallRecord } from "./reader";

export interface DraftResult {
  call: CallRecord;
  /** Present when the model answered; `ok: false` when the answer was discarded. */
  result: PostCheckResult | null;
  /** For the admin when there is nothing to offer. */
  error: string | null;
}

const tracer = trace.getTracer("@ride/poster-reader");

export async function draftPost(input: {
  model: PostModel;
  event: PostInput;
  now?: Date;
  price?: { inputPerMillion: number; outputPerMillion: number } | null;
  clock?: () => number;
}): Promise<DraftResult> {
  const now = input.now ?? new Date();
  const clock = input.clock ?? (() => performance.now());

  return tracer.startActiveSpan("post.draft", async (span) => {
    span.setAttributes({
      "gen_ai.operation.name": "generate_content",
      "gen_ai.system": "vertex_ai",
      "gen_ai.request.model": input.model.name,
      "ride.prompt.version": POST_PROMPT_VERSION,
    });
    const started = clock();
    const call: CallRecord = {
      feature: "post.draft",
      model: input.model.name,
      promptVersion: POST_PROMPT_VERSION,
      latencyMs: 0,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      outcome: "ERROR",
      errorKind: null,
    };
    try {
      const answer = await input.model.draftPost(input.event, sastToday(now));
      call.latencyMs = Math.round(clock() - started);
      call.model = answer.model;
      call.inputTokens = answer.inputTokens;
      call.outputTokens = answer.outputTokens;
      call.costUsd = callCost(input.price ?? null, answer.inputTokens, answer.outputTokens);
      const result = checkPostAnswer(answer.text, input.event);
      call.outcome = result.ok ? "OK" : "INVALID";
      span.setAttributes({
        "gen_ai.response.model": answer.model,
        ...(answer.inputTokens !== null ? { "gen_ai.usage.input_tokens": answer.inputTokens } : {}),
        ...(answer.outputTokens !== null ? { "gen_ai.usage.output_tokens": answer.outputTokens } : {}),
        "ride.post.outcome": call.outcome,
        "ride.post.set_aside": result.ok ? result.setAside.length : 0,
      });
      const error = !result.ok ? result.reason : result.text === null ? "The draft was set aside; write the post yourself" : null;
      return { call, result, error };
    } catch (error) {
      call.latencyMs = Math.round(clock() - started);
      call.errorKind = error instanceof ModelError ? error.kind : "unexpected";
      span.setStatus({ code: SpanStatusCode.ERROR, message: call.errorKind });
      return { call, result: null, error: error instanceof ModelError ? error.message : "The post could not be drafted" };
    } finally {
      span.end();
    }
  });
}
