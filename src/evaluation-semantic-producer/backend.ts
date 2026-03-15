import type { CapabilityFeatureInput } from "../evaluation/index.js";
import {
  FAKE_SEMANTIC_ANALYSIS_BACKEND_VERSION,
  GEMINI_SEMANTIC_ANALYSIS_BACKEND_VERSION,
  type SemanticAnalysisProducerBackend,
  type SemanticAnalysisProducerBackendInput,
  type SemanticAnalysisProducerBackendResult,
} from "./types.js";

const GEMINI_DEFAULT_MODEL_ID = "gemini-2.5-flash";

type GeminiSemanticAnalysisBackendOptions = {
  apiKey?: string;
  modelId?: string;
  fetchImpl?: typeof fetch;
};

type GeminiResponseEnvelope = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
};

export class SemanticAnalysisProducerRateLimitError extends Error {
  constructor(message = "Semantic analysis backend rate limit exceeded.") {
    super(message);
    this.name = "SemanticAnalysisProducerRateLimitError";
  }
}

export class SemanticAnalysisProducerInvalidInputError extends Error {
  constructor(message = "Semantic analysis backend input is invalid.") {
    super(message);
    this.name = "SemanticAnalysisProducerInvalidInputError";
  }
}

export class SemanticAnalysisProducerExecutionError extends Error {
  constructor(message = "Semantic analysis backend failed.") {
    super(message);
    this.name = "SemanticAnalysisProducerExecutionError";
  }
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    throw new SemanticAnalysisProducerExecutionError("Score values must be finite numbers.");
  }
  if (value < 0 || value > 100) {
    throw new SemanticAnalysisProducerExecutionError("Score values must be between 0 and 100.");
  }
  return Math.round(value * 1000) / 1000;
}

function clampDerivedScore(value: number): number {
  if (!Number.isFinite(value)) {
    throw new SemanticAnalysisProducerExecutionError("Derived score values must be finite numbers.");
  }
  if (value < 0) {
    return 0;
  }
  if (value > 100) {
    return 100;
  }
  return Math.round(value * 1000) / 1000;
}

function assertCapabilityFeatures(value: unknown): CapabilityFeatureInput {
  if (!value || typeof value !== "object") {
    throw new SemanticAnalysisProducerExecutionError("capability_features must be an object.");
  }
  const candidate = value as Record<string, unknown>;
  return {
    general: clampScore(Number(candidate.general)),
    coding: clampScore(Number(candidate.coding)),
    agentic_tools: clampScore(Number(candidate.agentic_tools)),
    math_reasoning: clampScore(Number(candidate.math_reasoning)),
    multilingual: clampScore(Number(candidate.multilingual)),
    long_context: clampScore(Number(candidate.long_context)),
  };
}

function assertOptionalStringArray(value: unknown, fieldName: string): string[] {
  if (value == null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new SemanticAnalysisProducerExecutionError(`${fieldName} must be an array of strings.`);
  }
  return [...new Set(value.map((entry) => {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new SemanticAnalysisProducerExecutionError(`${fieldName} entries must be non-empty strings.`);
    }
    return entry.trim();
  }))].sort((a, b) => a.localeCompare(b));
}

function assertOptionalString(value: unknown, fieldName: string): string | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new SemanticAnalysisProducerExecutionError(`${fieldName} must be a non-empty string when provided.`);
  }
  return value.trim();
}

function normalizeContextWindowScore(contextWindow: number | null): number {
  if (contextWindow == null) {
    return 45;
  }
  if (contextWindow >= 1_000_000) {
    return 96;
  }
  if (contextWindow >= 128_000) {
    return 88;
  }
  if (contextWindow >= 64_000) {
    return 78;
  }
  if (contextWindow >= 32_000) {
    return 68;
  }
  if (contextWindow >= 16_000) {
    return 58;
  }
  return 45;
}

function normalizeMultilingualScore(languageCount: number | null): number {
  if (languageCount == null) {
    return 35;
  }
  if (languageCount >= 16) {
    return 90;
  }
  if (languageCount >= 8) {
    return 78;
  }
  if (languageCount >= 4) {
    return 66;
  }
  if (languageCount >= 2) {
    return 54;
  }
  return 40;
}

function buildFakeResult(input: SemanticAnalysisProducerBackendInput): SemanticAnalysisProducerBackendResult {
  const record = input.nvidia_evidence;
  if (!record.card_extracted || !record.model_card_url || record.page_evidence.fetch_status !== "fetched") {
    return {
      action: "omit",
      omission_reason: "missing_model_card_evidence",
      summary: "Model-card evidence is too weak for semantic analysis.",
      uncertainty_flags: ["missing_model_card_evidence"],
    };
  }

  const toolBonus = record.facts.supports_tools === true ? 18 : 0;
  const reasoningBonus = record.facts.reasoning === true ? 16 : 0;
  const availabilityBonus = record.facts.availability ? 8 : 0;
  const contextScore = normalizeContextWindowScore(record.facts.context_window);
  const multilingualScore = normalizeMultilingualScore(record.facts.language_support?.language_count ?? null);
  const parserPenalty = Math.min(record.facts.parser_quirks.length * 4, 12);
  const codingBonus = record.page_evidence.capability_hints.coding === "explicit_signal" ? 14 : 0;
  const multimodalPenalty = record.page_evidence.capability_hints.multimodal === "explicit_signal" ? 6 : 0;
  const agentBonus = record.page_evidence.capability_hints.agent_ready === "explicit_signal" ? 12 : 0;
  const mathBonus = record.page_evidence.capability_hints.math === "explicit_signal" ? 10 : 0;
  const textOnlyBonus = record.page_evidence.capability_hints.text_only === "explicit_signal" ? 6 : 0;
  const multilingualBonus = record.page_evidence.capability_hints.multilingual === "explicit_signal" ? 12 : 0;

  const capability_features: CapabilityFeatureInput = {
    general: clampDerivedScore(58 + availabilityBonus + textOnlyBonus + Math.round(contextScore * 0.12) - parserPenalty),
    coding: clampDerivedScore(46 + toolBonus + codingBonus + reasoningBonus + Math.round(contextScore * 0.15) - parserPenalty - multimodalPenalty),
    agentic_tools: clampDerivedScore(38 + toolBonus + agentBonus + Math.round(contextScore * 0.1) - parserPenalty),
    math_reasoning: clampDerivedScore(42 + reasoningBonus + mathBonus + Math.round(contextScore * 0.08) - parserPenalty),
    multilingual: clampDerivedScore(multilingualScore + multilingualBonus),
    long_context: clampDerivedScore(contextScore),
  };

  const evidenceRichness = [
    record.facts.context_window != null,
    record.facts.max_output_tokens != null,
    record.facts.supports_tools != null,
    record.facts.reasoning != null,
    record.facts.language_support != null,
  ].filter(Boolean).length;

  return {
    action: "emit",
    capability_features,
    confidence: clampDerivedScore(52 + evidenceRichness * 8 - parserPenalty),
    compatibility_prior: clampDerivedScore(
      55
      + (record.facts.input_type === "text" ? 15 : 0)
      + availabilityBonus
      + (record.facts.supports_tools === true ? 8 : 0)
      - parserPenalty,
    ),
    summary: "Deterministic fake semantic-analysis result derived from explicit NVIDIA model-card facts.",
    uncertainty_flags: record.facts.parser_quirks.length > 0 ? ["parser_quirks_present"] : [],
    benchmark_families: ["general"],
  };
}

function buildGeminiPrompt(input: SemanticAnalysisProducerBackendInput): string {
  return [
    "You are producing Fusion semantic-analysis evidence for one canonical offering.",
    "Return only JSON.",
    "You must use only the provided Registry identity and NVIDIA model-card evidence.",
    "If the evidence is insufficient to support explicit Evaluation semantics honestly, return:",
    '{"action":"omit","omission_reason":"<short_reason>","summary":"<one sentence>","uncertainty_flags":["..."]}',
    "If the evidence is sufficient, return:",
    '{"action":"emit","capability_features":{"general":0,"coding":0,"agentic_tools":0,"math_reasoning":0,"multilingual":0,"long_context":0},"confidence":0,"compatibility_prior":0,"summary":"<one sentence>","uncertainty_flags":["..."],"benchmark_families":["..."]}',
    "All scores must be finite numbers between 0 and 100.",
    "Do not omit any of the six capability dimensions when action is emit.",
    "confidence means how well-supported the semantic judgment is by the provided evidence.",
    "compatibility_prior means how likely this offering is to work well as a broadly compatible Fusion routing candidate on the NVIDIA chat-completions path.",
    "If the evidence is sparse, prefer action=omit over invented semantics.",
    "",
    JSON.stringify({
      offering_id: input.offering_id,
      provider_id: input.provider_id,
      model_id: input.model_id,
      registry_model: input.registry_model ? {
        id: input.registry_model.id,
        family: input.registry_model.family,
        vendor: input.registry_model.vendor,
        display_name: input.registry_model.display_name,
        modalities: input.registry_model.modalities,
        source_aliases: input.registry_model.source_aliases,
      } : null,
      nvidia_evidence: {
        source_id: input.nvidia_evidence.source_id,
        model_card_url: input.nvidia_evidence.model_card_url,
        card_extracted: input.nvidia_evidence.card_extracted,
        facts: input.nvidia_evidence.facts,
        page_evidence: input.nvidia_evidence.page_evidence,
        support: input.nvidia_evidence.support,
      },
    }, null, 2),
  ].join("\n");
}

function parseGeminiTextFromEnvelope(envelope: GeminiResponseEnvelope): string {
  const candidate = envelope.candidates?.[0];
  const text = candidate?.content?.parts
    ?.map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) {
    throw new SemanticAnalysisProducerExecutionError("Gemini returned no semantic-analysis JSON text.");
  }
  return text;
}

function mapGeminiHttpError(status: number, envelope: GeminiResponseEnvelope): never {
  const message = envelope.error?.message ?? `Gemini request failed with HTTP ${status}.`;
  const errorStatus = envelope.error?.status ?? "";
  if (status === 429 || errorStatus === "RESOURCE_EXHAUSTED") {
    throw new SemanticAnalysisProducerRateLimitError(message);
  }
  if (status === 400 || errorStatus === "INVALID_ARGUMENT") {
    throw new SemanticAnalysisProducerInvalidInputError(message);
  }
  throw new SemanticAnalysisProducerExecutionError(message);
}

export function parseGeminiSemanticAnalysisResponseText(text: string): SemanticAnalysisProducerBackendResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new SemanticAnalysisProducerExecutionError(
      `Gemini semantic-analysis JSON parse failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    throw new SemanticAnalysisProducerExecutionError("Gemini semantic-analysis output must be a JSON object.");
  }

  const record = parsed as Record<string, unknown>;
  const action = assertOptionalString(record.action, "action");
  if (action !== "emit" && action !== "omit") {
    throw new SemanticAnalysisProducerExecutionError('action must be "emit" or "omit".');
  }

  const summary = assertOptionalString(record.summary, "summary");
  if (!summary) {
    throw new SemanticAnalysisProducerExecutionError("summary is required.");
  }

  const uncertainty_flags = assertOptionalStringArray(record.uncertainty_flags, "uncertainty_flags");
  if (action === "omit") {
    const omission_reason = assertOptionalString(record.omission_reason, "omission_reason");
    if (!omission_reason) {
      throw new SemanticAnalysisProducerExecutionError("omission_reason is required when action is omit.");
    }
    return {
      action: "omit",
      omission_reason,
      summary,
      uncertainty_flags,
    };
  }

  return {
    action: "emit",
    capability_features: assertCapabilityFeatures(record.capability_features),
    confidence: clampScore(Number(record.confidence)),
    compatibility_prior: clampScore(Number(record.compatibility_prior)),
    summary,
    uncertainty_flags,
    benchmark_families: assertOptionalStringArray(record.benchmark_families, "benchmark_families"),
  };
}

export function createFakeSemanticAnalysisBackend(): SemanticAnalysisProducerBackend {
  return {
    backend_provider: "fake",
    backend_model_id: "fake-evaluation-semantic-analysis",
    backend_version: FAKE_SEMANTIC_ANALYSIS_BACKEND_VERSION,
    analysis_kind: "rule_based",
    async analyzeRow(input: SemanticAnalysisProducerBackendInput): Promise<SemanticAnalysisProducerBackendResult> {
      return buildFakeResult(input);
    },
  };
}

export function createGeminiSemanticAnalysisBackend(
  options: GeminiSemanticAnalysisBackendOptions = {},
): SemanticAnalysisProducerBackend {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error("GEMINI_API_KEY is required for --backend gemini.");
  }
  const modelId = options.modelId ?? GEMINI_DEFAULT_MODEL_ID;
  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  return {
    backend_provider: "google",
    backend_model_id: modelId,
    backend_version: GEMINI_SEMANTIC_ANALYSIS_BACKEND_VERSION,
    analysis_kind: "ai_assisted",
    async analyzeRow(input: SemanticAnalysisProducerBackendInput): Promise<SemanticAnalysisProducerBackendResult> {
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
          throw new SemanticAnalysisProducerExecutionError(`Gemini request failed with HTTP ${response.status}.`);
        }
        throw new SemanticAnalysisProducerExecutionError("Gemini returned a non-JSON response.");
      }

      if (!response.ok) {
        mapGeminiHttpError(response.status, envelope);
      }

      return parseGeminiSemanticAnalysisResponseText(parseGeminiTextFromEnvelope(envelope));
    },
  };
}
