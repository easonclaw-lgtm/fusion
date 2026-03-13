import type { NvidiaDiscoveryInputMode, NvidiaDiscoveryMetadata } from "../discovery-nvidia/index.js";

export const AI_DISCOVERY_ADVISORY_POLICY_VERSION = "ai-discovery-advisory-v1";
export const FAKE_AI_DISCOVERY_BACKEND_VERSION = "fake-ai-discovery-advisory-v1";
export const GEMINI_AI_DISCOVERY_BACKEND_VERSION = "gemini-ai-discovery-advisory-v1";

export type DiscoveryAdvisoryType = "nvidia_discovery_semantic_review";
export type DiscoveryAdvisoryRuntimeMode = "local_text_json";
export type DiscoveryAdvisorySelectionPolicy = "flagged_rows_only";
export type DiscoveryAdvisoryRunStatus = "completed" | "partial" | "failed" | "skipped";
export type DiscoveryAdvisoryRowStatus =
  | "advised"
  | "skipped_rate_limited"
  | "skipped_invalid_input"
  | "failed_backend_error";
export type DiscoveryAdvisoryConfidenceLabel = "low" | "medium" | "high" | "unknown";
export type DiscoveryAdvisorySubjectType = "nvidia_discovery_model";
export type DiscoveryAdvisoryRecommendedAction =
  | "keep_parser_output"
  | "human_review"
  | "add_parser_rule_candidate"
  | "insufficient_signal";
export type DiscoveryTaskFamilyHint =
  | "text_generation"
  | "image_generation"
  | "speech_to_text"
  | "text_to_speech"
  | "ocr_document"
  | "embedding"
  | "multimodal_understanding"
  | "unknown";
export type DiscoveryInputType = "text" | "multimodal" | "audio" | "vision";
export type DiscoveryAdvisoryDisagreementField =
  | "recommended_input_type"
  | "recommended_modalities"
  | "task_family_hint";

export type DiscoveryAdvisoryCurrentState = {
  model_name: string;
  api_model_id: string | null;
  deterministic_input_type: DiscoveryInputType | null;
  deterministic_modalities: string[];
  parser_quirks: string[];
  card_extracted: boolean | null;
  source_hints: string[];
  selection_reasons: string[];
};

export type DiscoveryAdvisoryAssessment = {
  recommended_input_type: DiscoveryInputType | null;
  recommended_modalities: string[] | null;
  task_family_hint: DiscoveryTaskFamilyHint | null;
  explanation: string | null;
};

export type DiscoveryAdvisoryRow = {
  advisory_id: string;
  subject_type: DiscoveryAdvisorySubjectType;
  source_id: string;
  provider_id: "nvidia";
  model_id: string;
  row_status: DiscoveryAdvisoryRowStatus;
  current_state: DiscoveryAdvisoryCurrentState;
  ai_assessment: DiscoveryAdvisoryAssessment;
  confidence: number | null;
  confidence_label: DiscoveryAdvisoryConfidenceLabel;
  uncertainty_flags: string[];
  disagreement_fields: DiscoveryAdvisoryDisagreementField[];
  recommended_action: DiscoveryAdvisoryRecommendedAction;
  backend_error: string | null;
};

export type DiscoveryAdvisoryArtifact = {
  generated_at: string;
  advisory_run_id: string;
  advisory_policy_version: typeof AI_DISCOVERY_ADVISORY_POLICY_VERSION;
  advisory_type: DiscoveryAdvisoryType;
  run_status: DiscoveryAdvisoryRunStatus;
  runtime_mode: DiscoveryAdvisoryRuntimeMode;
  input_summary: {
    input_mode: NvidiaDiscoveryInputMode;
    source_url: string | null;
    selection_policy: DiscoveryAdvisorySelectionPolicy;
    requested_row_count: number;
    selected_row_count: number;
    advised_row_count: number;
    skipped_row_count: number;
    failed_row_count: number;
  };
  advisory_backend: {
    advisory_backend_provider: string;
    advisory_backend_model_id: string;
    advisory_backend_version: string;
    tool_calling_enabled: false;
  };
  rows: DiscoveryAdvisoryRow[];
  summary: {
    row_count: number;
    advised_count: number;
    skipped_count: number;
    failed_count: number;
    disagreement_count: number;
    high_confidence_disagreement_count: number;
  };
};

export type DiscoveryAdvisoryBackendMetadata = DiscoveryAdvisoryArtifact["advisory_backend"];

export type DiscoverySemanticAdvisoryBackendInput = {
  source_id: string;
  provider_id: "nvidia";
  model_id: string;
  nvidia_metadata: NvidiaDiscoveryMetadata;
  current_state: DiscoveryAdvisoryCurrentState;
};

export type DiscoverySemanticAdvisoryBackendResult = {
  recommended_input_type: DiscoveryInputType | null;
  recommended_modalities: string[] | null;
  task_family_hint: DiscoveryTaskFamilyHint | null;
  explanation: string | null;
  confidence: number | null;
  uncertainty_flags?: string[];
};

export type DiscoverySemanticAdvisoryBackend = DiscoveryAdvisoryBackendMetadata & {
  adviseRow(input: DiscoverySemanticAdvisoryBackendInput): Promise<DiscoverySemanticAdvisoryBackendResult>;
};

export type DiscoveryAdvisoryBuildParams = {
  generatedAt: string;
  metadata: NvidiaDiscoveryMetadata[];
  inputMode: NvidiaDiscoveryInputMode;
  sourceUrl?: string | null;
  backend: DiscoverySemanticAdvisoryBackend;
  maxRows?: number;
};

export type FlaggedDiscoveryAdvisoryRowInput = {
  source_id: string;
  provider_id: "nvidia";
  model_id: string;
  nvidia_metadata: NvidiaDiscoveryMetadata;
  current_state: DiscoveryAdvisoryCurrentState;
};
