import type { RegistryArtifact } from "../registry/index.js";

export type WorkloadId =
  | "general"
  | "coding"
  | "agentic_tools"
  | "math_reasoning"
  | "multilingual"
  | "long_context";

export const ALL_WORKLOAD_IDS: WorkloadId[] = [
  "general",
  "coding",
  "agentic_tools",
  "math_reasoning",
  "multilingual",
  "long_context",
];

export type CapabilityFeatureInput = Partial<Record<WorkloadId, number>>;

export type ThroughputProfileInput = {
  rpm_ceiling?: number | null;
  tpm_ceiling?: number | null;
  concurrency_ceiling?: number | null;
  burst_score?: number | null;
};

export type EvaluationInputRecord = {
  offering_id: string;
  capability_features: CapabilityFeatureInput;
  confidence: number;
  provider_throughput_profile: ThroughputProfileInput;
  compatibility_prior: number;
  evidence?: {
    source_ids?: string[];
    benchmark_families?: string[];
  };
};

export type EvaluationInputSourceArtifactType = "fusion.evaluation_input.v1";

export type EvaluationInputSourceArtifactProducer = {
  name: string;
  kind: string;
  version?: string;
};

export type EvaluationInputSourceArtifact = {
  artifact_type: EvaluationInputSourceArtifactType;
  generated_at: string;
  producer: EvaluationInputSourceArtifactProducer;
  registry_generated_at?: string;
  source_artifacts?: string[];
  notes?: string[];
  records: EvaluationInputRecord[];
};

export type NormalizedCapabilityFeatures = Partial<Record<WorkloadId, number>>;

export type ProviderThroughputProfile = {
  rpm_ceiling: number | null;
  tpm_ceiling: number | null;
  concurrency_ceiling: number | null;
  burst_score: number | null;
  normalized_score: number;
};

export type EvaluationRecord = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  capability_features: NormalizedCapabilityFeatures;
  workload_coverage?: {
    supported_workload_ids: WorkloadId[];
    unknown_workload_ids: WorkloadId[];
  };
  confidence: number;
  provider_throughput_profile: ProviderThroughputProfile;
  compatibility_prior: number;
  evidence: {
    source_ids: string[];
    benchmark_families: string[];
  };
};

export type EvaluationArtifact = {
  generated_at: string;
  registry_generated_at: string;
  evaluations: EvaluationRecord[];
};

export type WorkloadProfile = {
  id: WorkloadId;
  display_name: string;
  capability_dimension: WorkloadId;
  weights: {
    capability: number;
    confidence: number;
    provider_throughput: number;
    compatibility_prior: number;
  };
};

export type WorkloadOfferingScore = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  workload_id: WorkloadId;
  score: number;
  breakdown: {
    capability: number;
    confidence: number;
    provider_throughput: number;
    compatibility_prior: number;
  };
  policy_version: string;
  evidence_snapshot_id: string;
};

export type ScoreArtifact = {
  generated_at: string;
  policy_version: string;
  evaluation_generated_at: string;
  workload_profiles: WorkloadProfile[];
  scores: WorkloadOfferingScore[];
};

export type EvaluationBuildParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  records: EvaluationInputRecord[];
};
