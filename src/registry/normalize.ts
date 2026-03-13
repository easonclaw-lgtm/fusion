import type { RegistrySourceRecord } from "./types.js";

function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeProviderId(value: string): string {
  const normalized = slugify(value);
  if (!normalized) {
    throw new Error("provider_id must not be empty.");
  }
  return normalized;
}

export function normalizeModelId(value: string): string {
  const normalized = slugify(value);
  if (!normalized) {
    throw new Error("model_id must not be empty.");
  }
  return normalized;
}

export function canonicalModelId(record: RegistrySourceRecord): string {
  const providerId = normalizeProviderId(record.provider_id);
  const modelId = normalizeModelId(record.model_id);
  return modelId.includes("/") ? modelId : `${providerId}/${modelId}`;
}

export function canonicalOfferingId(record: RegistrySourceRecord): string {
  return `${normalizeProviderId(record.provider_id)}::${canonicalModelId(record)}`;
}

export function mergeAliases(...lists: Array<string[] | undefined>): string[] {
  return [...new Set(
    lists
      .flatMap((list) => list ?? [])
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
      .map((entry) => slugify(entry))
      .filter((entry) => entry.length > 0)
  )].sort((a, b) => a.localeCompare(b));
}

export function mergeModalities(...lists: Array<string[] | undefined>): string[] {
  return [...new Set(
    lists
      .flatMap((list) => list ?? [])
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0)
  )].sort((a, b) => a.localeCompare(b));
}

export function inferModelFamily(modelId: string): string {
  const [, modelPart = modelId] = modelId.split("/", 2);
  return modelPart.split(/[-_.]/, 1)[0] ?? modelPart;
}

export function inferVendor(providerId: string): string {
  return providerId.split("/", 1)[0] ?? providerId;
}

