/**
 * Next calls register() once when the server starts. Tracing to Cloud Trace is
 * switched on only on Cloud Run (CLOUD_TRACE_ENABLED, set in
 * infra/gcp/cloudrun.tf). Anywhere else this returns before importing anything,
 * so a local run or a test sends nothing anywhere.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.CLOUD_TRACE_ENABLED !== "true") return;
  const { startTracing } = await import("@ride/telemetry");
  await startTracing("community-ride-portal");
}
