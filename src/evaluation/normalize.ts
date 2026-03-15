import type {
  CapabilityFeatureInput,
  NormalizedCapabilityFeatures,
  ProviderThroughputProfile,
  ThroughputProfileInput,
  WorkloadId,
} from "./types.js";
import { ALL_WORKLOAD_IDS as WORKLOAD_IDS } from "./types.js";

function round(value: number): number {
  return Number(value.toFixed(6));
}

export function normalizeScoreInput(value: number, fieldName: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${fieldName} must be a finite number.`);
  }
  if (value < 0 || value > 100) {
    throw new Error(`${fieldName} must be between 0 and 100.`);
  }
  return round(value / 100);
}

export function normalizeCapabilityFeatures(input: CapabilityFeatureInput): NormalizedCapabilityFeatures {
  const entries = WORKLOAD_IDS.flatMap((workloadId) => {
    const value = input[workloadId];
    if (value == null) {
      return [];
    }
    return [[workloadId, normalizeScoreInput(value, `capability_features.${workloadId}`)] as const];
  });

  if (entries.length === 0) {
    throw new Error("At least one capability_features.<workload> value is required.");
  }

  return Object.fromEntries(entries) as NormalizedCapabilityFeatures;
}

function normalizeNonNegativeNullable(value: number | null | undefined, fieldName: string): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be null or a non-negative finite number.`);
  }
  return value;
}

export function normalizeThroughputProfile(input: ThroughputProfileInput): ProviderThroughputProfile {
  const rpm = normalizeNonNegativeNullable(input.rpm_ceiling, "provider_throughput_profile.rpm_ceiling");
  const tpm = normalizeNonNegativeNullable(input.tpm_ceiling, "provider_throughput_profile.tpm_ceiling");
  const concurrency = normalizeNonNegativeNullable(
    input.concurrency_ceiling,
    "provider_throughput_profile.concurrency_ceiling",
  );
  const burst = input.burst_score == null
    ? null
    : normalizeScoreInput(input.burst_score, "provider_throughput_profile.burst_score");

  const components = [
    rpm != null ? Math.min(rpm / 1000, 1) : null,
    tpm != null ? Math.min(tpm / 1_000_000, 1) : null,
    concurrency != null ? Math.min(concurrency / 100, 1) : null,
    burst,
  ].filter((value): value is number => value != null);

  const normalizedScore = components.length > 0
    ? round(components.reduce((sum, value) => sum + value, 0) / components.length)
    : 0.5;

  return {
    rpm_ceiling: rpm,
    tpm_ceiling: tpm,
    concurrency_ceiling: concurrency,
    burst_score: burst,
    normalized_score: normalizedScore,
  };
}

export function roundScore(value: number): number {
  return round(value);
}

export function buildWorkloadCoverageSummary(capabilityFeatures: Partial<Record<WorkloadId, number>>): {
  supported_workload_ids: WorkloadId[];
  unknown_workload_ids: WorkloadId[];
} {
  const supportedWorkloadIds = WORKLOAD_IDS.filter((workloadId) => capabilityFeatures[workloadId] != null);
  return {
    supported_workload_ids: supportedWorkloadIds,
    unknown_workload_ids: WORKLOAD_IDS.filter((workloadId) => !supportedWorkloadIds.includes(workloadId)),
  };
}
