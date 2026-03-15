import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ScoreArtifact, WorkloadId, WorkloadOfferingScore } from "../src/evaluation/index.js";
import type { TelemetryArtifact, TelemetryFreshnessClass, TelemetryRollup } from "../src/telemetry/index.js";
import {
  buildPromotionArtifact,
  PROMOTION_POLICY_VERSION,
  writePromotionArtifact,
} from "../src/promotion/index.js";

const WORKLOAD_IDS: WorkloadId[] = [
  "general",
  "coding",
  "agentic_tools",
  "math_reasoning",
  "multilingual",
  "long_context",
];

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

function makeScoreRows(params: {
  offeringId: string;
  providerId?: string;
  modelId?: string;
  values: Record<WorkloadId, number>;
}): WorkloadOfferingScore[] {
  return WORKLOAD_IDS.map((workloadId) => ({
    offering_id: params.offeringId,
    provider_id: params.providerId ?? "nvidia",
    model_id: params.modelId ?? params.offeringId.replace("nvidia::", ""),
    workload_id: workloadId,
    score: params.values[workloadId],
    breakdown: {
      capability: 0,
      confidence: 0,
      provider_throughput: 0,
      compatibility_prior: 0,
    },
    policy_version: "baseline-v1",
    evidence_snapshot_id: "2026-03-12T09:00:00Z",
  }));
}

function makeScoreArtifact(scores: WorkloadOfferingScore[]): ScoreArtifact {
  return {
    generated_at: "2026-03-12T09:45:00Z",
    policy_version: "baseline-v1",
    evaluation_generated_at: "2026-03-12T09:40:00Z",
    workload_profiles: [],
    scores,
  };
}

function makeRollup(params: {
  offeringId: string;
  modelId?: string;
  freshness: TelemetryFreshnessClass;
  sampleCount: number;
  successRate: number;
  timeoutRate: number;
}): TelemetryRollup {
  return {
    offering_id: params.offeringId,
    provider_id: "nvidia",
    model_id: params.modelId ?? params.offeringId.replace("nvidia::", ""),
    sample_count: params.sampleCount,
    successful_sample_count: Math.round(params.sampleCount * params.successRate),
    failure_count: params.sampleCount - Math.round(params.sampleCount * params.successRate),
    timeout_count: Math.round(params.sampleCount * params.timeoutRate),
    success_rate: params.successRate,
    timeout_rate: params.timeoutRate,
    p50_latency_ms: 200,
    p95_latency_ms: 300,
    last_probe_at: "2026-03-12T09:40:00Z",
    last_successful_probe_at: params.successRate > 0 ? "2026-03-12T09:40:00Z" : null,
    freshness_class: params.freshness,
    recent_error_classes: [],
  };
}

function makeTelemetryArtifact(rollups: TelemetryRollup[]): TelemetryArtifact {
  return {
    generated_at: "2026-03-12T09:50:00Z",
    registry_generated_at: "2026-03-12T09:00:00Z",
    rollup_policy_version: "telemetry-rollup-v1",
    rollups,
  };
}

describe("promotion", () => {
  it("builds an empty promotion artifact from empty score and telemetry artifacts", () => {
    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact([]),
      telemetry: makeTelemetryArtifact([]),
    });

    expect(artifact).toEqual({
      generated_at: "2026-03-12T10:00:00Z",
      score_generated_at: "2026-03-12T09:45:00Z",
      telemetry_generated_at: "2026-03-12T09:50:00Z",
      promotion_policy_version: PROMOTION_POLICY_VERSION,
      pool_counts: {
        active: 0,
        backup: 0,
        candidate: 0,
        quarantine: 0,
      },
      rows: [],
    });
  });

  it("builds the same promotion artifact regardless of input order", () => {
    const scores = makeScoreArtifact([
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/qwen3.5",
        values: {
          general: 0.72,
          coding: 0.7,
          agentic_tools: 0.69,
          math_reasoning: 0.68,
          multilingual: 0.67,
          long_context: 0.66,
        },
      }),
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/deepseek-r1",
        values: {
          general: 0.9,
          coding: 0.88,
          agentic_tools: 0.86,
          math_reasoning: 0.87,
          multilingual: 0.82,
          long_context: 0.8,
        },
      }),
    ]);
    const telemetry = makeTelemetryArtifact([
      makeRollup({
        offeringId: "nvidia::nvidia/qwen3.5",
        freshness: "warm",
        sampleCount: 20,
        successRate: 0.88,
        timeoutRate: 0.1,
      }),
      makeRollup({
        offeringId: "nvidia::nvidia/deepseek-r1",
        freshness: "fresh",
        sampleCount: 20,
        successRate: 0.99,
        timeoutRate: 0.01,
      }),
    ]);

    const forward = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores,
      telemetry,
    });
    const reversed = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact([...scores.scores].reverse()),
      telemetry: makeTelemetryArtifact([...telemetry.rollups].reverse()),
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects telemetry offerings that are missing from the score artifact", () => {
    expect(() =>
      buildPromotionArtifact({
        generatedAt: "2026-03-12T10:00:00Z",
        scores: makeScoreArtifact(
          makeScoreRows({
            offeringId: "nvidia::nvidia/deepseek-r1",
            values: {
              general: 0.9,
              coding: 0.88,
              agentic_tools: 0.86,
              math_reasoning: 0.87,
              multilingual: 0.82,
              long_context: 0.8,
            },
          }),
        ),
        telemetry: makeTelemetryArtifact([
          makeRollup({
            offeringId: "nvidia::nvidia/qwen3.5",
            freshness: "fresh",
            sampleCount: 20,
            successRate: 0.99,
            timeoutRate: 0.01,
          }),
        ]),
      }),
    ).toThrow(/missing from the score artifact/);
  });

  it("summarizes only the workload score rows that actually exist", () => {
    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact([
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          provider_id: "nvidia",
          model_id: "nvidia/deepseek-r1",
          workload_id: "general",
          score: 0.9,
          breakdown: { capability: 0, confidence: 0, provider_throughput: 0, compatibility_prior: 0 },
          policy_version: "baseline-v1",
          evidence_snapshot_id: "2026-03-12T09:00:00Z",
        },
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          provider_id: "nvidia",
          model_id: "nvidia/deepseek-r1",
          workload_id: "coding",
          score: 0.8,
          breakdown: { capability: 0, confidence: 0, provider_throughput: 0, compatibility_prior: 0 },
          policy_version: "baseline-v1",
          evidence_snapshot_id: "2026-03-12T09:00:00Z",
        },
      ]),
      telemetry: makeTelemetryArtifact([
        makeRollup({
          offeringId: "nvidia::nvidia/deepseek-r1",
          freshness: "fresh",
          sampleCount: 20,
          successRate: 0.99,
          timeoutRate: 0.01,
        }),
      ]),
    });

    expect(artifact.rows[0]?.score_count).toBe(2);
    expect(artifact.rows[0]?.best_workload_id).toBe("general");
    expect(artifact.rows[0]?.average_workload_score).toBe(0.85);
    expect(artifact.rows[0]?.workload_coverage).toEqual({
      supported_workload_ids: ["general", "coding"],
      unknown_workload_ids: ["agentic_tools", "math_reasoning", "multilingual", "long_context"],
    });
  });

  it("classifies active, backup, candidate, and quarantine pools deterministically", () => {
    const scores = makeScoreArtifact([
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/active-model",
        values: {
          general: 0.9,
          coding: 0.88,
          agentic_tools: 0.86,
          math_reasoning: 0.87,
          multilingual: 0.82,
          long_context: 0.8,
        },
      }),
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/backup-model",
        values: {
          general: 0.72,
          coding: 0.69,
          agentic_tools: 0.68,
          math_reasoning: 0.66,
          multilingual: 0.65,
          long_context: 0.64,
        },
      }),
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/candidate-model",
        values: {
          general: 0.76,
          coding: 0.74,
          agentic_tools: 0.72,
          math_reasoning: 0.71,
          multilingual: 0.7,
          long_context: 0.68,
        },
      }),
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/quarantine-model",
        values: {
          general: 0.92,
          coding: 0.91,
          agentic_tools: 0.9,
          math_reasoning: 0.89,
          multilingual: 0.88,
          long_context: 0.87,
        },
      }),
    ]);

    const telemetry = makeTelemetryArtifact([
      makeRollup({
        offeringId: "nvidia::nvidia/active-model",
        freshness: "fresh",
        sampleCount: 20,
        successRate: 0.99,
        timeoutRate: 0.01,
      }),
      makeRollup({
        offeringId: "nvidia::nvidia/backup-model",
        freshness: "warm",
        sampleCount: 20,
        successRate: 0.88,
        timeoutRate: 0.1,
      }),
      makeRollup({
        offeringId: "nvidia::nvidia/candidate-model",
        freshness: "stale",
        sampleCount: 20,
        successRate: 0.95,
        timeoutRate: 0.02,
      }),
      makeRollup({
        offeringId: "nvidia::nvidia/quarantine-model",
        freshness: "fresh",
        sampleCount: 20,
        successRate: 0.4,
        timeoutRate: 0.3,
      }),
    ]);

    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores,
      telemetry,
    });

    expect(artifact.pool_counts).toEqual({
      active: 1,
      backup: 1,
      candidate: 1,
      quarantine: 1,
    });

    expect(artifact.rows).toEqual([
      expect.objectContaining({
        offering_id: "nvidia::nvidia/active-model",
        assigned_pool: "active",
        allowed_actions: ["set", "set-agent", "switch"],
        reason_codes: ["meets_active_thresholds"],
      }),
      expect.objectContaining({
        offering_id: "nvidia::nvidia/backup-model",
        assigned_pool: "backup",
        allowed_actions: ["set-agent", "switch"],
        reason_codes: ["meets_backup_thresholds"],
      }),
      expect.objectContaining({
        offering_id: "nvidia::nvidia/candidate-model",
        assigned_pool: "candidate",
        allowed_actions: [],
        reason_codes: ["stale_telemetry"],
      }),
      expect.objectContaining({
        offering_id: "nvidia::nvidia/quarantine-model",
        assigned_pool: "quarantine",
        allowed_actions: [],
        reason_codes: ["reliability_below_minimum"],
      }),
    ]);
  });

  it("classifies missing telemetry as candidate with no legal actions", () => {
    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact(
        makeScoreRows({
          offeringId: "nvidia::nvidia/missing-telemetry",
          values: {
            general: 0.9,
            coding: 0.88,
            agentic_tools: 0.86,
            math_reasoning: 0.87,
            multilingual: 0.82,
            long_context: 0.8,
          },
        }),
      ),
      telemetry: makeTelemetryArtifact([]),
    });

    expect(artifact.rows).toEqual([
      expect.objectContaining({
        offering_id: "nvidia::nvidia/missing-telemetry",
        assigned_pool: "candidate",
        allowed_actions: [],
        reason_codes: ["missing_telemetry"],
        freshness_class: null,
      }),
    ]);
  });

  it("uses candidate for expired telemetry even when scores are strong", () => {
    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact(
        makeScoreRows({
          offeringId: "nvidia::nvidia/expired-model",
          values: {
            general: 0.9,
            coding: 0.88,
            agentic_tools: 0.86,
            math_reasoning: 0.87,
            multilingual: 0.82,
            long_context: 0.8,
          },
        }),
      ),
      telemetry: makeTelemetryArtifact([
        makeRollup({
          offeringId: "nvidia::nvidia/expired-model",
          freshness: "expired",
          sampleCount: 20,
          successRate: 0.99,
          timeoutRate: 0.01,
        }),
      ]),
    });

    expect(artifact.rows).toEqual([
      expect.objectContaining({
        offering_id: "nvidia::nvidia/expired-model",
        assigned_pool: "candidate",
        reason_codes: ["expired_telemetry"],
      }),
    ]);
  });

  it("persists promotion.latest.json under outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-promotion-"));
    const artifact = buildPromotionArtifact({
      generatedAt: "2026-03-12T10:00:00Z",
      scores: makeScoreArtifact(
        makeScoreRows({
          offeringId: "nvidia::nvidia/deepseek-r1",
          values: {
            general: 0.9,
            coding: 0.88,
            agentic_tools: 0.86,
            math_reasoning: 0.87,
            multilingual: 0.82,
            long_context: 0.8,
          },
        }),
      ),
      telemetry: makeTelemetryArtifact([
        makeRollup({
          offeringId: "nvidia::nvidia/deepseek-r1",
          freshness: "fresh",
          sampleCount: 20,
          successRate: 0.99,
          timeoutRate: 0.01,
        }),
      ]),
    });

    await withProjectRoot(projectRoot, async () => {
      const path = await writePromotionArtifact(artifact);
      const contents = await readFile(path, "utf8");

      expect(path).toBe(join(projectRoot, "outputs", "promotion.latest.json"));
      expect(JSON.parse(contents)).toEqual(artifact);
    });
  });
});
