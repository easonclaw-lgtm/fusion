import type { ScoreArtifact, WorkloadId, WorkloadOfferingScore } from "../evaluation/index.js";
import type { PromotionArtifact, PromotionRow } from "../promotion/index.js";
import type { TelemetryArtifact, TelemetryRollup } from "../telemetry/index.js";
import type { RoutingArtifact, RoutingBuildParams, RoutingDecision, RoutingReasonCode } from "./types.js";

export const ROUTING_POLICY_VERSION = "routing-v1";

function round(value: number): number {
  return Number(value.toFixed(6));
}

function buildDecisionId(params: {
  generatedAt: string;
  workloadId: WorkloadId;
  selectedOfferingId: string | null;
}): string {
  return `${params.generatedAt}:${params.workloadId}:${params.selectedOfferingId ?? "none"}`;
}

function createScoreIndex(scores: ScoreArtifact): Map<string, WorkloadOfferingScore[]> {
  const grouped = new Map<string, WorkloadOfferingScore[]>();
  for (const score of scores.scores) {
    const existing = grouped.get(score.offering_id) ?? [];
    existing.push(score);
    grouped.set(score.offering_id, existing);
  }
  return grouped;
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

function createPromotionIndex(promotion: PromotionArtifact): Map<string, PromotionRow> {
  const duplicates = promotion.rows
    .map((row) => row.offering_id)
    .filter((offeringId, index, values) => values.indexOf(offeringId) !== index);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate promotion rows are not allowed: ${[...new Set(duplicates)].join(", ")}`);
  }
  return new Map(promotion.rows.map((row) => [row.offering_id, row] as const));
}

function workloadScoreForOffering(params: {
  offeringId: string;
  workloadId: WorkloadId;
  scoreIndex: Map<string, WorkloadOfferingScore[]>;
}): WorkloadOfferingScore | null {
  const offeringScores = params.scoreIndex.get(params.offeringId);
  if (!offeringScores) {
    return null;
  }

  const matching = offeringScores.filter((score) => score.workload_id === params.workloadId);
  if (matching.length === 0) {
    return null;
  }
  if (matching.length !== 1) {
    throw new Error(
      `Expected exactly one workload score for offering_id "${params.offeringId}" and workload "${params.workloadId}".`,
    );
  }
  return matching[0]!;
}

function sortRouteCandidates(params: {
  offeringIds: string[];
  workloadId: WorkloadId;
  scoreIndex: Map<string, WorkloadOfferingScore[]>;
  promotionIndex: Map<string, PromotionRow>;
}): string[] {
  return [...params.offeringIds]
    .filter((offeringId) =>
      workloadScoreForOffering({
        offeringId,
        workloadId: params.workloadId,
        scoreIndex: params.scoreIndex,
      }) != null)
    .sort((a, b) => {
    const scoreA = workloadScoreForOffering({
      offeringId: a,
      workloadId: params.workloadId,
      scoreIndex: params.scoreIndex,
    })!;
    const scoreB = workloadScoreForOffering({
      offeringId: b,
      workloadId: params.workloadId,
      scoreIndex: params.scoreIndex,
    })!;
    if (scoreB.score !== scoreA.score) {
      return scoreB.score - scoreA.score;
    }

    const averageA = params.promotionIndex.get(a)?.average_workload_score ?? 0;
    const averageB = params.promotionIndex.get(b)?.average_workload_score ?? 0;
    if (averageB !== averageA) {
      return averageB - averageA;
    }

    return a.localeCompare(b);
  });
}

function allWorkloadIds(scores: ScoreArtifact): WorkloadId[] {
  const fromProfiles = scores.workload_profiles.map((profile) => profile.id);
  if (fromProfiles.length > 0) {
    return [...new Set(fromProfiles)].sort((a, b) => a.localeCompare(b));
  }

  const workloadIds = new Set<WorkloadId>();
  for (const score of scores.scores) {
    workloadIds.add(score.workload_id);
  }
  return [...workloadIds].sort((a, b) => a.localeCompare(b));
}

function buildDecision(params: {
  generatedAt: string;
  workloadId: WorkloadId;
  activeCandidates: string[];
  backupCandidates: string[];
  scoreIndex: Map<string, WorkloadOfferingScore[]>;
  promotionIndex: Map<string, PromotionRow>;
  telemetryIndex: Map<string, TelemetryRollup>;
}): RoutingDecision {
  const rankedActive = sortRouteCandidates({
    offeringIds: params.activeCandidates,
    workloadId: params.workloadId,
    scoreIndex: params.scoreIndex,
    promotionIndex: params.promotionIndex,
  });
  const rankedBackup = sortRouteCandidates({
    offeringIds: params.backupCandidates,
    workloadId: params.workloadId,
    scoreIndex: params.scoreIndex,
    promotionIndex: params.promotionIndex,
  });

  const selectedOfferingId = rankedActive[0] ?? null;
  const selectedPromotion = selectedOfferingId ? params.promotionIndex.get(selectedOfferingId) ?? null : null;
  const selectedScore = selectedOfferingId
    ? workloadScoreForOffering({
      offeringId: selectedOfferingId,
      workloadId: params.workloadId,
      scoreIndex: params.scoreIndex,
    })
    : null;
  const fallbackChain = [
    ...rankedActive.filter((offeringId) => offeringId !== selectedOfferingId),
    ...rankedBackup,
  ];

  const reasonCodes: RoutingReasonCode[] = [];
  const coverageSummary = {
    active_legal_offering_count: params.activeCandidates.length,
    active_scored_offering_count: rankedActive.length,
    backup_legal_offering_count: params.backupCandidates.length,
    backup_scored_offering_count: rankedBackup.length,
  };
  if (!selectedOfferingId) {
    reasonCodes.push("no_active_offering_available");
    if (params.activeCandidates.length === 0) {
      reasonCodes.push("active_pool_empty_for_workload");
    } else {
      reasonCodes.push("no_scored_active_offering_for_workload");
    }
  } else {
    reasonCodes.push("selected_best_active_offering");
    if (rankedBackup.length > 0) {
      reasonCodes.push("selected_with_backup_fallbacks");
    }
  }

  return {
    decision_id: buildDecisionId({
      generatedAt: params.generatedAt,
      workloadId: params.workloadId,
      selectedOfferingId,
    }),
    workload_id: params.workloadId,
    selected_offering_id: selectedOfferingId,
    selected_provider_id: selectedPromotion?.provider_id ?? null,
    selected_model_id: selectedPromotion?.model_id ?? null,
    live_routing_score: selectedScore ? round(selectedScore.score) : null,
    fallback_chain: fallbackChain,
    selected_pool: selectedPromotion?.assigned_pool ?? null,
    allowed_actions: selectedPromotion?.allowed_actions ?? [],
    reason_codes: reasonCodes,
    coverage_summary: coverageSummary,
    freshness_summary: {
      selected_offering: selectedOfferingId ? params.telemetryIndex.get(selectedOfferingId)?.freshness_class ?? null : null,
      fallback_chain: Object.fromEntries(
        fallbackChain.map((offeringId) => [offeringId, params.telemetryIndex.get(offeringId)?.freshness_class ?? null]),
      ),
    },
    score_summary: {
      workload_score: selectedScore ? round(selectedScore.score) : null,
      best_workload_score: selectedPromotion?.best_workload_score ?? null,
      average_workload_score: selectedPromotion?.average_workload_score ?? null,
    },
    created_at: params.generatedAt,
  };
}

export function buildRoutingArtifact(params: RoutingBuildParams): RoutingArtifact {
  const scoreIndex = createScoreIndex(params.scores);
  const telemetryIndex = createTelemetryIndex(params.telemetry);
  const promotionIndex = createPromotionIndex(params.promotion);

  for (const offeringId of promotionIndex.keys()) {
    if (!scoreIndex.has(offeringId)) {
      throw new Error(`Promotion offering_id "${offeringId}" is missing from the score artifact.`);
    }
  }

  for (const offeringId of telemetryIndex.keys()) {
    if (!promotionIndex.has(offeringId)) {
      throw new Error(`Telemetry offering_id "${offeringId}" is missing from the promotion artifact.`);
    }
  }

  const activeCandidates = params.promotion.rows
    .filter((row) => row.assigned_pool === "active")
    .map((row) => row.offering_id);
  const backupCandidates = params.promotion.rows
    .filter((row) => row.assigned_pool === "backup")
    .map((row) => row.offering_id);

  const decisions = allWorkloadIds(params.scores)
    .map((workloadId) =>
      buildDecision({
        generatedAt: params.generatedAt,
        workloadId,
        activeCandidates,
        backupCandidates,
        scoreIndex,
        promotionIndex,
        telemetryIndex,
      })
    )
    .sort((a, b) => a.workload_id.localeCompare(b.workload_id));

  return {
    generated_at: params.generatedAt,
    score_generated_at: params.scores.generated_at,
    telemetry_generated_at: params.telemetry.generated_at,
    promotion_generated_at: params.promotion.generated_at,
    routing_policy_version: ROUTING_POLICY_VERSION,
    decisions,
  };
}
