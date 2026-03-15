import type { NvidiaDiscoveryInputMode, NvidiaDiscoveryMetadata } from "../discovery-nvidia/index.js";
import type {
  CapabilityFeatureInput,
  EvaluationInputSourceArtifact,
  ThroughputProfileInput,
  WorkloadId,
} from "../evaluation/index.js";

export const NVIDIA_MODEL_CARD_EVIDENCE_ARTIFACT_TYPE = "fusion.evaluation_nvidia_model_card_evidence.v1";
export const NVIDIA_MODEL_CARD_EVIDENCE_ADAPTER_VERSION = "fusion-evaluation-nvidia-model-card-evidence-v1";

export const ARTIFICIAL_ANALYSIS_EVIDENCE_ARTIFACT_TYPE = "fusion.evaluation_artificial_analysis_evidence.v1";
export const ARTIFICIAL_ANALYSIS_EVIDENCE_ADAPTER_VERSION = "fusion-evaluation-artificial-analysis-evidence-v1";

export const SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE = "fusion.evaluation_semantic_analysis_evidence.v1";
export const SEMANTIC_ANALYSIS_EVIDENCE_ADAPTER_VERSION = "fusion-evaluation-semantic-analysis-evidence-v1";

export const EVALUATION_PRODUCER_VERSION = "fusion-evaluation-producer-v1";

export type EvaluationEvidenceSupportStatus = "explicit_signal" | "not_stated" | "unsupported";

export type NvidiaPageEvidenceFetchStatus = "fetched" | "missing_url" | "fetch_failed" | "not_fetched";
export type NvidiaPageEvidenceContextWindowSource = "meta_description" | "page_text" | "none";

export type NvidiaPageEvidenceCapabilityHintKey =
  | "coding"
  | "reasoning"
  | "math"
  | "multimodal"
  | "agent_ready"
  | "text_only"
  | "multilingual";

export type ArtificialAnalysisSourceSurfaceKind = "api_v2_llms_models" | "model_page";

export type ArtificialAnalysisSourceSurface = {
  kind: ArtificialAnalysisSourceSurfaceKind;
  url: string;
};

export type ArtificialAnalysisPageEvidenceFetchStatus = "fetched" | "missing_url" | "fetch_failed" | "not_fetched";

export type ArtificialAnalysisBenchmarkFieldName =
  | "intelligence_index"
  | "coding_index"
  | "math_index"
  | "agentic_index"
  | "long_context_index"
  | "multilingual_index"
  | "livecodebench"
  | "scicode"
  | "aime"
  | "gpqa"
  | "ifbench"
  | "terminalbench_hard"
  | "aa_lcr";

export type ArtificialAnalysisPageEvidence = {
  fetch_status: ArtificialAnalysisPageEvidenceFetchStatus;
  page_url: string | null;
  canonical_url: string | null;
  page_title: string | null;
  meta_description: string | null;
  page_fetch_error: string | null;
  context_window: number | null;
  input_modalities: string[];
  output_modalities: string[];
  is_multimodal: boolean | null;
  provider_count: number | null;
  evidence_snippets: string[];
};

export type ArtificialAnalysisApiEvidence = {
  aa_model_id: string | null;
  model_name: string | null;
  aa_model_slug: string;
  creator_name: string | null;
  creator_slug: string | null;
  host_api_ids: string[];
  intelligence_index: number | null;
  coding_index: number | null;
  math_index: number | null;
  agentic_index: number | null;
  long_context_index: number | null;
  multilingual_index: number | null;
  multilingual_scores_present: boolean;
  median_output_speed: number | null;
  price_1m_input_tokens: number | null;
  price_1m_output_tokens: number | null;
  benchmark_fields_present: ArtificialAnalysisBenchmarkFieldName[];
};

export type NvidiaModelCardPageEvidence = {
  fetch_status: NvidiaPageEvidenceFetchStatus;
  page_url: string | null;
  canonical_url: string | null;
  page_title: string | null;
  meta_description: string | null;
  page_fetch_error: string | null;
  extracted_phrases: string[];
  capability_hints: Record<NvidiaPageEvidenceCapabilityHintKey, EvaluationEvidenceSupportStatus>;
  context_window: number | null;
  context_window_source: NvidiaPageEvidenceContextWindowSource;
  page_labels: string[];
  evidence_snippets: string[];
};

export type EvaluationSourceArtifactProducer = {
  name: string;
  kind: string;
  version?: string;
};

export type NvidiaModelCardEvidenceArtifact = {
  artifact_type: typeof NVIDIA_MODEL_CARD_EVIDENCE_ARTIFACT_TYPE;
  generated_at: string;
  registry_generated_at: string;
  adapter: EvaluationSourceArtifactProducer;
  input_mode: NvidiaDiscoveryInputMode;
  source_url: string | null;
  record_count: number;
  unmapped_record_count: number;
  records: NvidiaModelCardEvidenceRecord[];
};

export type NvidiaModelCardEvidenceRecord = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  source_id: string;
  model_card_url: string | null;
  card_extracted: boolean;
  page_evidence: NvidiaModelCardPageEvidence;
  facts: {
    family: string;
    input_type: NvidiaDiscoveryMetadata["input_type"];
    availability: boolean;
    context_window: number | null;
    context_window_source: "explicit" | "fallback" | "page_phrase" | "none";
    max_output_tokens: number | null;
    max_output_tokens_source: "explicit" | "fallback" | "none";
    supports_tools: boolean | null;
    reasoning: boolean | null;
    language_support: NvidiaDiscoveryMetadata["language_support"] | null;
    parser_quirks: string[];
  };
  support: {
    capability_dimensions: Record<WorkloadId, EvaluationEvidenceSupportStatus>;
    confidence: EvaluationEvidenceSupportStatus;
    compatibility_prior: EvaluationEvidenceSupportStatus;
  };
};

export type ArtificialAnalysisEvidenceArtifact = {
  artifact_type: typeof ARTIFICIAL_ANALYSIS_EVIDENCE_ARTIFACT_TYPE;
  generated_at: string;
  registry_generated_at: string;
  adapter: EvaluationSourceArtifactProducer;
  source_surfaces: ArtificialAnalysisSourceSurface[];
  record_count: number;
  unmapped_record_count: number;
  records: ArtificialAnalysisEvidenceRecord[];
};

export type ArtificialAnalysisEvidenceRecord = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  source_id: string;
  source_ids: string[];
  model_page_url: string | null;
  api_evidence: ArtificialAnalysisApiEvidence;
  page_evidence: ArtificialAnalysisPageEvidence;
  support: {
    capability_dimensions: Record<WorkloadId, EvaluationEvidenceSupportStatus>;
  };
};

export type SemanticAnalysisKind = "manual" | "ai_assisted" | "rule_based";

export type SemanticAnalysisEvidenceInputRecord = {
  offering_id: string;
  capability_features: CapabilityFeatureInput;
  confidence: number;
  compatibility_prior: number;
  provider_throughput_profile?: ThroughputProfileInput;
  analysis: {
    analysis_kind: SemanticAnalysisKind;
    summary: string;
    source_ids?: string[];
    benchmark_families?: string[];
    uncertainty_flags?: string[];
    advisory_artifact_ids?: string[];
  };
};

export type SemanticAnalysisEvidenceInputArtifact = {
  artifact_type: typeof SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE;
  generated_at: string;
  producer: EvaluationSourceArtifactProducer;
  source_artifacts?: string[];
  notes?: string[];
  records: SemanticAnalysisEvidenceInputRecord[];
};

export type SemanticAnalysisEvidenceArtifact = {
  artifact_type: typeof SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE;
  generated_at: string;
  registry_generated_at: string;
  adapter: EvaluationSourceArtifactProducer;
  source_artifacts: string[];
  notes: string[];
  record_count: number;
  records: SemanticAnalysisEvidenceRecord[];
};

export type SemanticAnalysisEvidenceRecord = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  capability_features: CapabilityFeatureInput;
  confidence: number;
  compatibility_prior: number;
  provider_throughput_profile: ThroughputProfileInput;
  analysis: {
    analysis_kind: SemanticAnalysisKind;
    summary: string;
    source_ids: string[];
    benchmark_families: string[];
    uncertainty_flags: string[];
    advisory_artifact_ids: string[];
  };
};

export type EvaluationProducerArtifact = EvaluationInputSourceArtifact;

export type EvaluationProducerResult = {
  artifact: EvaluationProducerArtifact;
  eligible_record_count: number;
  omitted_offering_ids: string[];
};
