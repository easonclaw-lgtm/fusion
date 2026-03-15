import type { CapabilityFeatureInput, ThroughputProfileInput } from "../evaluation/index.js";
import type { NvidiaModelCardEvidenceRecord } from "../evaluation-evidence/index.js";
import type { RegistryArtifact } from "../registry/index.js";

export const SEMANTIC_ANALYSIS_PRODUCER_VERSION = "fusion-evaluation-semantic-analysis-producer-v1";
export const FAKE_SEMANTIC_ANALYSIS_BACKEND_VERSION = "fake-evaluation-semantic-analysis-v1";
export const GEMINI_SEMANTIC_ANALYSIS_BACKEND_VERSION = "gemini-evaluation-semantic-analysis-v1";

export type SemanticAnalysisProducerBackendInput = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  registry_model: RegistryArtifact["models"][number] | null;
  nvidia_evidence: NvidiaModelCardEvidenceRecord;
};

export type SemanticAnalysisProducerBackendEmitResult = {
  action: "emit";
  capability_features: CapabilityFeatureInput;
  confidence: number;
  compatibility_prior: number;
  provider_throughput_profile?: ThroughputProfileInput;
  summary: string;
  uncertainty_flags?: string[];
  benchmark_families?: string[];
};

export type SemanticAnalysisProducerBackendOmitResult = {
  action: "omit";
  omission_reason: string;
  summary?: string;
  uncertainty_flags?: string[];
};

export type SemanticAnalysisProducerBackendResult =
  | SemanticAnalysisProducerBackendEmitResult
  | SemanticAnalysisProducerBackendOmitResult;

export type SemanticAnalysisProducerBackend = {
  backend_provider: string;
  backend_model_id: string;
  backend_version: string;
  analysis_kind: "ai_assisted" | "rule_based";
  analyzeRow(input: SemanticAnalysisProducerBackendInput): Promise<SemanticAnalysisProducerBackendResult>;
};

export type SemanticAnalysisProducerBuildParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  nvidiaEvidencePath: string;
  nvidiaEvidenceRecords: NvidiaModelCardEvidenceRecord[];
  offeringIds: string[];
  backend: SemanticAnalysisProducerBackend;
};

export type SemanticAnalysisProducerBuildResult = {
  selected_offering_count: number;
  emitted_record_count: number;
  omitted_offering_ids: string[];
  omission_reasons: Record<string, string>;
  semanticInput: {
    artifact_type: "fusion.evaluation_semantic_analysis_evidence.v1";
    generated_at: string;
    producer: {
      name: string;
      kind: string;
      version: string;
    };
    source_artifacts: string[];
    notes: string[];
    records: Array<{
      offering_id: string;
      capability_features: CapabilityFeatureInput;
      confidence: number;
      compatibility_prior: number;
      provider_throughput_profile?: ThroughputProfileInput;
      analysis: {
        analysis_kind: "manual" | "ai_assisted" | "rule_based";
        summary: string;
        source_ids: string[];
        benchmark_families?: string[];
        uncertainty_flags?: string[];
        advisory_artifact_ids?: string[];
      };
    }>;
  };
};
