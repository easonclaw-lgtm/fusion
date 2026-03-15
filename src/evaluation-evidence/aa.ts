import type { RegistryArtifact } from "../registry/index.js";
import {
  ARTIFICIAL_ANALYSIS_EVIDENCE_ADAPTER_VERSION,
  ARTIFICIAL_ANALYSIS_EVIDENCE_ARTIFACT_TYPE,
  type ArtificialAnalysisApiEvidence,
  type ArtificialAnalysisBenchmarkFieldName,
  type ArtificialAnalysisEvidenceArtifact,
  type ArtificialAnalysisEvidenceRecord,
  type ArtificialAnalysisPageEvidence,
  type ArtificialAnalysisSourceSurface,
  type EvaluationEvidenceSupportStatus,
} from "./types.js";

const DEFAULT_AA_API_URL = "https://artificialanalysis.ai/api/v2/data/llms/models";

type FetchLike = typeof fetch;

export type ArtificialAnalysisApiRecord = {
  id: string | null;
  slug: string;
  model_name: string | null;
  creator_name: string | null;
  creator_slug: string | null;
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
  host_api_ids: string[];
  benchmark_fields_present: ArtificialAnalysisBenchmarkFieldName[];
};

export type FetchArtificialAnalysisApiModelsParams = {
  apiKey: string;
  apiUrl?: string;
  fetchImpl?: FetchLike;
};

type BuildArtificialAnalysisEvidenceArtifactParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  apiRecords: ArtificialAnalysisApiRecord[];
  pageEvidenceBySlug: Map<string, ArtificialAnalysisPageEvidence>;
  apiUrl?: string;
};

function normalizeWhitespace(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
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

function parseTokenCount(value: string): number | null {
  const match = value.match(/(\d+(?:\.\d+)?)\s*([kKmM])?\s+tokens?/i);
  if (!match?.[1]) {
    return null;
  }
  const amount = Number.parseFloat(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const multiplier = match[2]?.toLowerCase() === "m" ? 1024 * 1024 : match[2]?.toLowerCase() === "k" ? 1024 : 1;
  return Math.round(amount * multiplier);
}

function collectEvidenceSnippets(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => (typeof value === "string" ? normalizeWhitespace(value) : "")).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
}

function normalizeModality(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function extractModalitiesFromAnswer(answer: string): string[] {
  const matches = [...answer.matchAll(/\b(text|image|audio|video)\b/gi)].map((match) => normalizeModality(match[1] ?? ""));
  return [...new Set(matches.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function extractFaqAnswer(html: string, questionPattern: RegExp): string | null {
  const questionIndex = html.search(questionPattern);
  if (questionIndex < 0) {
    return null;
  }
  const slice = html.slice(questionIndex, questionIndex + 2500);
  const paragraphs = [...slice.matchAll(/<p[^>]*class="text-gray-700"[^>]*>([\s\S]*?)<\/p>/gi)];
  for (const paragraph of paragraphs) {
    const normalized = normalizeWhitespace(paragraph[1] ?? "");
    if (normalized.length > 0) {
      return normalized;
    }
  }
  return null;
}

function extractAnswerByStatement(html: string, statementPattern: RegExp): string | null {
  const match = html.match(statementPattern);
  if (!match?.[0]) {
    return null;
  }
  return normalizeWhitespace(match[0]);
}

export function parseArtificialAnalysisModelPageEvidence(html: string, pageUrl: string): ArtificialAnalysisPageEvidence {
  const pageTitle = extractTagContent(html, /<title>([\s\S]*?)<\/title>/i);
  const metaDescription = extractMetaContent(html, "description") ?? extractMetaContent(html, "og:description");
  const canonicalUrl = extractCanonicalUrl(html);
  const inputAnswer =
    extractFaqAnswer(html, /What input modalities does .* support\?/i)
    ?? extractAnswerByStatement(html, /[^<]*supports text input\.[^<]*/i);
  const outputAnswer =
    extractFaqAnswer(html, /What output modalities does .* support\?/i)
    ?? extractAnswerByStatement(html, /[^<]*supports text output\.[^<]*/i);
  const imageInputAnswer =
    extractFaqAnswer(html, /Can .* process images\?/i)
    ?? extractAnswerByStatement(html, /[^<]*(?:does not support image input|supports image input)[^<]*/i);
  const multimodalAnswer =
    extractFaqAnswer(html, /Is .* multimodal\?/i)
    ?? extractAnswerByStatement(html, /[^<]*(?:is not multimodal|is multimodal)[^<]*/i);
  const contextWindowAnswer =
    extractFaqAnswer(html, /What is the context window of .*?\?/i)
    ?? extractAnswerByStatement(html, /[^<]*context window of [^<]*tokens?[^<]*/i);
  const providerAnswer =
    extractFaqAnswer(html, /Is .* available via API\?/i)
    ?? extractFaqAnswer(html, /Where can I use .*?\?/i)
    ?? extractAnswerByStatement(html, /[^<]*available (?:via API )?through \d+ (?:API )?providers?[^<]*/i);

  const inputModalities = inputAnswer ? extractModalitiesFromAnswer(inputAnswer) : [];
  const outputModalities = outputAnswer ? extractModalitiesFromAnswer(outputAnswer) : [];
  const contextWindow = contextWindowAnswer ? parseTokenCount(contextWindowAnswer) : null;
  const providerCountMatch = providerAnswer?.match(/available (?:via API )?through (\d+) (?:API )?providers?/i);
  const providerCount = providerCountMatch?.[1] ? Number.parseInt(providerCountMatch[1], 10) : null;
  const isMultimodal = multimodalAnswer == null
    ? null
    : !/\bnot multimodal\b/i.test(multimodalAnswer) && !/\bonly supports text input\b/i.test(multimodalAnswer);

  const extraSnippet = imageInputAnswer ? imageInputAnswer : null;

  return {
    fetch_status: "fetched",
    page_url: pageUrl,
    canonical_url: canonicalUrl,
    page_title: pageTitle,
    meta_description: metaDescription,
    page_fetch_error: null,
    context_window: contextWindow,
    input_modalities: inputModalities,
    output_modalities: outputModalities,
    is_multimodal: isMultimodal,
    provider_count: Number.isInteger(providerCount) ? providerCount : null,
    evidence_snippets: collectEvidenceSnippets([
      pageTitle,
      metaDescription,
      inputAnswer,
      outputAnswer,
      imageInputAnswer,
      multimodalAnswer,
      contextWindowAnswer,
      providerAnswer,
      extraSnippet,
    ]),
  };
}

function defaultPageEvidence(pageUrl: string | null): ArtificialAnalysisPageEvidence {
  return {
    fetch_status: pageUrl ? "not_fetched" : "missing_url",
    page_url: pageUrl,
    canonical_url: null,
    page_title: null,
    meta_description: null,
    page_fetch_error: null,
    context_window: null,
    input_modalities: [],
    output_modalities: [],
    is_multimodal: null,
    provider_count: null,
    evidence_snippets: [],
  };
}

async function fetchPage(url: string, fetchImpl: FetchLike): Promise<string> {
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

export async function fetchArtificialAnalysisModelPageEvidence(
  slug: string,
  fetchImpl: FetchLike = fetch,
): Promise<ArtificialAnalysisPageEvidence> {
  const pageUrl = `https://artificialanalysis.ai/models/${slug}`;
  try {
    const html = await fetchPage(pageUrl, fetchImpl);
    return parseArtificialAnalysisModelPageEvidence(html, pageUrl);
  } catch (error) {
    const base = defaultPageEvidence(pageUrl);
    return {
      ...base,
      fetch_status: "fetch_failed",
      page_fetch_error: error instanceof Error ? error.message : String(error),
    };
  }
}

function requireObject(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${context} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function optionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function firstNumber(scopes: Array<Record<string, unknown> | null | undefined>, keys: string[]): number | null {
  for (const scope of scopes) {
    if (!scope) {
      continue;
    }
    for (const key of keys) {
      const value = optionalNumber(scope[key]);
      if (value != null) {
        return value;
      }
    }
  }
  return null;
}

function deriveMultilingualAggregate(value: unknown): number | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const scores = Object.values(value as Record<string, unknown>)
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null;
      }
      return optionalNumber((entry as Record<string, unknown>).score);
    })
    .filter((entry): entry is number => entry != null);
  if (scores.length === 0) {
    return null;
  }
  return Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(6));
}

function uniqueStrings(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.trim().length > 0).map((value) => value.trim()))]
    .sort((a, b) => a.localeCompare(b));
}

function normalizeIdentifier(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function extractHostApiIds(record: Record<string, unknown>): string[] {
  const direct = optionalString(record.host_api_id);
  const nestedHosts = Array.isArray(record.providers)
    ? record.providers.flatMap((provider) => {
      if (!provider || typeof provider !== "object") {
        return [];
      }
      const providerRecord = provider as Record<string, unknown>;
      return uniqueStrings([
        optionalString(providerRecord.host_api_id),
        optionalString(providerRecord.api_model_id),
        optionalString(providerRecord.host_model_id),
      ]);
    })
    : [];

  return uniqueStrings([direct, ...nestedHosts]);
}

function benchmarkFieldsPresent(scopes: Array<Record<string, unknown> | null | undefined>): ArtificialAnalysisBenchmarkFieldName[] {
  const fields: ArtificialAnalysisBenchmarkFieldName[] = [];
  const maybeAdd = (name: ArtificialAnalysisBenchmarkFieldName, present: boolean) => {
    if (present && !fields.includes(name)) {
      fields.push(name);
    }
  };

  maybeAdd("intelligence_index", firstNumber(scopes, [
    "artificial_analysis_intelligence_index",
    "intelligence_index",
    "estimated_intelligence_index",
  ]) != null);
  maybeAdd("coding_index", firstNumber(scopes, [
    "artificial_analysis_coding_index",
    "coding_index",
  ]) != null);
  maybeAdd("math_index", firstNumber(scopes, [
    "artificial_analysis_math_index",
    "math_index",
  ]) != null);
  maybeAdd("agentic_index", firstNumber(scopes, [
    "artificial_analysis_agentic_index",
    "agentic_index",
  ]) != null);
  maybeAdd("long_context_index", firstNumber(scopes, [
    "artificial_analysis_long_context_index",
    "long_context_index",
    "aa_lcr",
    "lcr",
  ]) != null);
  maybeAdd("multilingual_index", firstNumber(scopes, [
    "artificial_analysis_multilingual_index",
    "multilingual_index",
  ]) != null || scopes.some((scope) => Boolean(scope?.multilingual_aa)));
  maybeAdd("livecodebench", scopes.some((scope) => scope?.live_code_bench != null || scope?.livecodebench != null));
  maybeAdd("scicode", scopes.some((scope) => scope?.scicode != null));
  maybeAdd("aime", scopes.some((scope) => scope?.aime25_32x != null || scope?.aime_2025 != null || scope?.aime_25 != null || scope?.aime != null));
  maybeAdd("gpqa", scopes.some((scope) => scope?.gpqa_16x != null || scope?.gpqa != null));
  maybeAdd("ifbench", scopes.some((scope) => scope?.ifbench_8x != null || scope?.ifbench != null));
  maybeAdd("terminalbench_hard", scopes.some((scope) => scope?.terminal_bench_hard != null || scope?.terminalbench_hard != null));
  maybeAdd("aa_lcr", scopes.some((scope) => scope?.aa_lcr != null || scope?.lcr != null || scope?.long_context_index != null || scope?.artificial_analysis_long_context_index != null));

  return fields.sort((a, b) => a.localeCompare(b));
}

function normalizeArtificialAnalysisApiRecord(value: unknown, index: number): ArtificialAnalysisApiRecord {
  const record = requireObject(value, `Artificial Analysis API model record at index ${index}`);
  const slug = optionalString(record.slug);
  if (!slug) {
    throw new Error(`Artificial Analysis API model record at index ${index} must include slug.`);
  }

  const creatorRecord = record.model_creator && typeof record.model_creator === "object"
    ? (record.model_creator as Record<string, unknown>)
    : null;
  const evaluationsRecord = record.evaluations && typeof record.evaluations === "object" && !Array.isArray(record.evaluations)
    ? (record.evaluations as Record<string, unknown>)
    : null;
  const pricingRecord = record.pricing && typeof record.pricing === "object" && !Array.isArray(record.pricing)
    ? (record.pricing as Record<string, unknown>)
    : null;
  const metricScopes = [record, evaluationsRecord];

  return {
    id: optionalString(record.id),
    slug,
    model_name: optionalString(record.model_name) ?? optionalString(record.name),
    creator_name: optionalString(creatorRecord?.name),
    creator_slug: optionalString(creatorRecord?.slug),
    intelligence_index: firstNumber(metricScopes, [
      "artificial_analysis_intelligence_index",
      "intelligence_index",
      "estimated_intelligence_index",
    ]),
    coding_index: firstNumber(metricScopes, [
      "artificial_analysis_coding_index",
      "coding_index",
    ]),
    math_index: firstNumber(metricScopes, [
      "artificial_analysis_math_index",
      "math_index",
    ]),
    agentic_index: firstNumber(metricScopes, [
      "artificial_analysis_agentic_index",
      "agentic_index",
    ]),
    long_context_index: firstNumber(metricScopes, [
      "artificial_analysis_long_context_index",
      "long_context_index",
      "aa_lcr",
      "lcr",
    ]),
    multilingual_index:
      firstNumber(metricScopes, [
        "artificial_analysis_multilingual_index",
        "multilingual_index",
      ])
      ?? deriveMultilingualAggregate(evaluationsRecord?.multilingual_aa ?? record.multilingual_aa),
    multilingual_scores_present:
      Boolean(evaluationsRecord?.multilingual_aa)
      || Boolean(record.multilingual_aa)
      || firstNumber(metricScopes, ["artificial_analysis_multilingual_index", "multilingual_index"]) != null,
    median_output_speed: firstNumber([record], [
      "artificial_analysis_speed",
      "median_output_speed",
      "median_output_tokens_per_second",
      "output_speed",
    ]),
    price_1m_input_tokens: firstNumber([record, pricingRecord], [
      "artificial_analysis_price_input_per_1m_tokens",
      "price_1m_input_tokens",
    ]),
    price_1m_output_tokens: firstNumber([record, pricingRecord], [
      "artificial_analysis_price_output_per_1m_tokens",
      "price_1m_output_tokens",
    ]),
    host_api_ids: extractHostApiIds(record),
    benchmark_fields_present: benchmarkFieldsPresent(metricScopes),
  };
}

function normalizeApiResponse(payload: unknown): ArtificialAnalysisApiRecord[] {
  const records = (() => {
    if (Array.isArray(payload)) {
      return payload;
    }
    if (payload && typeof payload === "object") {
      if (Array.isArray((payload as { data?: unknown[] }).data)) {
        return (payload as { data: unknown[] }).data;
      }
      if (Array.isArray((payload as { models?: unknown[] }).models)) {
        return (payload as { models: unknown[] }).models;
      }
      if (Array.isArray((payload as { results?: unknown[] }).results)) {
        return (payload as { results: unknown[] }).results;
      }
    }
    throw new Error("Artificial Analysis API response must be an array or contain a data/models/results array.");
  })();

  return records.map((record, index) => normalizeArtificialAnalysisApiRecord(record, index));
}

export async function fetchArtificialAnalysisApiModels(
  params: FetchArtificialAnalysisApiModelsParams,
): Promise<ArtificialAnalysisApiRecord[]> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error("A non-empty API key is required for Artificial Analysis evidence.");
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const apiUrl = (params.apiUrl ?? DEFAULT_AA_API_URL).trim();
  const response = await fetchImpl(apiUrl, {
    headers: {
      accept: "application/json",
      "x-api-key": apiKey,
    },
  });
  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`Artificial Analysis API request failed: HTTP ${response.status} ${response.statusText}${bodyText ? ` - ${bodyText}` : ""}`);
  }

  const payload = await response.json();
  return normalizeApiResponse(payload);
}

type RegistryOffering = RegistryArtifact["offerings"][number];

type OfferingLookup = {
  exact: Map<string, RegistryOffering>;
  normalized: Map<string, RegistryOffering>;
};

function buildOfferingLookup(registry: RegistryArtifact): OfferingLookup {
  const exact = new Map<string, RegistryOffering>();
  const normalizedCandidates = new Map<string, Set<string>>();
  const offeringsByExact = new Map<string, RegistryOffering>();
  const modelsById = new Map(registry.models.map((model) => [model.id, model]));

  for (const offering of registry.offerings) {
    const model = modelsById.get(offering.model_id);
    const candidates = uniqueStrings([
      offering.model_id,
      offering.provider_specific_name,
      ...(model?.source_aliases ?? []),
    ]);
    for (const candidate of candidates) {
      if (!exact.has(candidate)) {
        exact.set(candidate, offering);
      }
      offeringsByExact.set(candidate, offering);
      const normalized = normalizeIdentifier(candidate);
      if (!normalized) {
        continue;
      }
      const bucket = normalizedCandidates.get(normalized) ?? new Set<string>();
      bucket.add(candidate);
      normalizedCandidates.set(normalized, bucket);
    }
  }

  const normalized = new Map<string, RegistryOffering>();
  for (const [key, candidates] of normalizedCandidates) {
    if (candidates.size !== 1) {
      continue;
    }
    const [onlyCandidate] = [...candidates];
    const offering = offeringsByExact.get(onlyCandidate);
    if (offering) {
      normalized.set(key, offering);
    }
  }

  return { exact, normalized };
}

function candidateIdentifiers(record: ArtificialAnalysisApiRecord): string[] {
  return uniqueStrings([
    ...record.host_api_ids,
    record.slug,
    record.creator_slug && record.slug ? `${record.creator_slug}/${record.slug}` : null,
  ]);
}

function mapOffering(
  lookup: OfferingLookup,
  record: ArtificialAnalysisApiRecord,
): RegistryOffering | null {
  for (const candidate of candidateIdentifiers(record)) {
    const offering = lookup.exact.get(candidate);
    if (offering) {
      return offering;
    }
  }
  for (const candidate of candidateIdentifiers(record)) {
    const normalized = normalizeIdentifier(candidate);
    if (!normalized) {
      continue;
    }
    const offering = lookup.normalized.get(normalized);
    if (offering) {
      return offering;
    }
  }
  return null;
}

function buildSupport(record: ArtificialAnalysisApiRecord): ArtificialAnalysisEvidenceRecord["support"] {
  const explicit = (): EvaluationEvidenceSupportStatus => "explicit_signal";
  const missing = (): EvaluationEvidenceSupportStatus => "not_stated";

  return {
    capability_dimensions: {
      general: record.intelligence_index != null ? explicit() : missing(),
      coding:
        record.coding_index != null
        || record.benchmark_fields_present.includes("livecodebench")
        || record.benchmark_fields_present.includes("scicode")
          ? explicit()
          : missing(),
      agentic_tools:
        record.agentic_index != null
        || record.benchmark_fields_present.includes("ifbench")
        || record.benchmark_fields_present.includes("terminalbench_hard")
          ? explicit()
          : missing(),
      math_reasoning:
        record.math_index != null
        || record.benchmark_fields_present.includes("aime")
        || record.benchmark_fields_present.includes("gpqa")
          ? explicit()
          : missing(),
      multilingual:
        record.multilingual_index != null || record.multilingual_scores_present
          ? explicit()
          : missing(),
      long_context:
        record.long_context_index != null || record.benchmark_fields_present.includes("aa_lcr")
          ? explicit()
          : missing(),
    },
  };
}

function buildApiEvidence(record: ArtificialAnalysisApiRecord): ArtificialAnalysisApiEvidence {
  return {
    aa_model_id: record.id,
    model_name: record.model_name,
    aa_model_slug: record.slug,
    creator_name: record.creator_name,
    creator_slug: record.creator_slug,
    host_api_ids: [...record.host_api_ids],
    intelligence_index: record.intelligence_index,
    coding_index: record.coding_index,
    math_index: record.math_index,
    agentic_index: record.agentic_index,
    long_context_index: record.long_context_index,
    multilingual_index: record.multilingual_index,
    multilingual_scores_present: record.multilingual_scores_present,
    median_output_speed: record.median_output_speed,
    price_1m_input_tokens: record.price_1m_input_tokens,
    price_1m_output_tokens: record.price_1m_output_tokens,
    benchmark_fields_present: [...record.benchmark_fields_present],
  };
}

export async function fetchArtificialAnalysisPageEvidenceMap(
  slugs: string[],
  fetchImpl: FetchLike = fetch,
): Promise<Map<string, ArtificialAnalysisPageEvidence>> {
  const map = new Map<string, ArtificialAnalysisPageEvidence>();
  for (const slug of [...new Set(slugs.map((value) => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))) {
    map.set(slug, await fetchArtificialAnalysisModelPageEvidence(slug, fetchImpl));
  }
  return map;
}

export function buildArtificialAnalysisEvidenceArtifact(
  params: BuildArtificialAnalysisEvidenceArtifactParams,
): ArtificialAnalysisEvidenceArtifact {
  const offeringLookup = buildOfferingLookup(params.registry);
  const records: ArtificialAnalysisEvidenceRecord[] = [];
  let unmappedRecordCount = 0;

  for (const apiRecord of [...params.apiRecords].sort((a, b) => a.slug.localeCompare(b.slug))) {
    const offering = mapOffering(offeringLookup, apiRecord);
    if (!offering) {
      unmappedRecordCount += 1;
      continue;
    }

    const pageEvidence = params.pageEvidenceBySlug.get(apiRecord.slug) ?? defaultPageEvidence(`https://artificialanalysis.ai/models/${apiRecord.slug}`);
    records.push({
      offering_id: offering.offering_id,
      provider_id: offering.provider_id,
      model_id: offering.model_id,
      source_id: `artificial-analysis:${apiRecord.id ?? apiRecord.slug}`,
      source_ids: uniqueStrings([
        apiRecord.id ? `aa-model:${apiRecord.id}` : null,
        `aa-slug:${apiRecord.slug}`,
        ...apiRecord.host_api_ids.map((value) => `aa-host-api:${value}`),
        pageEvidence.page_url ? `aa-model-page:${pageEvidence.page_url}` : null,
      ]),
      model_page_url: pageEvidence.page_url,
      api_evidence: buildApiEvidence(apiRecord),
      page_evidence: pageEvidence,
      support: buildSupport(apiRecord),
    });
  }

  const sourceSurfaces: ArtificialAnalysisSourceSurface[] = [
    {
      kind: "api_v2_llms_models",
      url: (params.apiUrl ?? DEFAULT_AA_API_URL).trim(),
    },
    {
      kind: "model_page",
      url: "https://artificialanalysis.ai/models/{slug}",
    },
  ];

  return {
    artifact_type: ARTIFICIAL_ANALYSIS_EVIDENCE_ARTIFACT_TYPE,
    generated_at: params.generatedAt,
    registry_generated_at: params.registry.generated_at,
    adapter: {
      name: "fusion",
      kind: "artificial_analysis_evidence_adapter",
      version: ARTIFICIAL_ANALYSIS_EVIDENCE_ADAPTER_VERSION,
    },
    source_surfaces: sourceSurfaces,
    record_count: records.length,
    unmapped_record_count: unmappedRecordCount,
    records: records.sort((a, b) => a.offering_id.localeCompare(b.offering_id)),
  };
}
