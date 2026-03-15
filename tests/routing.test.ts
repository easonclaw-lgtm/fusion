import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKLOAD_PROFILES,
  type ScoreArtifact,
  type WorkloadId,
  type WorkloadOfferingScore,
} from "../src/evaluation/index.js";
import type { PromotionArtifact, PromotionAllowedAction, PromotionPool, PromotionRow } from "../src/promotion/index.js";
import type { TelemetryArtifact, TelemetryFreshnessClass, TelemetryRollup } from "../src/telemetry/index.js";
import {
  appendRoutingDecisionLog,
  buildRoutingArtifact,
  ROUTING_POLICY_VERSION,
  writeRoutingArtifact,
} from "../src/routing/index.js";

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

function makeScoreArtifact(scores: WorkloadOfferingScore[], workloadProfiles: ScoreArtifact["workload_profiles"] = []): ScoreArtifact {
  return {
    generated_at: "2026-03-12T10:00:00Z",
    policy_version: "baseline-v1",
    evaluation_generated_at: "2026-03-12T09:55:00Z",
    workload_profiles: workloadProfiles,
    scores,
  };
}

function makeRollup(params: {
  offeringId: string;
  freshness: TelemetryFreshnessClass;
}): TelemetryRollup {
  return {
    offering_id: params.offeringId,
    provider_id: "nvidia",
    model_id: params.offeringId.replace("nvidia::", ""),
    sample_count: 20,
    successful_sample_count: 19,
    failure_count: 1,
    timeout_count: 0,
    success_rate: 0.95,
    timeout_rate: 0,
    p50_latency_ms: 200,
    p95_latency_ms: 280,
    last_probe_at: "2026-03-12T10:00:00Z",
    last_successful_probe_at: "2026-03-12T10:00:00Z",
    freshness_class: params.freshness,
    recent_error_classes: [],
  };
}

function makeTelemetryArtifact(rollups: TelemetryRollup[]): TelemetryArtifact {
  return {
    generated_at: "2026-03-12T10:05:00Z",
    registry_generated_at: "2026-03-12T09:00:00Z",
    rollup_policy_version: "telemetry-rollup-v1",
    rollups,
  };
}

function makePromotionRow(params: {
  offeringId: string;
  pool: PromotionPool;
  allowedActions: PromotionAllowedAction[];
  freshness: TelemetryFreshnessClass | null;
  bestWorkloadScore: number;
  averageWorkloadScore: number;
}): PromotionRow {
  return {
    offering_id: params.offeringId,
    provider_id: "nvidia",
    model_id: params.offeringId.replace("nvidia::", ""),
    assigned_pool: params.pool,
    allowed_actions: params.allowedActions,
    reason_codes: [],
    best_workload_id: "general",
    best_workload_score: params.bestWorkloadScore,
    average_workload_score: params.averageWorkloadScore,
    score_count: WORKLOAD_IDS.length,
    freshness_class: params.freshness,
    sample_count: params.freshness ? 20 : null,
    success_rate: params.freshness ? 0.95 : null,
    timeout_rate: params.freshness ? 0 : null,
  };
}

function makePromotionArtifact(rows: PromotionRow[]): PromotionArtifact {
  const poolCounts = {
    active: rows.filter((row) => row.assigned_pool === "active").length,
    backup: rows.filter((row) => row.assigned_pool === "backup").length,
    candidate: rows.filter((row) => row.assigned_pool === "candidate").length,
    quarantine: rows.filter((row) => row.assigned_pool === "quarantine").length,
  };
  return {
    generated_at: "2026-03-12T10:10:00Z",
    score_generated_at: "2026-03-12T10:00:00Z",
    telemetry_generated_at: "2026-03-12T10:05:00Z",
    promotion_policy_version: "promotion-v1",
    pool_counts: poolCounts,
    rows,
  };
}

describe("routing", () => {
  it("builds an empty routing artifact from empty inputs", () => {
    const artifact = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact([]),
      telemetry: makeTelemetryArtifact([]),
      promotion: makePromotionArtifact([]),
    });

    expect(artifact).toEqual({
      generated_at: "2026-03-12T10:15:00Z",
      score_generated_at: "2026-03-12T10:00:00Z",
      telemetry_generated_at: "2026-03-12T10:05:00Z",
      promotion_generated_at: "2026-03-12T10:10:00Z",
      routing_policy_version: ROUTING_POLICY_VERSION,
      decisions: [],
    });
  });

  it("builds the same routing artifact regardless of input order", () => {
    const scores = makeScoreArtifact([
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/active-a",
        values: {
          general: 0.92,
          coding: 0.85,
          agentic_tools: 0.82,
          math_reasoning: 0.8,
          multilingual: 0.79,
          long_context: 0.78,
        },
      }),
      ...makeScoreRows({
        offeringId: "nvidia::nvidia/backup-b",
        values: {
          general: 0.75,
          coding: 0.73,
          agentic_tools: 0.71,
          math_reasoning: 0.7,
          multilingual: 0.69,
          long_context: 0.68,
        },
      }),
    ]);
    const telemetry = makeTelemetryArtifact([
      makeRollup({ offeringId: "nvidia::nvidia/active-a", freshness: "fresh" }),
      makeRollup({ offeringId: "nvidia::nvidia/backup-b", freshness: "warm" }),
    ]);
    const promotion = makePromotionArtifact([
      makePromotionRow({
        offeringId: "nvidia::nvidia/active-a",
        pool: "active",
        allowedActions: ["set", "set-agent", "switch"],
        freshness: "fresh",
        bestWorkloadScore: 0.92,
        averageWorkloadScore: 0.826667,
      }),
      makePromotionRow({
        offeringId: "nvidia::nvidia/backup-b",
        pool: "backup",
        allowedActions: ["set-agent", "switch"],
        freshness: "warm",
        bestWorkloadScore: 0.75,
        averageWorkloadScore: 0.71,
      }),
    ]);

    const forward = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores,
      telemetry,
      promotion,
    });
    const reversed = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact([...scores.scores].reverse()),
      telemetry: makeTelemetryArtifact([...telemetry.rollups].reverse()),
      promotion: makePromotionArtifact([...promotion.rows].reverse()),
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects alignment mismatches across artifacts", () => {
    expect(() =>
      buildRoutingArtifact({
        generatedAt: "2026-03-12T10:15:00Z",
        scores: makeScoreArtifact(
          makeScoreRows({
            offeringId: "nvidia::nvidia/active-a",
            values: {
              general: 0.92,
              coding: 0.85,
              agentic_tools: 0.82,
              math_reasoning: 0.8,
              multilingual: 0.79,
              long_context: 0.78,
            },
          }),
        ),
        telemetry: makeTelemetryArtifact([
          makeRollup({ offeringId: "nvidia::nvidia/active-a", freshness: "fresh" }),
          makeRollup({ offeringId: "nvidia::nvidia/missing-promotion", freshness: "fresh" }),
        ]),
        promotion: makePromotionArtifact([
          makePromotionRow({
            offeringId: "nvidia::nvidia/active-a",
            pool: "active",
            allowedActions: ["set", "set-agent", "switch"],
            freshness: "fresh",
            bestWorkloadScore: 0.92,
            averageWorkloadScore: 0.826667,
          }),
        ]),
      }),
    ).toThrow(/missing from the promotion artifact/);
  });

  it("emits an explicit no-selection decision when a workload has no scored offerings", () => {
    const artifact = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact(
        [
          {
            offering_id: "nvidia::nvidia/active-a",
            provider_id: "nvidia",
            model_id: "nvidia/active-a",
            workload_id: "general",
            score: 0.92,
            breakdown: { capability: 0, confidence: 0, provider_throughput: 0, compatibility_prior: 0 },
            policy_version: "baseline-v1",
            evidence_snapshot_id: "2026-03-12T09:00:00Z",
          },
        ],
        DEFAULT_WORKLOAD_PROFILES,
      ),
      telemetry: makeTelemetryArtifact([
        makeRollup({ offeringId: "nvidia::nvidia/active-a", freshness: "fresh" }),
      ]),
      promotion: makePromotionArtifact([
        makePromotionRow({
          offeringId: "nvidia::nvidia/active-a",
          pool: "active",
          allowedActions: ["set", "set-agent", "switch"],
          freshness: "fresh",
          bestWorkloadScore: 0.92,
          averageWorkloadScore: 0.92,
        }),
      ]),
    });

    expect(artifact.decisions.find((decision) => decision.workload_id === "general")?.selected_offering_id).toBe(
      "nvidia::nvidia/active-a",
    );
    expect(artifact.decisions.find((decision) => decision.workload_id === "coding")).toEqual(
      expect.objectContaining({
        selected_offering_id: null,
        fallback_chain: [],
        reason_codes: ["no_active_offering_available", "no_scored_active_offering_for_workload"],
        coverage_summary: {
          active_legal_offering_count: 1,
          active_scored_offering_count: 0,
          backup_legal_offering_count: 0,
          backup_scored_offering_count: 0,
        },
      }),
    );
  });

  it("selects the best active offering and uses remaining active then backup offerings as fallbacks", () => {
    const artifact = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact([
        ...makeScoreRows({
          offeringId: "nvidia::nvidia/active-a",
          values: {
            general: 0.9,
            coding: 0.89,
            agentic_tools: 0.88,
            math_reasoning: 0.87,
            multilingual: 0.86,
            long_context: 0.85,
          },
        }),
        ...makeScoreRows({
          offeringId: "nvidia::nvidia/active-b",
          values: {
            general: 0.85,
            coding: 0.91,
            agentic_tools: 0.82,
            math_reasoning: 0.81,
            multilingual: 0.8,
            long_context: 0.79,
          },
        }),
        ...makeScoreRows({
          offeringId: "nvidia::nvidia/backup-c",
          values: {
            general: 0.75,
            coding: 0.8,
            agentic_tools: 0.77,
            math_reasoning: 0.76,
            multilingual: 0.75,
            long_context: 0.74,
          },
        }),
        ...makeScoreRows({
          offeringId: "nvidia::nvidia/candidate-d",
          values: {
            general: 0.99,
            coding: 0.99,
            agentic_tools: 0.99,
            math_reasoning: 0.99,
            multilingual: 0.99,
            long_context: 0.99,
          },
        }),
      ]),
      telemetry: makeTelemetryArtifact([
        makeRollup({ offeringId: "nvidia::nvidia/active-a", freshness: "fresh" }),
        makeRollup({ offeringId: "nvidia::nvidia/active-b", freshness: "fresh" }),
        makeRollup({ offeringId: "nvidia::nvidia/backup-c", freshness: "warm" }),
        makeRollup({ offeringId: "nvidia::nvidia/candidate-d", freshness: "fresh" }),
      ]),
      promotion: makePromotionArtifact([
        makePromotionRow({
          offeringId: "nvidia::nvidia/active-a",
          pool: "active",
          allowedActions: ["set", "set-agent", "switch"],
          freshness: "fresh",
          bestWorkloadScore: 0.9,
          averageWorkloadScore: 0.875,
        }),
        makePromotionRow({
          offeringId: "nvidia::nvidia/active-b",
          pool: "active",
          allowedActions: ["set", "set-agent", "switch"],
          freshness: "fresh",
          bestWorkloadScore: 0.91,
          averageWorkloadScore: 0.83,
        }),
        makePromotionRow({
          offeringId: "nvidia::nvidia/backup-c",
          pool: "backup",
          allowedActions: ["set-agent", "switch"],
          freshness: "warm",
          bestWorkloadScore: 0.8,
          averageWorkloadScore: 0.761667,
        }),
        makePromotionRow({
          offeringId: "nvidia::nvidia/candidate-d",
          pool: "candidate",
          allowedActions: [],
          freshness: "fresh",
          bestWorkloadScore: 0.99,
          averageWorkloadScore: 0.99,
        }),
      ]),
    });

    const generalDecision = artifact.decisions.find((decision) => decision.workload_id === "general");
    const codingDecision = artifact.decisions.find((decision) => decision.workload_id === "coding");

    expect(generalDecision).toEqual(
      expect.objectContaining({
        selected_offering_id: "nvidia::nvidia/active-a",
        fallback_chain: ["nvidia::nvidia/active-b", "nvidia::nvidia/backup-c"],
        reason_codes: ["selected_best_active_offering", "selected_with_backup_fallbacks"],
      }),
    );
    expect(codingDecision).toEqual(
      expect.objectContaining({
        selected_offering_id: "nvidia::nvidia/active-b",
        fallback_chain: ["nvidia::nvidia/active-a", "nvidia::nvidia/backup-c"],
      }),
    );
    expect(generalDecision?.fallback_chain).not.toContain("nvidia::nvidia/candidate-d");
  });

  it("produces no automatic route when the active pool is empty for a workload", () => {
    const artifact = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact(
        makeScoreRows({
          offeringId: "nvidia::nvidia/backup-only",
          values: {
            general: 0.8,
            coding: 0.8,
            agentic_tools: 0.8,
            math_reasoning: 0.8,
            multilingual: 0.8,
            long_context: 0.8,
          },
        }),
      ),
      telemetry: makeTelemetryArtifact([
        makeRollup({ offeringId: "nvidia::nvidia/backup-only", freshness: "warm" }),
      ]),
      promotion: makePromotionArtifact([
        makePromotionRow({
          offeringId: "nvidia::nvidia/backup-only",
          pool: "backup",
          allowedActions: ["set-agent", "switch"],
          freshness: "warm",
          bestWorkloadScore: 0.8,
          averageWorkloadScore: 0.8,
        }),
      ]),
    });

    expect(artifact.decisions).toEqual(
      [...WORKLOAD_IDS].sort((a, b) => a.localeCompare(b)).map((workloadId) =>
        expect.objectContaining({
          workload_id: workloadId,
          selected_offering_id: null,
          fallback_chain: ["nvidia::nvidia/backup-only"],
          reason_codes: ["no_active_offering_available", "active_pool_empty_for_workload"],
        }),
      ),
    );
  });

  it("persists routing.latest.json and appends decision logs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-routing-"));
    const artifact = buildRoutingArtifact({
      generatedAt: "2026-03-12T10:15:00Z",
      scores: makeScoreArtifact(
        makeScoreRows({
          offeringId: "nvidia::nvidia/active-a",
          values: {
            general: 0.9,
            coding: 0.89,
            agentic_tools: 0.88,
            math_reasoning: 0.87,
            multilingual: 0.86,
            long_context: 0.85,
          },
        }),
      ),
      telemetry: makeTelemetryArtifact([
        makeRollup({ offeringId: "nvidia::nvidia/active-a", freshness: "fresh" }),
      ]),
      promotion: makePromotionArtifact([
        makePromotionRow({
          offeringId: "nvidia::nvidia/active-a",
          pool: "active",
          allowedActions: ["set", "set-agent", "switch"],
          freshness: "fresh",
          bestWorkloadScore: 0.9,
          averageWorkloadScore: 0.875,
        }),
      ]),
    });

    await withProjectRoot(projectRoot, async () => {
      const latestPath = await writeRoutingArtifact(artifact);
      const logPath = await appendRoutingDecisionLog(artifact);
      const latestContents = await readFile(latestPath, "utf8");
      const logContents = await readFile(logPath, "utf8");

      expect(latestPath).toBe(join(projectRoot, "outputs", "routing.latest.json"));
      expect(logPath).toBe(join(projectRoot, "audit", "routing.decisions.jsonl"));
      expect(JSON.parse(latestContents)).toEqual(artifact);
      expect(logContents.trim().split("\n")).toHaveLength(WORKLOAD_IDS.length);
    });
  });
});
