import {
  mapNvidiaMetadataToRegistrySourceRecords,
  normalizeNvidiaDiscoveryMetadataEntries,
  type NvidiaDiscoveryMetadata,
} from "../discovery-nvidia/index.js";
import {
  AI_DISCOVERY_ADVISORY_POLICY_VERSION,
  type DiscoveryAdvisoryArtifact,
  type DiscoveryAdvisoryAssessment,
  type DiscoveryAdvisoryBuildParams,
  type DiscoveryAdvisoryConfidenceLabel,
  type DiscoveryAdvisoryCurrentState,
  type DiscoveryAdvisoryDisagreementField,
  type DiscoveryAdvisoryRecommendedAction,
  type DiscoveryAdvisoryRow,
  type DiscoveryAdvisoryRowStatus,
  type DiscoveryInputType,
  type DiscoverySemanticAdvisoryBackendResult,
  type DiscoveryTaskFamilyHint,
  type FlaggedDiscoveryAdvisoryRowInput,
} from "./types.js";
import {
  AdvisoryBackendExecutionError,
  AdvisoryInvalidInputError,
  AdvisoryRateLimitError,
} from "./backend.js";

const KEYWORD_HINTS: Array<{ needle: string; hint: string }> = [
  { needle: "whisper", hint: "name_contains_whisper" },
  { needle: "tts", hint: "name_contains_tts" },
  { needle: "asr", hint: "name_contains_asr" },
  { needle: "ocr", hint: "name_contains_ocr" },
  { needle: "vision", hint: "name_contains_vision" },
  { needle: "embed-vl", hint: "name_contains_vl" },
  { needle: "vl", hint: "name_contains_vl" },
  { needle: "flux", hint: "name_contains_flux" },
  { needle: "diffusion", hint: "name_contains_diffusion" },
  { needle: "embedding", hint: "name_contains_embedding" },
  { needle: "speech", hint: "name_contains_speech" },
];

const SELECTION_REASON_PRIORITY: Record<string, number> = {
  likely_non_text_classified_as_text: 400,
  conflicting_name_metadata_hints: 250,
  keyword_parser_suspicion: 100,
  weak_or_missing_metadata: 10,
};

const SOURCE_HINT_PRIORITY: Record<string, number> = {
  name_contains_whisper: 180,
  name_contains_asr: 170,
  name_contains_speech: 160,
  name_contains_tts: 150,
  name_contains_ocr: 220,
  name_contains_vl: 210,
  name_contains_vision: 190,
  name_contains_flux: 140,
  name_contains_diffusion: 140,
  name_contains_embedding: 130,
};

function normalizeStringArray(values: string[] | null | undefined): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter((value) => value.length > 0))]
    .sort((a, b) => a.localeCompare(b));
}

function normalizeModalities(values: string[] | null | undefined): string[] | null {
  if (values == null) {
    return null;
  }
  return normalizeStringArray(values);
}

function confidenceLabelFromValue(value: number | null): DiscoveryAdvisoryConfidenceLabel {
  if (value == null) {
    return "unknown";
  }
  if (value >= 0.8) {
    return "high";
  }
  if (value >= 0.5) {
    return "medium";
  }
  return "low";
}

function currentStateKeyText(metadata: NvidiaDiscoveryMetadata): string {
  return [
    metadata.name,
    metadata.nvidia_id,
    metadata.api_model_id,
    metadata.family,
  ].filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ")
    .toLowerCase();
}

function collectSourceHints(metadata: NvidiaDiscoveryMetadata): string[] {
  const text = currentStateKeyText(metadata);
  return KEYWORD_HINTS
    .filter(({ needle }) => text.includes(needle))
    .map(({ hint }) => hint)
    .filter((hint, index, values) => values.indexOf(hint) === index)
    .sort((a, b) => a.localeCompare(b));
}

function inferHintInputType(sourceHints: string[]): DiscoveryInputType | null {
  if (sourceHints.includes("name_contains_whisper") || sourceHints.includes("name_contains_asr") || sourceHints.includes("name_contains_speech")) {
    return "audio";
  }
  if (sourceHints.includes("name_contains_ocr")) {
    return "vision";
  }
  if (sourceHints.includes("name_contains_vl") || sourceHints.includes("name_contains_vision")) {
    return "multimodal";
  }
  return null;
}

function inferDeterministicTaskFamilyHint(
  metadata: NvidiaDiscoveryMetadata,
  sourceHints: string[],
): DiscoveryTaskFamilyHint {
  if (sourceHints.includes("name_contains_whisper") || sourceHints.includes("name_contains_asr") || sourceHints.includes("name_contains_speech")) {
    return "speech_to_text";
  }
  if (sourceHints.includes("name_contains_tts")) {
    return "text_to_speech";
  }
  if (sourceHints.includes("name_contains_ocr")) {
    return "ocr_document";
  }
  if (sourceHints.includes("name_contains_flux") || sourceHints.includes("name_contains_diffusion")) {
    return "image_generation";
  }
  if (sourceHints.includes("name_contains_embedding") && !sourceHints.includes("name_contains_vl")) {
    return "embedding";
  }
  if (sourceHints.includes("name_contains_vl") || sourceHints.includes("name_contains_vision")) {
    return "multimodal_understanding";
  }
  switch (metadata.input_type) {
    case "text":
      return "text_generation";
    case "multimodal":
    case "vision":
      return "multimodal_understanding";
    case "audio":
      return "speech_to_text";
    default:
      return "unknown";
  }
}

function selectionReasonsForMetadata(metadata: NvidiaDiscoveryMetadata, sourceHints: string[]): string[] {
  const reasons = new Set<string>();
  if (sourceHints.length > 0) {
    reasons.add("keyword_parser_suspicion");
  }
  if (metadata.card_extracted !== true) {
    reasons.add("weak_or_missing_metadata");
  }

  const hintedInputType = inferHintInputType(sourceHints);
  if (hintedInputType && hintedInputType !== metadata.input_type) {
    reasons.add("conflicting_name_metadata_hints");
  }
  if (metadata.input_type === "text" && hintedInputType && hintedInputType !== "text") {
    reasons.add("likely_non_text_classified_as_text");
  }

  return [...reasons].sort((a, b) => a.localeCompare(b));
}

function mapInputTypeToModalities(inputType: NvidiaDiscoveryMetadata["input_type"]): string[] {
  switch (inputType) {
    case "text":
      return ["text"];
    case "multimodal":
      return ["image", "text"];
    case "vision":
      return ["image"];
    case "audio":
      return ["audio"];
  }
}

function buildCurrentState(metadata: NvidiaDiscoveryMetadata, sourceHints: string[], selectionReasons: string[]): DiscoveryAdvisoryCurrentState {
  return {
    model_name: metadata.name,
    api_model_id: metadata.api_model_id ?? null,
    deterministic_input_type: metadata.input_type,
    deterministic_modalities: normalizeStringArray(mapInputTypeToModalities(metadata.input_type)),
    parser_quirks: normalizeStringArray(metadata.parser_quirks),
    card_extracted: metadata.card_extracted ?? null,
    source_hints: sourceHints,
    selection_reasons: selectionReasons,
  };
}

function selectionPriorityScore(sourceHints: string[], selectionReasons: string[]): number {
  const reasonScore = selectionReasons.reduce((total, reason) => total + (SELECTION_REASON_PRIORITY[reason] ?? 0), 0);
  const hintScore = sourceHints.reduce((total, hint) => total + (SOURCE_HINT_PRIORITY[hint] ?? 0), 0);
  return reasonScore + hintScore;
}

function createFlaggedInputRows(metadataEntries: NvidiaDiscoveryMetadata[], maxRows?: number): FlaggedDiscoveryAdvisoryRowInput[] {
  const normalized = normalizeNvidiaDiscoveryMetadataEntries(metadataEntries);
  const recordsByModelId = new Map(
    mapNvidiaMetadataToRegistrySourceRecords(normalized).map((record) => [record.model_id, record] as const),
  );

  const rows = normalized
    .map((metadata) => {
      const sourceHints = collectSourceHints(metadata);
      const selectionReasons = selectionReasonsForMetadata(metadata, sourceHints);
      if (selectionReasons.length === 0) {
        return null;
      }
      const record = recordsByModelId.get(metadata.nvidia_id);
      if (!record) {
        throw new Error(`Missing deterministic discovery record for ${metadata.nvidia_id}.`);
      }
      return {
        source_id: record.source_id,
        provider_id: "nvidia",
        model_id: metadata.nvidia_id,
        nvidia_metadata: metadata,
        current_state: buildCurrentState(metadata, sourceHints, selectionReasons),
        selection_priority_score: selectionPriorityScore(sourceHints, selectionReasons),
      };
    })
    .filter((entry): entry is (FlaggedDiscoveryAdvisoryRowInput & { selection_priority_score: number }) => entry !== null)
    .sort((a, b) =>
      b.selection_priority_score - a.selection_priority_score
      || a.model_id.localeCompare(b.model_id),
    )
    .map(({ selection_priority_score: _selectionPriorityScore, ...row }) => row);

  if (maxRows == null) {
    return rows;
  }
  if (!Number.isInteger(maxRows) || maxRows <= 0) {
    throw new Error("maxRows must be a positive integer when provided.");
  }
  return rows.slice(0, maxRows);
}

export function selectFlaggedNvidiaDiscoveryRows(metadataEntries: NvidiaDiscoveryMetadata[], maxRows?: number): FlaggedDiscoveryAdvisoryRowInput[] {
  return createFlaggedInputRows(metadataEntries, maxRows);
}

function emptyAssessment(): DiscoveryAdvisoryAssessment {
  return {
    recommended_input_type: null,
    recommended_modalities: null,
    task_family_hint: null,
    explanation: null,
  };
}

function normalizeConfidence(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) {
    return null;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return Math.round(value * 1000) / 1000;
}

function buildAssessment(result: DiscoverySemanticAdvisoryBackendResult): DiscoveryAdvisoryAssessment {
  return {
    recommended_input_type: result.recommended_input_type ?? null,
    recommended_modalities: normalizeModalities(result.recommended_modalities),
    task_family_hint: result.task_family_hint ?? null,
    explanation: result.explanation ?? null,
  };
}

function buildUncertaintyFlags(
  currentState: DiscoveryAdvisoryCurrentState,
  confidence: number | null,
  rowStatus: DiscoveryAdvisoryRowStatus,
  backendFlags: string[] | undefined,
): string[] {
  const flags = new Set<string>(backendFlags ?? []);
  if (currentState.card_extracted !== true) {
    flags.add("missing_card_metadata");
  }
  if (currentState.source_hints.length === 0) {
    flags.add("sparse_input");
  }
  if (currentState.selection_reasons.includes("conflicting_name_metadata_hints")) {
    flags.add("conflicting_hints");
  }
  if (currentState.source_hints.length <= 1) {
    flags.add("weak_name_signal");
  }
  if (confidence != null && confidence < 0.5) {
    flags.add("low_backend_confidence");
  }
  if (rowStatus === "skipped_rate_limited") {
    flags.add("rate_limited_context");
  }
  return [...flags].sort((a, b) => a.localeCompare(b));
}

function arraysEqual(left: string[] | null, right: string[] | null): boolean {
  const normalizedLeft = normalizeModalities(left);
  const normalizedRight = normalizeModalities(right);
  if (normalizedLeft == null || normalizedRight == null) {
    return normalizedLeft == null && normalizedRight == null;
  }
  return normalizedLeft.length === normalizedRight.length
    && normalizedLeft.every((value, index) => value === normalizedRight[index]);
}

function computeDisagreementFields(
  currentState: DiscoveryAdvisoryCurrentState,
  aiAssessment: DiscoveryAdvisoryAssessment,
  deterministicTaskFamilyHint: DiscoveryTaskFamilyHint,
): DiscoveryAdvisoryDisagreementField[] {
  const fields = new Set<DiscoveryAdvisoryDisagreementField>();
  if (aiAssessment.recommended_input_type && aiAssessment.recommended_input_type !== currentState.deterministic_input_type) {
    fields.add("recommended_input_type");
  }
  if (aiAssessment.recommended_modalities && !arraysEqual(aiAssessment.recommended_modalities, currentState.deterministic_modalities)) {
    fields.add("recommended_modalities");
  }
  if (aiAssessment.task_family_hint && aiAssessment.task_family_hint !== deterministicTaskFamilyHint) {
    fields.add("task_family_hint");
  }
  return [...fields].sort((a, b) => a.localeCompare(b));
}

function computeRecommendedAction(
  rowStatus: DiscoveryAdvisoryRowStatus,
  aiAssessment: DiscoveryAdvisoryAssessment,
  confidenceLabel: DiscoveryAdvisoryConfidenceLabel,
  disagreementFields: DiscoveryAdvisoryDisagreementField[],
  uncertaintyFlags: string[],
): DiscoveryAdvisoryRecommendedAction {
  if (rowStatus !== "advised") {
    return "insufficient_signal";
  }
  if (disagreementFields.length === 0) {
    return aiAssessment.task_family_hint === "unknown" ? "insufficient_signal" : "keep_parser_output";
  }
  if (
    confidenceLabel === "high"
    && !uncertaintyFlags.includes("missing_card_metadata")
    && !uncertaintyFlags.includes("conflicting_hints")
    && !uncertaintyFlags.includes("sparse_input")
  ) {
    return "add_parser_rule_candidate";
  }
  return "human_review";
}

function advisoryIdForRun(advisoryRunId: string, sourceId: string): string {
  return `${advisoryRunId}:${sourceId}`;
}

function buildArtifact(params: DiscoveryAdvisoryBuildParams, rows: DiscoveryAdvisoryRow[]): DiscoveryAdvisoryArtifact {
  const advisedCount = rows.filter((row) => row.row_status === "advised").length;
  const skippedCount = rows.filter((row) => row.row_status.startsWith("skipped")).length;
  const failedCount = rows.filter((row) => row.row_status === "failed_backend_error").length;
  const disagreementCount = rows.filter((row) => row.disagreement_fields.length > 0).length;
  const highConfidenceDisagreementCount = rows.filter(
    (row) => row.disagreement_fields.length > 0 && row.confidence_label === "high",
  ).length;

  return {
    generated_at: params.generatedAt,
    advisory_run_id: `ai-discovery:${params.generatedAt}`,
    advisory_policy_version: AI_DISCOVERY_ADVISORY_POLICY_VERSION,
    advisory_type: "nvidia_discovery_semantic_review",
    run_status: rows.length === 0 ? "skipped" : advisedCount === rows.length ? "completed" : advisedCount > 0 ? "partial" : "failed",
    runtime_mode: "local_text_json",
    input_summary: {
      input_mode: params.inputMode,
      source_url: typeof params.sourceUrl === "string" && params.sourceUrl.trim().length > 0 ? params.sourceUrl.trim() : null,
      selection_policy: "flagged_rows_only",
      requested_row_count: normalizeNvidiaDiscoveryMetadataEntries(params.metadata).length,
      selected_row_count: rows.length,
      advised_row_count: advisedCount,
      skipped_row_count: skippedCount,
      failed_row_count: failedCount,
    },
    advisory_backend: {
      advisory_backend_provider: params.backend.advisory_backend_provider,
      advisory_backend_model_id: params.backend.advisory_backend_model_id,
      advisory_backend_version: params.backend.advisory_backend_version,
      tool_calling_enabled: false,
    },
    rows,
    summary: {
      row_count: rows.length,
      advised_count: advisedCount,
      skipped_count: skippedCount,
      failed_count: failedCount,
      disagreement_count: disagreementCount,
      high_confidence_disagreement_count: highConfidenceDisagreementCount,
    },
  };
}

function rowFromError(
  input: FlaggedDiscoveryAdvisoryRowInput,
  advisoryRunId: string,
  error: unknown,
): DiscoveryAdvisoryRow {
  const rowStatus: DiscoveryAdvisoryRowStatus = error instanceof AdvisoryRateLimitError
    ? "skipped_rate_limited"
    : error instanceof AdvisoryInvalidInputError
      ? "skipped_invalid_input"
      : "failed_backend_error";
  const uncertaintyFlags = buildUncertaintyFlags(input.current_state, null, rowStatus, []);
  return {
    advisory_id: advisoryIdForRun(advisoryRunId, input.source_id),
    subject_type: "nvidia_discovery_model",
    source_id: input.source_id,
    provider_id: input.provider_id,
    model_id: input.model_id,
    row_status: rowStatus,
    current_state: input.current_state,
    ai_assessment: emptyAssessment(),
    confidence: null,
    confidence_label: "unknown",
    uncertainty_flags: uncertaintyFlags,
    disagreement_fields: [],
    recommended_action: "insufficient_signal",
    backend_error: error instanceof Error ? error.message : String(error),
  };
}

async function buildRow(
  input: FlaggedDiscoveryAdvisoryRowInput,
  advisoryRunId: string,
  backend: DiscoveryAdvisoryBuildParams["backend"],
): Promise<DiscoveryAdvisoryRow> {
  try {
    const result = await backend.adviseRow({
      source_id: input.source_id,
      provider_id: input.provider_id,
      model_id: input.model_id,
      nvidia_metadata: input.nvidia_metadata,
      current_state: input.current_state,
    });
    const confidence = normalizeConfidence(result.confidence);
    const confidenceLabel = confidenceLabelFromValue(confidence);
    const aiAssessment = buildAssessment(result);
    const deterministicTaskFamilyHint = inferDeterministicTaskFamilyHint(input.nvidia_metadata, input.current_state.source_hints);
    const disagreementFields = computeDisagreementFields(input.current_state, aiAssessment, deterministicTaskFamilyHint);
    const uncertaintyFlags = buildUncertaintyFlags(input.current_state, confidence, "advised", result.uncertainty_flags);
    return {
      advisory_id: advisoryIdForRun(advisoryRunId, input.source_id),
      subject_type: "nvidia_discovery_model",
      source_id: input.source_id,
      provider_id: input.provider_id,
      model_id: input.model_id,
      row_status: "advised",
      current_state: input.current_state,
      ai_assessment: aiAssessment,
      confidence,
      confidence_label: confidenceLabel,
      uncertainty_flags: uncertaintyFlags,
      disagreement_fields: disagreementFields,
      recommended_action: computeRecommendedAction("advised", aiAssessment, confidenceLabel, disagreementFields, uncertaintyFlags),
      backend_error: null,
    };
  } catch (error) {
    if (
      error instanceof AdvisoryRateLimitError
      || error instanceof AdvisoryInvalidInputError
      || error instanceof AdvisoryBackendExecutionError
    ) {
      return rowFromError(input, advisoryRunId, error);
    }
    return rowFromError(input, advisoryRunId, new AdvisoryBackendExecutionError(error instanceof Error ? error.message : String(error)));
  }
}

export async function buildAiDiscoveryAdvisoryArtifact(
  params: DiscoveryAdvisoryBuildParams,
): Promise<DiscoveryAdvisoryArtifact> {
  const flaggedRows = createFlaggedInputRows(params.metadata, params.maxRows);
  const advisoryRunId = `ai-discovery:${params.generatedAt}`;
  if (flaggedRows.length === 0) {
    return buildArtifact(params, []);
  }
  const rows = await Promise.all(
    flaggedRows.map((row) => buildRow(row, advisoryRunId, params.backend)),
  );
  return buildArtifact(params, rows.sort((a, b) => a.model_id.localeCompare(b.model_id)));
}
