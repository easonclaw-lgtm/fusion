import type { RegistryArtifact } from "../registry/index.js";
import type { NvidiaDiscoveryMetadata, NvidiaDiscoveryInputMode } from "../discovery-nvidia/index.js";
import {
  NVIDIA_MODEL_CARD_EVIDENCE_ADAPTER_VERSION,
  NVIDIA_MODEL_CARD_EVIDENCE_ARTIFACT_TYPE,
  type EvaluationEvidenceSupportStatus,
  type NvidiaModelCardEvidenceArtifact,
  type NvidiaModelCardEvidenceRecord,
  type NvidiaModelCardPageEvidence,
  type NvidiaPageEvidenceCapabilityHintKey,
  type NvidiaPageEvidenceContextWindowSource,
} from "./types.js";

function normalizeSourceUrl(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalizeWhitespace(value: string): string {
  return decodeHtmlEntities(value).replace(/\s+/g, " ").trim();
}

function extractTagContent(html: string, pattern: RegExp): string | null {
  const match = html.match(pattern);
  if (!match?.[1]) {
    return null;
  }
  const normalized = normalizeWhitespace(match[1]);
  return normalized.length > 0 ? normalized : null;
}

function extractMetaContent(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const direct = html.match(new RegExp(`<meta[^>]+name="${escaped}"[^>]+content="([^"]+)"`, "i"));
  if (direct?.[1]) {
    return normalizeWhitespace(direct[1]);
  }
  const property = html.match(new RegExp(`<meta[^>]+property="${escaped}"[^>]+content="([^"]+)"`, "i"));
  if (property?.[1]) {
    return normalizeWhitespace(property[1]);
  }
  return null;
}

function extractCanonicalUrl(html: string): string | null {
  const match = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i);
  return match?.[1] ? normalizeWhitespace(match[1]) : null;
}

function parseContextWindowFromText(value: string): { tokens: number | null; source: NvidiaPageEvidenceContextWindowSource } {
  const patterns: Array<{ regex: RegExp; source: NvidiaPageEvidenceContextWindowSource }> = [
    { regex: /(\d+(?:\.\d+)?)\s*([kKmM])\s+context(?:\s+length)?/i, source: "meta_description" },
    { regex: /context(?:\s+length)?\s+(?:of\s+)?(\d+(?:\.\d+)?)\s*([kKmM])/i, source: "page_text" },
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern.regex);
    if (!match?.[1] || !match?.[2]) {
      continue;
    }
    const amount = Number.parseFloat(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) {
      continue;
    }
    const multiplier = match[2].toLowerCase() === "m" ? 1024 * 1024 : 1024;
    return {
      tokens: Math.round(amount * multiplier),
      source: pattern.source,
    };
  }
  return {
    tokens: null,
    source: "none",
  };
}

function detectReasoningToggle(html: string): boolean {
  return /aria-pressed="true"[\s\S]{0,300}?>\s*ON\s*<\/button>[\s\S]{0,300}?<span>\s*Reasoning\s*<\/span>/i.test(html);
}

const CAPABILITY_PHRASES: Array<{ key: NvidiaPageEvidenceCapabilityHintKey; pattern: RegExp }> = [
  { key: "coding", pattern: /\bcoding\b/i },
  { key: "reasoning", pattern: /\breasoning\b/i },
  { key: "math", pattern: /\bmath\b/i },
  { key: "multimodal", pattern: /\bmultimodal\b/i },
  { key: "agent_ready", pattern: /\bagent-ready\b/i },
  { key: "text_only", pattern: /\btext-only\b/i },
  { key: "multilingual", pattern: /\bmultilingual\b/i },
];

function buildCapabilityHints(textFragments: string[], html: string): Record<NvidiaPageEvidenceCapabilityHintKey, EvaluationEvidenceSupportStatus> {
  const haystack = textFragments.join(" \n ");
  const hints = Object.fromEntries(
    CAPABILITY_PHRASES.map(({ key, pattern }) => [key, pattern.test(haystack) ? "explicit_signal" : "not_stated"]),
  ) as Record<NvidiaPageEvidenceCapabilityHintKey, EvaluationEvidenceSupportStatus>;

  if (detectReasoningToggle(html)) {
    hints.reasoning = "explicit_signal";
  }
  return hints;
}

function collectEvidenceSnippets(pageTitle: string | null, metaDescription: string | null, reasoningToggle: boolean): string[] {
  const snippets = [pageTitle, metaDescription].filter((value): value is string => value != null && value.length > 0);
  if (reasoningToggle) {
    snippets.push("ui_label:Reasoning=ON");
  }
  return [...new Set(snippets)].sort((a, b) => a.localeCompare(b));
}

export function parseNvidiaModelCardPageEvidence(html: string, pageUrl: string): NvidiaModelCardPageEvidence {
  const pageTitle = extractTagContent(html, /<title>([\s\S]*?)<\/title>/i);
  const metaDescription = extractMetaContent(html, "description") ?? extractMetaContent(html, "og:description");
  const canonicalUrl = extractCanonicalUrl(html);
  const reasoningToggle = detectReasoningToggle(html);
  const textFragments = [pageTitle, metaDescription].filter((value): value is string => value != null && value.length > 0);
  const phrases = CAPABILITY_PHRASES
    .filter(({ pattern }) => pattern.test(textFragments.join(" \n ")))
    .map(({ key }) => key)
    .sort((a, b) => a.localeCompare(b));

  if (reasoningToggle && !phrases.includes("reasoning")) {
    phrases.push("reasoning");
    phrases.sort((a, b) => a.localeCompare(b));
  }

  const contextWindow = parseContextWindowFromText([metaDescription, pageTitle].filter(Boolean).join(" \n "));
  return {
    fetch_status: "fetched",
    page_url: pageUrl,
    canonical_url: canonicalUrl,
    page_title: pageTitle,
    meta_description: metaDescription,
    page_fetch_error: null,
    extracted_phrases: phrases,
    capability_hints: buildCapabilityHints(textFragments, html),
    context_window: contextWindow.tokens,
    context_window_source: contextWindow.source,
    page_labels: reasoningToggle ? ["reasoning_toggle_on"] : [],
    evidence_snippets: collectEvidenceSnippets(pageTitle, metaDescription, reasoningToggle),
  };
}

async function fetchPage(url: string, fetchImpl: typeof fetch): Promise<string> {
  const response = await fetchImpl(url, {
    headers: {
      accept: "text/html,application/xhtml+xml",
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }
  return response.text();
}

function defaultPageEvidence(metadata: NvidiaDiscoveryMetadata): NvidiaModelCardPageEvidence {
  return {
    fetch_status: metadata.model_card_url ? "not_fetched" : "missing_url",
    page_url: metadata.model_card_url ?? null,
    canonical_url: null,
    page_title: null,
    meta_description: null,
    page_fetch_error: null,
    extracted_phrases: [],
    capability_hints: {
      coding: "not_stated",
      reasoning: "not_stated",
      math: "not_stated",
      multimodal: "not_stated",
      agent_ready: "not_stated",
      text_only: "not_stated",
      multilingual: "not_stated",
    },
    context_window: null,
    context_window_source: "none",
    page_labels: [],
    evidence_snippets: [],
  };
}

export async function fetchNvidiaModelCardPageEvidence(
  metadata: NvidiaDiscoveryMetadata,
  fetchImpl: typeof fetch = fetch,
): Promise<NvidiaModelCardPageEvidence> {
  const pageUrl = metadata.model_card_url;
  if (!pageUrl) {
    return defaultPageEvidence(metadata);
  }
  try {
    const html = await fetchPage(pageUrl, fetchImpl);
    return parseNvidiaModelCardPageEvidence(html, pageUrl);
  } catch (error) {
    const base = defaultPageEvidence(metadata);
    return {
      ...base,
      fetch_status: "fetch_failed",
      page_fetch_error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function fetchNvidiaModelCardPageEvidenceMap(
  metadata: NvidiaDiscoveryMetadata[],
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, NvidiaModelCardPageEvidence>> {
  const map = new Map<string, NvidiaModelCardPageEvidence>();
  for (const record of [...metadata].sort((a, b) => a.nvidia_id.localeCompare(b.nvidia_id))) {
    map.set(record.nvidia_id, await fetchNvidiaModelCardPageEvidence(record, fetchImpl));
  }
  return map;
}

function supportFromMetadata(
  metadata: NvidiaDiscoveryMetadata,
  pageEvidence: NvidiaModelCardPageEvidence,
): NvidiaModelCardEvidenceRecord["support"] {
  const longContextSignal = (
    (metadata.value_sources?.context_window === "explicit" && metadata.context_window != null)
    || pageEvidence.context_window != null
  );

  return {
    capability_dimensions: {
      general: "unsupported",
      coding: pageEvidence.capability_hints.coding === "explicit_signal" ? "explicit_signal" : "unsupported",
      agentic_tools:
        metadata.supports_tools != null || pageEvidence.capability_hints.agent_ready === "explicit_signal"
          ? "explicit_signal"
          : "not_stated",
      math_reasoning:
        metadata.reasoning != null
        || pageEvidence.capability_hints.math === "explicit_signal"
        || pageEvidence.capability_hints.reasoning === "explicit_signal"
          ? "explicit_signal"
          : "not_stated",
      multilingual:
        (
          metadata.language_support?.source === "nvidia_card"
          && ((metadata.language_support.language_count ?? metadata.language_support.language_codes.length) > 0)
        ) || pageEvidence.capability_hints.multilingual === "explicit_signal"
          ? "explicit_signal"
          : "not_stated",
      long_context: longContextSignal ? "explicit_signal" : "not_stated",
    },
    confidence: "unsupported",
    compatibility_prior: "unsupported",
  };
}

type BuildNvidiaModelCardEvidenceParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  metadata: NvidiaDiscoveryMetadata[];
  inputMode: NvidiaDiscoveryInputMode;
  sourceUrl?: string | null;
  pageEvidenceByModelId?: Map<string, NvidiaModelCardPageEvidence>;
};

export function buildNvidiaModelCardEvidenceArtifact(
  params: BuildNvidiaModelCardEvidenceParams,
): NvidiaModelCardEvidenceArtifact {
  const offeringByModelId = new Map(
    params.registry.offerings
      .filter((offering) => offering.provider_id === "nvidia")
      .map((offering) => [offering.model_id, offering]),
  );

  const records: NvidiaModelCardEvidenceRecord[] = [];
  let unmappedRecordCount = 0;

  for (const metadata of [...params.metadata].sort((a, b) => a.nvidia_id.localeCompare(b.nvidia_id))) {
    const offering = offeringByModelId.get(metadata.nvidia_id);
    if (!offering) {
      unmappedRecordCount += 1;
      continue;
    }

    const pageEvidence = params.pageEvidenceByModelId?.get(metadata.nvidia_id) ?? defaultPageEvidence(metadata);
    records.push({
      offering_id: offering.offering_id,
      provider_id: offering.provider_id,
      model_id: offering.model_id,
      source_id: `nvidia-card:${metadata.nvidia_id}`,
      model_card_url: typeof metadata.model_card_url === "string" ? metadata.model_card_url : null,
      card_extracted: metadata.card_extracted === true,
      page_evidence: pageEvidence,
      facts: {
        family: metadata.family,
        input_type: metadata.input_type,
        availability: metadata.availability,
        context_window: metadata.context_window ?? pageEvidence.context_window ?? null,
        context_window_source: metadata.value_sources?.context_window ?? (pageEvidence.context_window != null ? "page_phrase" : "none"),
        max_output_tokens: metadata.max_output_tokens ?? null,
        max_output_tokens_source: metadata.value_sources?.max_output_tokens ?? "none",
        supports_tools: metadata.supports_tools ?? null,
        reasoning:
          metadata.reasoning
          ?? (pageEvidence.capability_hints.reasoning === "explicit_signal" ? true : null),
        language_support: metadata.language_support ?? null,
        parser_quirks: [...(metadata.parser_quirks ?? [])].sort((a, b) => a.localeCompare(b)),
      },
      support: supportFromMetadata(metadata, pageEvidence),
    });
  }

  return {
    artifact_type: NVIDIA_MODEL_CARD_EVIDENCE_ARTIFACT_TYPE,
    generated_at: params.generatedAt,
    registry_generated_at: params.registry.generated_at,
    adapter: {
      name: "fusion",
      kind: "nvidia_model_card_evidence_adapter",
      version: NVIDIA_MODEL_CARD_EVIDENCE_ADAPTER_VERSION,
    },
    input_mode: params.inputMode,
    source_url: normalizeSourceUrl(params.sourceUrl),
    record_count: records.length,
    unmapped_record_count: unmappedRecordCount,
    records,
  };
}
