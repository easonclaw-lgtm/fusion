import type { RegistryArtifact } from "../registry/index.js";

export type TelemetryFreshnessClass = "fresh" | "warm" | "stale" | "expired";

export type TelemetryRecordInput = {
  record_id: string;
  offering_id: string;
  probe_timestamp: string;
  latency_ms?: number | null;
  success: boolean;
  timeout: boolean;
  error_class?: string | null;
  runtime_context_ref?: string | null;
};

export type TelemetryRecord = {
  record_id: string;
  offering_id: string;
  probe_timestamp: string;
  latency_ms: number | null;
  success: boolean;
  timeout: boolean;
  error_class: string | null;
  runtime_context_ref: string | null;
};

export type TelemetryRollup = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  sample_count: number;
  successful_sample_count: number;
  failure_count: number;
  timeout_count: number;
  success_rate: number;
  timeout_rate: number;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
  last_probe_at: string | null;
  last_successful_probe_at: string | null;
  freshness_class: TelemetryFreshnessClass;
  recent_error_classes: string[];
};

export type TelemetryArtifact = {
  generated_at: string;
  registry_generated_at: string;
  rollup_policy_version: string;
  rollups: TelemetryRollup[];
};

export type TelemetryBuildParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  records: TelemetryRecordInput[];
};
