/**
 * OpenTelemetry for the server apps, exported to Cloud Trace when switched on
 * (docs/PLAN.md Phase 5, PRACTICES SEC-4).
 *
 * Spans go over standard OTLP to Google's Telemetry API
 * (https://telemetry.googleapis.com), the route Google now recommends. Its own
 * Cloud Trace exporter package is deprecated and is archived after 30 October
 * 2026 (GoogleCloudPlatform/opentelemetry-operations-js, MIGRATION.md), so it is
 * not used. The runtime account needs `roles/telemetry.tracesWriter`
 * (infra/gcp/iam.tf).
 *
 * Off unless CLOUD_TRACE_ENABLED is "true" and GOOGLE_CLOUD_PROJECT names a
 * project. Both are set only on Cloud Run (infra/gcp/cloudrun.tf). Locally and in
 * tests neither is set, so no provider is registered, the exporter module is
 * never imported, and every span (Next's own, and the poster reader's
 * `poster.read`) stays the no-op it was. Nothing here reaches the network unless
 * it is on.
 *
 * Status: CONFIGURED. It has never run against a real project.
 */
import { trace } from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  type SpanExporter,
} from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

export type TracingConfig =
  | { enabled: false; reason: string }
  | { enabled: true; project: string; sampleRatio: number };

/** A GCP project id: 6 to 30 characters, lowercase letters, digits and hyphens. */
const PROJECT = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

/** Used when CLOUD_TRACE_SAMPLE_RATIO is unset. Terraform always sets it. */
export const DEFAULT_SAMPLE_RATIO = 0.1;

export function tracingConfig(env: Record<string, string | undefined> = process.env): TracingConfig {
  if (env.CLOUD_TRACE_ENABLED !== "true") return { enabled: false, reason: "Cloud Trace is switched off" };
  const project = env.GOOGLE_CLOUD_PROJECT?.trim() ?? "";
  if (!PROJECT.test(project)) return { enabled: false, reason: "Cloud Trace is on, but GOOGLE_CLOUD_PROJECT is not set" };
  const raw = env.CLOUD_TRACE_SAMPLE_RATIO?.trim();
  const sampleRatio = raw ? Number(raw) : DEFAULT_SAMPLE_RATIO;
  if (!Number.isFinite(sampleRatio) || sampleRatio < 0 || sampleRatio > 1) {
    return { enabled: false, reason: "Cloud Trace is on, but CLOUD_TRACE_SAMPLE_RATIO is not a fraction between 0 and 1" };
  }
  return { enabled: true, project, sampleRatio };
}

export interface StartOptions {
  env?: Record<string, string | undefined>;
  /** Replaces the Cloud Trace exporter. Tests pass an in-memory one. */
  createExporter?: (project: string) => SpanExporter | Promise<SpanExporter>;
}

let started: NodeTracerProvider | null = null;

/**
 * Registers the global tracer provider when tracing is on. Returns it, or null
 * when tracing is off or its exporter could not be made. Calling it twice
 * returns the first provider.
 */
export async function startTracing(serviceName: string, options: StartOptions = {}): Promise<NodeTracerProvider | null> {
  if (started) return started;
  const config = tracingConfig(options.env ?? process.env);
  if (!config.enabled) return null;

  // Tracing must never stop the app serving: if credentials cannot be loaded,
  // say so once and run untraced.
  let exporter: SpanExporter;
  try {
    exporter = options.createExporter ? await options.createExporter(config.project) : await cloudTraceExporter();
  } catch (error) {
    console.error(`Cloud Trace is on but could not start, so spans are not exported: ${(error as Error).message}`);
    return null;
  }

  const provider = new NodeTracerProvider({
    // gcp.project_id tells the Telemetry API which project the spans belong to.
    resource: resourceFromAttributes({ "service.name": serviceName, "gcp.project_id": config.project }),
    // Follows the caller's decision when a request arrives already sampled;
    // otherwise keeps this share of new traces.
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(config.sampleRatio) }),
    spanProcessors: [new BatchSpanProcessor(exporter)],
  });
  provider.register();
  started = provider;
  return provider;
}

/** For tests: flush, shut down and forget the provider, and clear the global. */
export async function stopTracing(): Promise<void> {
  if (!started) return;
  await started.shutdown();
  started = null;
  trace.disable();
}

/** Google's OTLP endpoint for traces. */
export const TELEMETRY_TRACES_URL = "https://telemetry.googleapis.com/v1/traces";

/**
 * Imported only when tracing is on. Authenticates as the Cloud Run service's own
 * account (Application Default Credentials, so no key exists). Tokens last an
 * hour, so the header is asked for on every export rather than fixed at start.
 */
async function cloudTraceExporter(): Promise<SpanExporter> {
  const [{ OTLPTraceExporter }, { GoogleAuth }] = await Promise.all([
    import("@opentelemetry/exporter-trace-otlp-proto"),
    import("google-auth-library"),
  ]);
  const client = await new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" }).getClient();
  return new OTLPTraceExporter({
    url: TELEMETRY_TRACES_URL,
    headers: async () => Object.fromEntries((await client.getRequestHeaders()).entries()),
  });
}
