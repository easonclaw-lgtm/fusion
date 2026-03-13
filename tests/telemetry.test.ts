import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildRegistryArtifact, type RegistryArtifact } from "../src/registry/index.js";
import {
  appendTelemetryHistory,
  buildTelemetryArtifact,
  classifyTelemetryFreshness,
  readTelemetryHistory,
  TELEMETRY_ROLLUP_POLICY_VERSION,
  writeTelemetryArtifact,
  type TelemetryRecordInput,
} from "../src/telemetry/index.js";

function makeRegistry(): RegistryArtifact {
  return buildRegistryArtifact({
    generatedAt: "2026-03-12T09:00:00Z",
    records: [
      {
        source_id: "catalog:nvidia:deepseek-r1",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "deepseek-r1",
      },
      {
        source_id: "catalog:nvidia:qwen3.5",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "qwen3.5",
      },
    ],
  });
}

function withProjectRoot<T>(projectRoot: string, run: () => Promise<T>): Promise<T> {
  const previousRoot = process.env.NVMOD_PROJECT_ROOT;
  process.env.NVMOD_PROJECT_ROOT = projectRoot;
  return run().finally(() => {
    if (previousRoot === undefined) {
      delete process.env.NVMOD_PROJECT_ROOT;
    } else {
      process.env.NVMOD_PROJECT_ROOT = previousRoot;
    }
  });
}

describe("telemetry", () => {
  it("builds an empty telemetry artifact from no records", () => {
    const artifact = buildTelemetryArtifact({
      generatedAt: "2026-03-12T09:30:00Z",
      registry: makeRegistry(),
      records: [],
    });

    expect(artifact).toEqual({
      generated_at: "2026-03-12T09:30:00Z",
      registry_generated_at: "2026-03-12T09:00:00Z",
      rollup_policy_version: TELEMETRY_ROLLUP_POLICY_VERSION,
      rollups: [],
    });
  });

  it("builds the same telemetry artifact regardless of input order", () => {
    const registry = makeRegistry();
    const records: TelemetryRecordInput[] = [
      {
        record_id: "b",
        offering_id: "nvidia::nvidia/qwen3.5",
        probe_timestamp: "2026-03-12T09:22:00Z",
        latency_ms: 210,
        success: true,
        timeout: false,
      },
      {
        record_id: "a",
        offering_id: "nvidia::nvidia/deepseek-r1",
        probe_timestamp: "2026-03-12T09:20:00Z",
        latency_ms: 180,
        success: true,
        timeout: false,
      },
      {
        record_id: "c",
        offering_id: "nvidia::nvidia/deepseek-r1",
        probe_timestamp: "2026-03-12T09:25:00Z",
        success: false,
        timeout: true,
        error_class: "timeout",
      },
    ];

    const forward = buildTelemetryArtifact({
      generatedAt: "2026-03-12T09:30:00Z",
      registry,
      records,
    });
    const reversed = buildTelemetryArtifact({
      generatedAt: "2026-03-12T09:30:00Z",
      registry,
      records: [...records].reverse(),
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects duplicate record ids", () => {
    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "dup",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: 180,
            success: true,
            timeout: false,
          },
          {
            record_id: "dup",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:21:00Z",
            latency_ms: 185,
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/Duplicate record_id/);
  });

  it("rejects unknown offering ids", () => {
    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "unknown::missing/model",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: 180,
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/Unknown offering_id/);
  });

  it("rejects invalid telemetry records", () => {
    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "not-a-timestamp",
            latency_ms: 180,
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/probe_timestamp/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/latency_ms/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: 180,
            success: true,
            timeout: true,
          },
        ],
      }),
    ).toThrow(/timeout probes must not be marked as successful/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: 180,
            success: "yes" as unknown as boolean,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/success must be a boolean/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: 180,
            success: true,
            timeout: "no" as unknown as boolean,
          },
        ],
      }),
    ).toThrow(/timeout must be a boolean/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: -1,
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/latency_ms must be null or a non-negative finite number/);

    expect(() =>
      buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: [
          {
            record_id: "probe-1",
            offering_id: "nvidia::nvidia/deepseek-r1",
            probe_timestamp: "2026-03-12T09:20:00Z",
            latency_ms: Number.NaN,
            success: true,
            timeout: false,
          },
        ],
      }),
    ).toThrow(/latency_ms must be null or a non-negative finite number/);
  });

  it("classifies freshness boundaries deterministically", () => {
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T09:15:00Z",
      }),
    ).toBe("fresh");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T09:14:59Z",
      }),
    ).toBe("warm");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T08:30:00Z",
      }),
    ).toBe("warm");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T08:29:59Z",
      }),
    ).toBe("stale");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T03:30:00Z",
      }),
    ).toBe("stale");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: "2026-03-12T03:29:59Z",
      }),
    ).toBe("expired");
    expect(
      classifyTelemetryFreshness({
        generatedAt: "2026-03-12T09:30:00Z",
        lastSuccessfulProbeAt: null,
      }),
    ).toBe("expired");
  });

  it("computes deterministic rollups using successful probes for percentiles and all probes for rates", () => {
    const artifact = buildTelemetryArtifact({
      generatedAt: "2026-03-12T09:30:00Z",
      registry: makeRegistry(),
      records: [
        {
          record_id: "probe-3",
          offering_id: "nvidia::nvidia/deepseek-r1",
          probe_timestamp: "2026-03-12T09:24:00Z",
          latency_ms: 410,
          success: true,
          timeout: false,
        },
        {
          record_id: "probe-2",
          offering_id: "nvidia::nvidia/deepseek-r1",
          probe_timestamp: "2026-03-12T09:22:00Z",
          latency_ms: 220,
          success: true,
          timeout: false,
        },
        {
          record_id: "probe-1",
          offering_id: "nvidia::nvidia/deepseek-r1",
          probe_timestamp: "2026-03-12T09:20:00Z",
          latency_ms: 120,
          success: true,
          timeout: false,
        },
        {
          record_id: "probe-4",
          offering_id: "nvidia::nvidia/deepseek-r1",
          probe_timestamp: "2026-03-12T09:26:00Z",
          success: false,
          timeout: true,
          error_class: "timeout",
        },
        {
          record_id: "probe-5",
          offering_id: "nvidia::nvidia/deepseek-r1",
          probe_timestamp: "2026-03-12T09:27:00Z",
          latency_ms: 50,
          success: false,
          timeout: false,
          error_class: "overload",
        },
      ],
    });

    expect(artifact.rollups).toEqual([
      {
        offering_id: "nvidia::nvidia/deepseek-r1",
        provider_id: "nvidia",
        model_id: "nvidia/deepseek-r1",
        sample_count: 5,
        successful_sample_count: 3,
        failure_count: 2,
        timeout_count: 1,
        success_rate: 0.6,
        timeout_rate: 0.2,
        p50_latency_ms: 220,
        p95_latency_ms: 410,
        last_probe_at: "2026-03-12T09:27:00Z",
        last_successful_probe_at: "2026-03-12T09:24:00Z",
        freshness_class: "fresh",
        recent_error_classes: ["overload", "timeout"],
      },
    ]);
  });

  it("marks offerings with no successful probes as expired and leaves percentile latencies null", () => {
    const artifact = buildTelemetryArtifact({
      generatedAt: "2026-03-12T09:30:00Z",
      registry: makeRegistry(),
      records: [
        {
          record_id: "probe-1",
          offering_id: "nvidia::nvidia/qwen3.5",
          probe_timestamp: "2026-03-12T09:20:00Z",
          success: false,
          timeout: true,
          error_class: "timeout",
        },
        {
          record_id: "probe-2",
          offering_id: "nvidia::nvidia/qwen3.5",
          probe_timestamp: "2026-03-12T09:25:00Z",
          latency_ms: 50,
          success: false,
          timeout: false,
          error_class: "overload",
        },
      ],
    });

    expect(artifact.rollups).toEqual([
      {
        offering_id: "nvidia::nvidia/qwen3.5",
        provider_id: "nvidia",
        model_id: "nvidia/qwen3.5",
        sample_count: 2,
        successful_sample_count: 0,
        failure_count: 2,
        timeout_count: 1,
        success_rate: 0,
        timeout_rate: 0.5,
        p50_latency_ms: null,
        p95_latency_ms: null,
        last_probe_at: "2026-03-12T09:25:00Z",
        last_successful_probe_at: null,
        freshness_class: "expired",
        recent_error_classes: ["overload", "timeout"],
      },
    ]);
  });

  it("persists append-only history and latest rollups under outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-telemetry-"));
    const records: TelemetryRecordInput[] = [
      {
        record_id: "probe-2",
        offering_id: "nvidia::nvidia/deepseek-r1",
        probe_timestamp: "2026-03-12T09:22:00Z",
        latency_ms: 220,
        success: true,
        timeout: false,
      },
      {
        record_id: "probe-1",
        offering_id: "nvidia::nvidia/deepseek-r1",
        probe_timestamp: "2026-03-12T09:20:00Z",
        latency_ms: 120,
        success: true,
        timeout: false,
      },
    ];

    await withProjectRoot(projectRoot, async () => {
      const historyPath = await appendTelemetryHistory(records);
      const loaded = await readTelemetryHistory(historyPath);
      const artifact = buildTelemetryArtifact({
        generatedAt: "2026-03-12T09:30:00Z",
        registry: makeRegistry(),
        records: loaded,
      });
      const latestPath = await writeTelemetryArtifact(artifact);

      const historyContents = await readFile(historyPath, "utf8");
      const latestContents = await readFile(latestPath, "utf8");

      expect(historyPath).toBe(join(projectRoot, "outputs", "telemetry.history.jsonl"));
      expect(latestPath).toBe(join(projectRoot, "outputs", "telemetry.latest.json"));
      expect(historyContents.trim().split("\n")).toHaveLength(2);
      expect(loaded.map((record) => record.record_id)).toEqual(["probe-1", "probe-2"]);
      expect(JSON.parse(latestContents)).toEqual(artifact);
    });
  });
});
