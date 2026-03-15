import { ALL_WORKLOAD_IDS, type ScoreArtifact, type WorkloadId, type WorkloadOfferingScore } from "../evaluation/index.js";
import type { TelemetryArtifact, TelemetryRollup } from "../telemetry/index.js";
import { allowedActionsForPool, PROMOTION_POLICY_VERSION, PROMOTION_THRESHOLDS } from "./policy.js";
import type { PromotionArtifact, PromotionBuildParams, PromotionReasonCode, PromotionRow } from "./types.js";

function round(value: number): number {
  return Number(value.toFixed(6));
}

type ScoreSummary = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  workload_coverage: {
    supported_workload_ids: WorkloadId[];
    unknown_workload_ids: WorkloadId[];
  };
  best_workload_id: WorkloadId;
  best_workload_score: number;
  average_workload_score: number;
  score_count: number;
};

function summarizeScores(scores: ScoreArtifact["scores"]): ScoreSummary[] {
  const grouped = new Map<string, WorkloadOfferingScore[]>();
  for (const score of [...scores].sort((a, b) => {
    if (a.offering_id !== b.offering_id) {
      return a.offering_id.localeCompare(b.offering_id);
    }
    return a.workload_id.localeCompare(b.workload_id);
  })) {
    const existing = grouped.get(score.offering_id) ?? [];
    existing.push(score);
    grouped.set(score.offering_id, existing);
  }

  return [...grouped.entries()].map(([offeringId, offeringScores]) => {
    const duplicateWorkloadIds = offeringScores
      .map((score) => score.workload_id)
      .filter((workloadId, index, values) => values.indexOf(workloadId) !== index);
    if (duplicateWorkloadIds.length > 0) {
      throw new Error(
        `Duplicate workload scores are not allowed for offering_id "${offeringId}": ${[...new Set(duplicateWorkloadIds)].join(", ")}`,
      );
    }

    const first = offeringScores[0];
    if (!first) {
      throw new Error(`At least one workload score is required for offering_id "${offeringId}".`);
    }
    if (offeringScores.some((score) => score.provider_id !== first.provider_id || score.model_id !== first.model_id)) {
      throw new Error(`Inconsistent provider/model identity for offering_id "${offeringId}".`);
    }

    const best = [...offeringScores].sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.workload_id.localeCompare(b.workload_id);
    })[0];

    return {
      offering_id: offeringId,
      provider_id: first.provider_id,
      model_id: first.model_id,
      workload_coverage: {
        supported_workload_ids: ALL_WORKLOAD_IDS.filter((workloadId) =>
          offeringScores.some((score) => score.workload_id === workloadId)
        ),
        unknown_workload_ids: ALL_WORKLOAD_IDS.filter((workloadId) =>
          !offeringScores.some((score) => score.workload_id === workloadId)
        ),
      },
      best_workload_id: best!.workload_id,
      best_workload_score: best!.score,
      average_workload_score: round(
        offeringScores.reduce((sum, score) => sum + score.score, 0) / offeringScores.length,
      ),
      score_count: offeringScores.length,
    };
  }).sort((a, b) => a.offering_id.localeCompare(b.offering_id));
}

function createTelemetryIndex(telemetry: TelemetryArtifact): Map<string, TelemetryRollup> {
  const duplicates = telemetry.rollups
    .map((rollup) => rollup.offering_id)
    .filter((offeringId, index, values) => values.indexOf(offeringId) !== index);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate telemetry rollups are not allowed: ${[...new Set(duplicates)].join(", ")}`);
  }
  return new Map(telemetry.rollups.map((rollup) => [rollup.offering_id, rollup] as const));
}

function classifyPromotionRow(params: {
  score: ScoreSummary;
  telemetry: TelemetryRollup | undefined;
}): PromotionRow {
  const reasonCodes: PromotionReasonCode[] = [];

  if (!params.telemetry) {
    reasonCodes.push("missing_telemetry");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "candidate",
      allowed_actions: allowedActionsForPool("candidate"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      freshness_class: null,
      sample_count: null,
      success_rate: null,
      timeout_rate: null,
    };
  }

  const { telemetry } = params;
  const summary = {
    freshness_class: telemetry.freshness_class,
    sample_count: telemetry.sample_count,
    success_rate: telemetry.success_rate,
    timeout_rate: telemetry.timeout_rate,
  };

  const reliabilityBelowMinimum =
    telemetry.success_rate < PROMOTION_THRESHOLDS.quarantine.minSuccessRate
    || telemetry.timeout_rate > PROMOTION_THRESHOLDS.quarantine.maxTimeoutRate
    || params.score.best_workload_score < PROMOTION_THRESHOLDS.quarantine.minBestWorkloadScore
    || params.score.average_workload_score < PROMOTION_THRESHOLDS.quarantine.minAverageWorkloadScore;

  if (reliabilityBelowMinimum) {
    reasonCodes.push("reliability_below_minimum");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "quarantine",
      allowed_actions: allowedActionsForPool("quarantine"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      ...summary,
    };
  }

  if (telemetry.freshness_class === "stale") {
    reasonCodes.push("stale_telemetry");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "candidate",
      allowed_actions: allowedActionsForPool("candidate"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      ...summary,
    };
  }

  if (telemetry.freshness_class === "expired") {
    reasonCodes.push("expired_telemetry");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "candidate",
      allowed_actions: allowedActionsForPool("candidate"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      ...summary,
    };
  }

  const meetsActiveThresholds =
    params.score.best_workload_score >= PROMOTION_THRESHOLDS.active.minBestWorkloadScore
    && params.score.average_workload_score >= PROMOTION_THRESHOLDS.active.minAverageWorkloadScore
    && telemetry.success_rate >= PROMOTION_THRESHOLDS.active.minSuccessRate
    && telemetry.timeout_rate <= PROMOTION_THRESHOLDS.active.maxTimeoutRate;

  if (meetsActiveThresholds) {
    reasonCodes.push("meets_active_thresholds");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "active",
      allowed_actions: allowedActionsForPool("active"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      ...summary,
    };
  }

  const meetsBackupThresholds =
    params.score.best_workload_score >= PROMOTION_THRESHOLDS.backup.minBestWorkloadScore
    && params.score.average_workload_score >= PROMOTION_THRESHOLDS.backup.minAverageWorkloadScore
    && telemetry.success_rate >= PROMOTION_THRESHOLDS.backup.minSuccessRate
    && telemetry.timeout_rate <= PROMOTION_THRESHOLDS.backup.maxTimeoutRate;

  if (meetsBackupThresholds) {
    reasonCodes.push("meets_backup_thresholds");
    return {
      offering_id: params.score.offering_id,
      provider_id: params.score.provider_id,
      model_id: params.score.model_id,
      assigned_pool: "backup",
      allowed_actions: allowedActionsForPool("backup"),
      reason_codes: reasonCodes,
      workload_coverage: params.score.workload_coverage,
      best_workload_id: params.score.best_workload_id,
      best_workload_score: params.score.best_workload_score,
      average_workload_score: params.score.average_workload_score,
      score_count: params.score.score_count,
      ...summary,
    };
  }

  reasonCodes.push("score_below_backup_threshold");
  return {
    offering_id: params.score.offering_id,
    provider_id: params.score.provider_id,
    model_id: params.score.model_id,
    assigned_pool: "candidate",
    allowed_actions: allowedActionsForPool("candidate"),
    reason_codes: reasonCodes,
    workload_coverage: params.score.workload_coverage,
    best_workload_id: params.score.best_workload_id,
    best_workload_score: params.score.best_workload_score,
    average_workload_score: params.score.average_workload_score,
    score_count: params.score.score_count,
    ...summary,
  };
}

export function buildPromotionArtifact(params: PromotionBuildParams): PromotionArtifact {
  const scoreSummaries = summarizeScores(params.scores.scores);
  const telemetryIndex = createTelemetryIndex(params.telemetry);

  for (const offeringId of telemetryIndex.keys()) {
    if (!scoreSummaries.some((summary) => summary.offering_id === offeringId)) {
      throw new Error(`Telemetry rollup offering_id "${offeringId}" is missing from the score artifact.`);
    }
  }

  const rows = scoreSummaries
    .map((summary) =>
      classifyPromotionRow({
        score: summary,
        telemetry: telemetryIndex.get(summary.offering_id),
      })
    )
    .sort((a, b) => a.offering_id.localeCompare(b.offering_id));

  const poolCounts: PromotionArtifact["pool_counts"] = {
    active: 0,
    backup: 0,
    candidate: 0,
    quarantine: 0,
  };
  for (const row of rows) {
    poolCounts[row.assigned_pool] += 1;
  }

  return {
    generated_at: params.generatedAt,
    score_generated_at: params.scores.generated_at,
    telemetry_generated_at: params.telemetry.generated_at,
    promotion_policy_version: PROMOTION_POLICY_VERSION,
    pool_counts: poolCounts,
    rows,
  };
}
