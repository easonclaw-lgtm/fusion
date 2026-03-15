import { describe, expect, it } from "vitest";
import { buildRegistryArtifact, type RegistryArtifact } from "../src/registry/index.js";
import { buildTelemetryInputSourceArtifactFromProbes } from "../src/telemetry-producer/index.js";

function makeRegistry(): RegistryArtifact {
  return buildRegistryArtifact({
    generatedAt: "2026-03-14T12:00:00Z",
    records: [
      {
        source_id: "catalog:nvidia:model-a",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "model-a",
        offering_name: "model-a",
      },
      {
        source_id: "catalog:nvidia:model-b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "model-b",
        offering_name: "model-b",
      },
    ],
  });
}

describe("telemetry producer", () => {
  it("builds fusion.telemetry_input.v1 from successful probe observations", async () => {
    const artifact = await buildTelemetryInputSourceArtifactFromProbes({
      generatedAt: "2026-03-14T12:10:00Z",
      registry: makeRegistry(),
      apiKey: "test-key",
      offeringIds: ["nvidia::nvidia/model-a"],
      fetchImpl: async () =>
        new Response(JSON.stringify({ id: "resp_123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });

    expect(artifact.artifact_type).toBe("fusion.telemetry_input.v1");
    expect(artifact.records).toHaveLength(1);
    expect(artifact.records[0]?.success).toBe(true);
    expect(artifact.records[0]?.timeout).toBe(false);
    expect(artifact.records[0]?.measurement_kind).toBe("single_prompt_chat_completion");
  });

  it("records explicit timeout truth from aborted probes", async () => {
    const artifact = await buildTelemetryInputSourceArtifactFromProbes({
      generatedAt: "2026-03-14T12:10:00Z",
      registry: makeRegistry(),
      apiKey: "test-key",
      offeringIds: ["nvidia::nvidia/model-a"],
      timeoutMs: 5,
      fetchImpl: async (_url, init) =>
        await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Timed out", "AbortError"));
          });
        }),
    });

    expect(artifact.records).toHaveLength(1);
    expect(artifact.records[0]?.success).toBe(false);
    expect(artifact.records[0]?.timeout).toBe(true);
    expect(artifact.records[0]?.error_class).toBe("timeout");
  });

  it("maps explicit HTTP failures to declared error classes", async () => {
    const artifact = await buildTelemetryInputSourceArtifactFromProbes({
      generatedAt: "2026-03-14T12:10:00Z",
      registry: makeRegistry(),
      apiKey: "test-key",
      offeringIds: ["nvidia::nvidia/model-a"],
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: "rate limit" }), {
          status: 429,
          headers: { "content-type": "application/json" },
        }),
    });

    expect(artifact.records).toHaveLength(1);
    expect(artifact.records[0]?.success).toBe(false);
    expect(artifact.records[0]?.timeout).toBe(false);
    expect(artifact.records[0]?.error_class).toBe("rate_limit");
  });

  it("rejects unknown offering ids explicitly", async () => {
    await expect(buildTelemetryInputSourceArtifactFromProbes({
      generatedAt: "2026-03-14T12:10:00Z",
      registry: makeRegistry(),
      apiKey: "test-key",
      offeringIds: ["nvidia::nvidia/missing"],
      fetchImpl: async () =>
        new Response(JSON.stringify({ id: "resp_123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    })).rejects.toThrow(/Unknown or unsupported offering_id/);
  });
});
