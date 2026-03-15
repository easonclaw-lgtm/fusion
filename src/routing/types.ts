import type { ScoreArtifact, WorkloadId } from "../evaluation/index.js";
import type { PromotionAllowedAction, PromotionArtifact, PromotionPool } from "../promotion/index.js";
import type { TelemetryArtifact, TelemetryFreshnessClass } from "../telemetry/index.js";

export type RoutingReasonCode =
  | "selected_best_active_offering"
  | "selected_with_backup_fallbacks"
  | "no_active_offering_available"
  | "active_pool_empty_for_workload"
  | "no_scored_active_offering_for_workload";

export type RoutingDecision = {
  decision_id: string;
  workload_id: WorkloadId;
  selected_offering_id: string | null;
  selected_provider_id: string | null;
  selected_model_id: string | null;
  live_routing_score: number | null;
  fallback_chain: string[];
  selected_pool: PromotionPool | null;
  allowed_actions: PromotionAllowedAction[];
  reason_codes: RoutingReasonCode[];
  coverage_summary?: {
    active_legal_offering_count: number;
    active_scored_offering_count: number;
    backup_legal_offering_count: number;
    backup_scored_offering_count: number;
  };
  freshness_summary: {
    selected_offering: TelemetryFreshnessClass | null;
    fallback_chain: Record<string, TelemetryFreshnessClass | null>;
  };
  score_summary: {
    workload_score: number | null;
    best_workload_score: number | null;
    average_workload_score: number | null;
  };
  created_at: string;
};

export type RoutingArtifact = {
  generated_at: string;
  score_generated_at: string;
  telemetry_generated_at: string;
  promotion_generated_at: string;
  routing_policy_version: string;
  decisions: RoutingDecision[];
};

export type RoutingBuildParams = {
  generatedAt: string;
  scores: ScoreArtifact;
  telemetry: TelemetryArtifact;
  promotion: PromotionArtifact;
};
