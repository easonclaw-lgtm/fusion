import type { RegistrySourceRecord } from "../registry/index.js";
import {
  NVIDIA_DISCOVERY_ADAPTER_VERSION,
  type NvidiaDiscoveryMappedResult,
  type NvidiaDiscoveryMapParams,
  type NvidiaDiscoveryMetadata,
} from "./types.js";

function normalizeString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function normalizeOptionalStringArray(value: unknown, fieldName: string): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const normalized = value
    .map((entry) => {
      if (typeof entry !== "string" || entry.trim().length === 0) {
        throw new Error(`${fieldName} entries must be non-empty strings.`);
      }
      return entry.trim();
    });
  return [...new Set(normalized)].sort((a, b) => a.localeCompare(b));
}

function normalizeOptionalPositiveNumber(value: unknown, fieldName: string): number | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive finite number when present.`);
  }
  return value;
}

function normalizeOptionalNonNegativeNumber(value: unknown, fieldName: string): number | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative finite number when present.`);
  }
  return value;
}

function normalizeInputType(value: unknown, fieldName: string): NvidiaDiscoveryMetadata["input_type"] {
  if (value !== "text" && value !== "multimodal" && value !== "audio" && value !== "vision") {
    throw new Error(`${fieldName} must be one of: text, multimodal, audio, vision.`);
  }
  return value;
}

function normalizeBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean.`);
  }
  return value;
}

function normalizeLanguageSupport(value: unknown): NvidiaDiscoveryMetadata["language_support"] | undefined {
  if (value == null) {
    return undefined;
  }
  if (!value || typeof value !== "object") {
    throw new Error("language_support must be an object when present.");
  }
  const record = value as Record<string, unknown>;
  const source = record.source;
  if (source !== "nvidia_card" && source !== "inferred") {
    throw new Error('language_support.source must be "nvidia_card" or "inferred".');
  }
  const languageCodes = normalizeOptionalStringArray(record.language_codes, "language_support.language_codes") ?? [];
  const languageCount = record.language_count == null
    ? undefined
    : normalizeOptionalPositiveNumber(record.language_count, "language_support.language_count");
  return {
    language_codes: languageCodes,
    language_count: languageCount,
    source,
  };
}

function normalizeValueSources(value: unknown): NvidiaDiscoveryMetadata["value_sources"] | undefined {
  if (value == null) {
    return undefined;
  }
  if (!value || typeof value !== "object") {
    throw new Error("value_sources must be an object when present.");
  }
  const record = value as Record<string, unknown>;
  const context = record.context_window;
  const max = record.max_output_tokens;
  if (context !== "explicit" && context !== "fallback") {
    throw new Error('value_sources.context_window must be "explicit" or "fallback".');
  }
  if (max !== "explicit" && max !== "fallback") {
    throw new Error('value_sources.max_output_tokens must be "explicit" or "fallback".');
  }
  return {
    context_window: context,
    max_output_tokens: max,
  };
}

export function normalizeNvidiaDiscoveryMetadataEntries(payload: unknown): NvidiaDiscoveryMetadata[] {
  const entries = (() => {
    if (Array.isArray(payload)) {
      return payload;
    }
    if (payload && typeof payload === "object") {
      const record = payload as Record<string, unknown>;
      if (Array.isArray(record.inventory)) {
        return record.inventory;
      }
      if (Array.isArray(record.metadata)) {
        return record.metadata;
      }
    }
    throw new Error("NVIDIA discovery input must be an array, { inventory: [...] }, or { metadata: [...] } payload.");
  })();

  const normalized = entries.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`NVIDIA discovery input record at index ${index} must be an object.`);
    }
    const record = entry as Record<string, unknown>;
    return {
      name: normalizeString(record.name, `metadata[${index}].name`),
      nvidia_id: normalizeString(record.nvidia_id, `metadata[${index}].nvidia_id`),
      api_model_id: normalizeOptionalString(record.api_model_id),
      family: normalizeString(record.family, `metadata[${index}].family`),
      context_window: normalizeOptionalPositiveNumber(record.context_window, `metadata[${index}].context_window`),
      max_output_tokens: normalizeOptionalPositiveNumber(record.max_output_tokens, `metadata[${index}].max_output_tokens`),
      input_type: normalizeInputType(record.input_type, `metadata[${index}].input_type`),
      availability: normalizeBoolean(record.availability, `metadata[${index}].availability`),
      supports_tools: record.supports_tools == null ? undefined : normalizeBoolean(record.supports_tools, `metadata[${index}].supports_tools`),
      reasoning: record.reasoning == null ? undefined : normalizeBoolean(record.reasoning, `metadata[${index}].reasoning`),
      parser_quirks: normalizeOptionalStringArray(record.parser_quirks, `metadata[${index}].parser_quirks`),
      latency_ms: normalizeOptionalNonNegativeNumber(record.latency_ms, `metadata[${index}].latency_ms`),
      language_support: normalizeLanguageSupport(record.language_support),
      value_sources: normalizeValueSources(record.value_sources),
      model_card_url: normalizeOptionalString(record.model_card_url),
      source: normalizeOptionalString(record.source),
      card_extracted: record.card_extracted == null ? undefined : normalizeBoolean(record.card_extracted, `metadata[${index}].card_extracted`),
    } satisfies NvidiaDiscoveryMetadata;
  });

  const duplicateIds = normalized
    .map((entry) => entry.nvidia_id)
    .filter((nvidiaId, index, values) => values.indexOf(nvidiaId) !== index);
  if (duplicateIds.length > 0) {
    throw new Error(`Duplicate NVIDIA logical source entries are not allowed: ${[...new Set(duplicateIds)].sort((a, b) => a.localeCompare(b)).join(", ")}`);
  }

  return normalized.sort((a, b) => a.nvidia_id.localeCompare(b.nvidia_id));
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

function mapMetadataToRegistryRecord(metadata: NvidiaDiscoveryMetadata): RegistrySourceRecord {
  return {
    source_id: `catalog:${metadata.nvidia_id}`,
    source_type: "catalog",
    provider_id: "nvidia",
    provider_name: "NVIDIA",
    model_id: metadata.nvidia_id,
    model_name: metadata.name,
    aliases: [
      metadata.api_model_id,
      metadata.family !== metadata.nvidia_id.split("/", 1)[0] ? metadata.family : undefined,
    ].filter((value): value is string => typeof value === "string" && value.trim().length > 0),
    offering_name: metadata.api_model_id ?? metadata.nvidia_id,
    modalities: mapInputTypeToModalities(metadata.input_type),
    metadata: {
      discovery_adapter_version: NVIDIA_DISCOVERY_ADAPTER_VERSION,
      api_model_id: metadata.api_model_id ?? metadata.nvidia_id,
      family: metadata.family,
      context_window: metadata.context_window ?? null,
      max_output_tokens: metadata.max_output_tokens ?? null,
      input_type: metadata.input_type,
      availability: metadata.availability,
      supports_tools: metadata.supports_tools ?? null,
      reasoning: metadata.reasoning ?? null,
      parser_quirks: metadata.parser_quirks ?? [],
      latency_ms: metadata.latency_ms ?? null,
      language_support: metadata.language_support ?? null,
      value_sources: metadata.value_sources ?? null,
      model_card_url: metadata.model_card_url ?? null,
      source: metadata.source ?? null,
      card_extracted: metadata.card_extracted ?? null,
    },
  };
}

export function mapNvidiaMetadataToRegistrySourceRecords(metadata: NvidiaDiscoveryMetadata[]): RegistrySourceRecord[] {
  const normalized = normalizeNvidiaDiscoveryMetadataEntries(metadata);
  return normalized.map(mapMetadataToRegistryRecord);
}

export function buildNvidiaDiscoveryMappedResult(params: NvidiaDiscoveryMapParams): NvidiaDiscoveryMappedResult {
  const records = mapNvidiaMetadataToRegistrySourceRecords(params.metadata);
  return {
    generated_at: params.generatedAt,
    discovery_adapter_version: NVIDIA_DISCOVERY_ADAPTER_VERSION,
    input_mode: params.inputMode,
    source_url: typeof params.sourceUrl === "string" && params.sourceUrl.trim().length > 0 ? params.sourceUrl.trim() : null,
    record_count: records.length,
    records,
  };
}
