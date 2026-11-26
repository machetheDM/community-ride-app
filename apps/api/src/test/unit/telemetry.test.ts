/**
 * Tracing is off unless switched on, and when on, spans reach the exporter with
 * the service's name (packages/telemetry). No test here reaches the network: the
 * Cloud Trace exporter is replaced by an in-memory one, and the "off" cases prove
 * it is never even created.
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { trace } from "@opentelemetry/api";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { DEFAULT_SAMPLE_RATIO, startTracing, stopTracing, tracingConfig } from "@ride/telemetry";

const ON = { CLOUD_TRACE_ENABLED: "true", GOOGLE_CLOUD_PROJECT: "community-ride-prod", CLOUD_TRACE_SAMPLE_RATIO: "1" };

afterEach(async () => {
  await stopTracing();
});

describe("tracingConfig", () => {
  it("is off when nothing is set, which is every local run and every test", () => {
    expect(tracingConfig({})).toEqual({ enabled: false, reason: "Cloud Trace is switched off" });
  });

  it("is off for any value but the exact string true", () => {
    for (const value of ["1", "TRUE", "yes", " true"]) {
      expect(tracingConfig({ ...ON, CLOUD_TRACE_ENABLED: value }).enabled).toBe(false);
    }
  });

  it("is off when switched on without a project", () => {
    const config = tracingConfig({ CLOUD_TRACE_ENABLED: "true" });
    expect(config).toEqual({ enabled: false, reason: "Cloud Trace is on, but GOOGLE_CLOUD_PROJECT is not set" });
  });

  it("refuses a sample ratio outside 0 to 1 rather than guessing", () => {
    for (const value of ["2", "-0.1", "half", "NaN"]) {
      expect(tracingConfig({ ...ON, CLOUD_TRACE_SAMPLE_RATIO: value }).enabled).toBe(false);
    }
  });

  it("uses the default ratio when none is given", () => {
    const withoutRatio: Record<string, string | undefined> = { ...ON };
    delete withoutRatio.CLOUD_TRACE_SAMPLE_RATIO;
    expect(tracingConfig(withoutRatio)).toEqual({
      enabled: true,
      project: "community-ride-prod",
      sampleRatio: DEFAULT_SAMPLE_RATIO,
    });
  });
});

describe("startTracing", () => {
  it("registers nothing and creates no exporter when off", async () => {
    const createExporter = jest.fn<(project: string) => InMemorySpanExporter>(() => new InMemorySpanExporter());
    await expect(startTracing("community-ride-api", { env: {}, createExporter })).resolves.toBeNull();
    expect(createExporter).not.toHaveBeenCalled();

    // The global tracer is still the no-op one: a span records nothing.
    const span = trace.getTracer("test").startSpan("nothing");
    expect(span.isRecording()).toBe(false);
    span.end();
  });

  it("sends a finished span, named for its service, to the exporter when on", async () => {
    const exporter = new InMemorySpanExporter();
    const createExporter = jest.fn<(project: string) => InMemorySpanExporter>(() => exporter);
    const provider = await startTracing("community-ride-api", { env: ON, createExporter });

    expect(provider).not.toBeNull();
    expect(createExporter).toHaveBeenCalledWith("community-ride-prod");

    // The poster reader takes its tracer from the global API, as here.
    trace.getTracer("@ride/poster-reader").startActiveSpan("poster.read", (span) => span.end());
    await provider!.forceFlush();

    const spans = exporter.getFinishedSpans();
    expect(spans.map((s) => s.name)).toEqual(["poster.read"]);
    expect(spans[0].resource.attributes["service.name"]).toBe("community-ride-api");
  });

  it("runs untraced, rather than failing to start, when the exporter cannot be made", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const provider = await startTracing("community-ride-api", {
      env: ON,
      createExporter: () => {
        throw new Error("Could not load the default credentials");
      },
    });
    expect(provider).toBeNull();
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(trace.getTracer("test").startSpan("nothing").isRecording()).toBe(false);
    quiet.mockRestore();
  });

  it("samples nothing at a ratio of 0", async () => {
    const exporter = new InMemorySpanExporter();
    const provider = await startTracing("community-ride-api", {
      env: { ...ON, CLOUD_TRACE_SAMPLE_RATIO: "0" },
      createExporter: () => exporter,
    });
    trace.getTracer("test").startSpan("dropped").end();
    await provider!.forceFlush();
    expect(exporter.getFinishedSpans()).toHaveLength(0);
  });
});
