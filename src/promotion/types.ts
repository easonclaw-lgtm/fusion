import type { ScoreArtifact, WorkloadId } from "../evaluation/index.js";
import type { TelemetryArtifact, TelemetryFreshnessClass } from "../telemetry/index.js";

export type PromotionPool = "active" | "backup" | "candidate" | "quarantine";

export type PromotionAllowedAction = "set" | "set-agent" | "switch";

export type PromotionReasonCode =
  | "meets_active_thresholds"
  | "meets_backup_thresholds"
  | "missing_telemetry"
  | "stale_telemetry"
  | "expired_telemetry"
  | "score_below_backup_threshold"
  | "reliability_below_minimum";

export type PromotionRow = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  assigned_pool: PromotionPool;
  allowed_actions: PromotionAllowedAction[];
  reason_codes: PromotionReasonCode[];
  workload_coverage?: {
    supported_workload_ids: WorkloadId[];
    unknown_workload_ids: WorkloadId[];
  };
  best_workload_id: WorkloadId;
  best_workload_score: number;
  average_workload_score: number;
  score_count: number;
  freshness_class: TelemetryFreshnessClass | null;
  sample_count: number | null;
  success_rate: number | null;
  timeout_rate: number | null;
};

export type PromotionArtifact = {
  generated_at: string;
  score_generated_at: string;
  telemetry_generated_at: string;
  promotion_policy_version: string;
  pool_counts: Record<PromotionPool, number>;
  rows: PromotionRow[];
};

export type PromotionBuildParams = {
  generatedAt: string;
  scores: ScoreArtifact;
  telemetry: TelemetryArtifact;
};
