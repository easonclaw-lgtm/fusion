import {
  FAKE_AI_DISCOVERY_BACKEND_VERSION,
  GEMINI_AI_DISCOVERY_BACKEND_VERSION,
  type DiscoveryAdvisoryAssessment,
  type DiscoveryAdvisoryCurrentState,
  type DiscoverySemanticAdvisoryBackend,
  type DiscoverySemanticAdvisoryBackendInput,
  type DiscoverySemanticAdvisoryBackendResult,
  type DiscoveryTaskFamilyHint,
} from "./types.js";

const GEMINI_DEFAULT_MODEL_ID = "gemini-2.5-flash";

export class AdvisoryRateLimitError extends Error {
  constructor(message = "AI advisory backend rate limit exceeded.") {
    super(message);
    this.name = "AdvisoryRateLimitError";
  }
}

export class AdvisoryInvalidInputError extends Error {
  constructor(message = "AI advisory backend input is invalid.") {
    super(message);
    this.name = "AdvisoryInvalidInputError";
  }
}

export class AdvisoryBackendExecutionError extends Error {
  constructor(message = "AI advisory backend failed.") {
    super(message);
    this.name = "AdvisoryBackendExecutionError";
  }
}

type FakeBackendOverride =
  | { type: "result"; result: Partial<DiscoverySemanticAdvisoryBackendResult> }
  | { type: "rate_limit"; message?: string }
  | { type: "invalid_input"; message?: string }
  | { type: "backend_error"; message?: string };

export type FakeAiDiscoveryAdvisoryBackendOptions = {
  overrides?: Record<string, FakeBackendOverride>;
};

export type GeminiAiDiscoveryAdvisoryBackendOptions = {
  apiKey?: string;
  modelId?: string;
  fetchImpl?: typeof fetch;
};

type GeminiResponseEnvelope = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
};

function normalizeModalities(modalities: string[] | null | undefined): string[] | null {
  if (!modalities) {
    return null;
  }
  return [...new Set(modalities.map((entry) => entry.trim()).filter((entry) => entry.length > 0))]
    .sort((a, b) => a.localeCompare(b));
}

function hasHint(currentState: DiscoveryAdvisoryCurrentState, hint: string): boolean {
  return currentState.source_hints.includes(hint);
}

function inferDefaultTaskFamily(currentState: DiscoveryAdvisoryCurrentState): DiscoveryTaskFamilyHint {
  switch (currentState.deterministic_input_type) {
    case "multimodal":
    case "vision":
      return "multimodal_understanding";
    case "audio":
      return "speech_to_text";
    case "text":
      return "text_generation";
    default:
      return "unknown";
  }
}

function inferFromHints(input: DiscoverySemanticAdvisoryBackendInput): DiscoverySemanticAdvisoryBackendResult {
  const currentState = input.current_state;
  const uncertaintyFlags = [...new Set([
    ...(currentState.card_extracted === true ? [] : ["missing_card_metadata"]),
  ])].sort((a, b) => a.localeCompare(b));

  const build = (
    assessment: Pick<
      DiscoveryAdvisoryAssessment,
      "recommended_input_type" | "recommended_modalities" | "task_family_hint" | "explanation"
    >,
    confidence: number,
    extraFlags: string[] = [],
  ): DiscoverySemanticAdvisoryBackendResult => ({
    ...assessment,
    recommended_modalities: normalizeModalities(assessment.recommended_modalities),
    confidence,
    uncertainty_flags: [...new Set([...uncertaintyFlags, ...extraFlags])].sort((a, b) => a.localeCompare(b)),
  });

  if (hasHint(currentState, "name_contains_whisper") || hasHint(currentState, "name_contains_asr") || hasHint(currentState, "name_contains_speech")) {
    return build({
      recommended_input_type: "audio",
      recommended_modalities: ["audio"],
      task_family_hint: "speech_to_text",
      explanation: "Name hints suggest speech recognition rather than pure text generation.",
    }, 0.92);
  }

  if (hasHint(currentState, "name_contains_tts")) {
    return build({
      recommended_input_type: "text",
      recommended_modalities: ["text"],
      task_family_hint: "text_to_speech",
      explanation: "Name hints suggest text-to-speech behavior with text prompts.",
    }, 0.89);
  }

  if (hasHint(currentState, "name_contains_ocr")) {
    return build({
      recommended_input_type: "vision",
      recommended_modalities: ["image"],
      task_family_hint: "ocr_document",
      explanation: "OCR naming strongly suggests image/document understanding rather than text-only input.",
    }, 0.9);
  }

  if (hasHint(currentState, "name_contains_vl") || hasHint(currentState, "name_contains_vision")) {
    return build({
      recommended_input_type: "multimodal",
      recommended_modalities: ["image", "text"],
      task_family_hint: "multimodal_understanding",
      explanation: "Vision-language hints suggest combined image and text understanding.",
    }, 0.84);
  }

  if (hasHint(currentState, "name_contains_flux") || hasHint(currentState, "name_contains_diffusion")) {
    return build({
      recommended_input_type: currentState.deterministic_input_type,
      recommended_modalities: currentState.deterministic_modalities,
      task_family_hint: "image_generation",
      explanation: "Diffusion-style naming suggests image generation with text prompting.",
    }, 0.8);
  }

  if (hasHint(currentState, "name_contains_embedding")) {
    const multimodal = hasHint(currentState, "name_contains_vl");
    return build({
      recommended_input_type: multimodal ? "multimodal" : "text",
      recommended_modalities: multimodal ? ["image", "text"] : ["text"],
      task_family_hint: multimodal ? "multimodal_understanding" : "embedding",
      explanation: multimodal
        ? "Embedding plus vision-language hints suggest multimodal understanding rather than pure text embedding."
        : "Embedding naming suggests representation/embedding behavior rather than generation.",
    }, multimodal ? 0.7 : 0.83, multimodal ? ["conflicting_hints"] : []);
  }

  return build({
    recommended_input_type: currentState.deterministic_input_type,
    recommended_modalities: currentState.deterministic_modalities,
    task_family_hint: inferDefaultTaskFamily(currentState),
    explanation: "Deterministic parser output appears directionally reasonable for this row.",
  }, 0.56, currentState.source_hints.length === 0 ? ["weak_name_signal"] : []);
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

function mergeBackendResult(
  base: DiscoverySemanticAdvisoryBackendResult,
  override: Partial<DiscoverySemanticAdvisoryBackendResult>,
): DiscoverySemanticAdvisoryBackendResult {
  return {
    recommended_input_type: override.recommended_input_type ?? base.recommended_input_type,
    recommended_modalities: normalizeModalities(override.recommended_modalities ?? base.recommended_modalities),
    task_family_hint: override.task_family_hint ?? base.task_family_hint,
    explanation: override.explanation ?? base.explanation,
    confidence: normalizeConfidence(override.confidence ?? base.confidence),
    uncertainty_flags: [...new Set([...(base.uncertainty_flags ?? []), ...(override.uncertainty_flags ?? [])])].sort((a, b) => a.localeCompare(b)),
  };
}

function buildGeminiPrompt(input: DiscoverySemanticAdvisoryBackendInput): string {
  return [
    "You are reviewing one NVIDIA discovery row.",
    "Return only JSON with these fields: recommended_input_type, recommended_modalities, task_family_hint, explanation, confidence, uncertainty_flags.",
    "Use only these input types: text, multimodal, audio, vision, or null.",
    "Use only these task_family_hint values: text_generation, image_generation, speech_to_text, text_to_speech, ocr_document, embedding, multimodal_understanding, unknown, or null.",
    "confidence must be a number between 0 and 1 or null.",
    "recommended_modalities must be an array of strings or null.",
    "uncertainty_flags must be an array of strings.",
    "Do not include markdown.",
    "",
    JSON.stringify({
      source_id: input.source_id,
      provider_id: input.provider_id,
      model_id: input.model_id,
      current_state: input.current_state,
      nvidia_metadata: {
        name: input.nvidia_metadata.name,
        nvidia_id: input.nvidia_metadata.nvidia_id,
        api_model_id: input.nvidia_metadata.api_model_id ?? null,
        family: input.nvidia_metadata.family,
        input_type: input.nvidia_metadata.input_type,
        card_extracted: input.nvidia_metadata.card_extracted ?? null,
        parser_quirks: input.nvidia_metadata.parser_quirks ?? [],
        model_card_url: input.nvidia_metadata.model_card_url ?? null,
        source: input.nvidia_metadata.source ?? null,
      },
    }, null, 2),
  ].join("\n");
}

function mapGeminiHttpError(status: number, body: GeminiResponseEnvelope, fallbackMessage: string): never {
  const message = body.error?.message ?? fallbackMessage;
  const errorStatus = body.error?.status ?? "";
  if (status === 429 || errorStatus === "RESOURCE_EXHAUSTED") {
    throw new AdvisoryRateLimitError(message);
  }
  if (status === 400 || errorStatus === "INVALID_ARGUMENT") {
    throw new AdvisoryInvalidInputError(message);
  }
  throw new AdvisoryBackendExecutionError(message);
}

function parseGeminiTextFromEnvelope(envelope: GeminiResponseEnvelope): string {
  const candidate = envelope.candidates?.[0];
  const text = candidate?.content?.parts
    ?.map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) {
    throw new AdvisoryBackendExecutionError("Gemini returned no advisory JSON text.");
  }
  return text;
}

function assertStringArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value)) {
    throw new AdvisoryBackendExecutionError(`${fieldName} must be an array of strings.`);
  }
  const normalized = value.map((entry) => {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new AdvisoryBackendExecutionError(`${fieldName} entries must be non-empty strings.`);
    }
    return entry.trim();
  });
  return [...new Set(normalized)].sort((a, b) => a.localeCompare(b));
}

function assertAllowedString<T extends string>(
  value: unknown,
  fieldName: string,
  allowed: readonly T[],
): T | null {
  if (value == null) {
    return null;
  }
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new AdvisoryBackendExecutionError(`${fieldName} must be one of: ${allowed.join(", ")} or null.`);
  }
  return value as T;
}

export function parseGeminiDiscoveryAdvisoryResponseText(text: string): DiscoverySemanticAdvisoryBackendResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new AdvisoryBackendExecutionError(`Gemini advisory JSON parse failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new AdvisoryBackendExecutionError("Gemini advisory output must be a JSON object.");
  }
  const record = parsed as Record<string, unknown>;
  const confidence = (() => {
    if (record.confidence == null) {
      return null;
    }
    if (typeof record.confidence !== "number" || !Number.isFinite(record.confidence)) {
      throw new AdvisoryBackendExecutionError("confidence must be a finite number or null.");
    }
    if (record.confidence < 0 || record.confidence > 1) {
      throw new AdvisoryBackendExecutionError("confidence must be between 0 and 1.");
    }
    return Math.round(record.confidence * 1000) / 1000;
  })();

  if (record.explanation != null && (typeof record.explanation !== "string" || record.explanation.trim().length === 0)) {
    throw new AdvisoryBackendExecutionError("explanation must be a non-empty string or null.");
  }

  return {
    recommended_input_type: assertAllowedString(record.recommended_input_type, "recommended_input_type", ["text", "multimodal", "audio", "vision"] as const),
    recommended_modalities: record.recommended_modalities == null ? null : assertStringArray(record.recommended_modalities, "recommended_modalities"),
    task_family_hint: assertAllowedString(
      record.task_family_hint,
      "task_family_hint",
      ["text_generation", "image_generation", "speech_to_text", "text_to_speech", "ocr_document", "embedding", "multimodal_understanding", "unknown"] as const,
    ),
    explanation: typeof record.explanation === "string" ? record.explanation.trim() : null,
    confidence,
    uncertainty_flags: record.uncertainty_flags == null ? [] : assertStringArray(record.uncertainty_flags, "uncertainty_flags"),
  };
}

export function createFakeAiDiscoveryAdvisoryBackend(
  options: FakeAiDiscoveryAdvisoryBackendOptions = {},
): DiscoverySemanticAdvisoryBackend {
  return {
    advisory_backend_provider: "fake",
    advisory_backend_model_id: "fake-discovery-advisory",
    advisory_backend_version: FAKE_AI_DISCOVERY_BACKEND_VERSION,
    tool_calling_enabled: false,
    async adviseRow(input: DiscoverySemanticAdvisoryBackendInput): Promise<DiscoverySemanticAdvisoryBackendResult> {
      const override = options.overrides?.[input.model_id];
      if (override?.type === "rate_limit") {
        throw new AdvisoryRateLimitError(override.message);
      }
      if (override?.type === "invalid_input") {
        throw new AdvisoryInvalidInputError(override.message);
      }
      if (override?.type === "backend_error") {
        throw new AdvisoryBackendExecutionError(override.message);
      }
      const base = inferFromHints(input);
      if (override?.type === "result") {
        return mergeBackendResult(base, override.result);
      }
      return base;
    },
  };
}

export function createGeminiAiDiscoveryAdvisoryBackend(
  options: GeminiAiDiscoveryAdvisoryBackendOptions = {},
): DiscoverySemanticAdvisoryBackend {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error("GEMINI_API_KEY is required for --backend gemini.");
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const modelId = options.modelId ?? GEMINI_DEFAULT_MODEL_ID;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  return {
    advisory_backend_provider: "google",
    advisory_backend_model_id: modelId,
    advisory_backend_version: GEMINI_AI_DISCOVERY_BACKEND_VERSION,
    tool_calling_enabled: false,
    async adviseRow(input: DiscoverySemanticAdvisoryBackendInput): Promise<DiscoverySemanticAdvisoryBackendResult> {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: buildGeminiPrompt(input),
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
          },
        }),
      });

      let envelope: GeminiResponseEnvelope = {};
      try {
        envelope = (await response.json()) as GeminiResponseEnvelope;
      } catch {
        if (!response.ok) {
          throw new AdvisoryBackendExecutionError(`Gemini request failed with HTTP ${response.status}.`);
        }
        throw new AdvisoryBackendExecutionError("Gemini returned a non-JSON response.");
      }

      if (!response.ok) {
        mapGeminiHttpError(response.status, envelope, `Gemini request failed with HTTP ${response.status}.`);
      }

      const responseText = parseGeminiTextFromEnvelope(envelope);
      return parseGeminiDiscoveryAdvisoryResponseText(responseText);
    },
  };
}
