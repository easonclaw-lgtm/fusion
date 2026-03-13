import {
  canonicalModelId,
  canonicalOfferingId,
  inferModelFamily,
  inferVendor,
  mergeAliases,
  mergeModalities,
  normalizeProviderId,
} from "./normalize.js";
import type {
  RegistryArtifact,
  RegistryModel,
  RegistryOffering,
  RegistryProvider,
  RegistrySourceMapEntry,
  RegistrySourceRecord,
} from "./types.js";

type NormalizedSourceRecord = RegistrySourceRecord & {
  source_id: string;
  provider_id: string;
  model_id: string;
};

const SOURCE_PRIORITY: Record<RegistrySourceRecord["source_type"], number> = {
  inferred: 0,
  catalog: 1,
  model_card: 2,
  manual: 3,
};

function normalizeSourceRecord(record: RegistrySourceRecord): NormalizedSourceRecord {
  const sourceId = record.source_id.trim();
  if (!sourceId) {
    throw new Error("source_id must not be empty.");
  }
  return {
    ...record,
    source_id: sourceId,
    provider_id: record.provider_id.trim(),
    model_id: record.model_id.trim(),
  };
}

function sortRecords(records: NormalizedSourceRecord[]): NormalizedSourceRecord[] {
  return [...records].sort((a, b) => {
    const aOffering = canonicalOfferingId(a);
    const bOffering = canonicalOfferingId(b);
    if (aOffering !== bOffering) {
      return aOffering.localeCompare(bOffering);
    }
    if (SOURCE_PRIORITY[a.source_type] !== SOURCE_PRIORITY[b.source_type]) {
      return SOURCE_PRIORITY[a.source_type] - SOURCE_PRIORITY[b.source_type];
    }
    return a.source_id.localeCompare(b.source_id);
  });
}

export function buildRegistryArtifact(params: {
  generatedAt: string;
  records: RegistrySourceRecord[];
}): RegistryArtifact {
  const normalizedRecords = params.records.map(normalizeSourceRecord);
  const duplicateSourceIds = normalizedRecords
    .map((record) => record.source_id)
    .filter((sourceId, index, values) => values.indexOf(sourceId) !== index);
  if (duplicateSourceIds.length > 0) {
    throw new Error(`Duplicate source_id values are not allowed: ${[...new Set(duplicateSourceIds)].join(", ")}`);
  }

  const providerMap = new Map<string, RegistryProvider>();
  const modelMap = new Map<string, RegistryModel>();
  const offeringMap = new Map<string, RegistryOffering>();
  const sourceMap: RegistrySourceMapEntry[] = [];

  for (const record of sortRecords(normalizedRecords)) {
    const providerId = normalizeProviderId(record.provider_id);
    const modelId = canonicalModelId(record);
    const offeringId = canonicalOfferingId(record);
    const provider = providerMap.get(providerId);
    providerMap.set(providerId, {
      id: providerId,
      name: record.provider_name?.trim() || provider?.name || providerId,
      provider_type: record.provider_type?.trim() || provider?.provider_type || null,
      access_tier: record.access_tier?.trim() || provider?.access_tier || null,
      last_seen_at: params.generatedAt,
    });

    const model = modelMap.get(modelId);
    modelMap.set(modelId, {
      id: modelId,
      family: inferModelFamily(modelId),
      vendor: inferVendor(providerId),
      display_name: record.model_name?.trim() || model?.display_name || modelId,
      source_aliases: mergeAliases(
        model?.source_aliases,
        record.aliases,
        record.model_name ? [record.model_name] : [],
        record.model_id ? [record.model_id] : [],
      ),
      modalities: mergeModalities(model?.modalities, record.modalities),
      metadata_snapshot: {
        ...(model?.metadata_snapshot ?? {}),
        ...(record.metadata ?? {}),
      },
    });

    const offering = offeringMap.get(offeringId);
    offeringMap.set(offeringId, {
      offering_id: offeringId,
      provider_id: providerId,
      model_id: modelId,
      provider_specific_name:
        record.offering_name?.trim()
        || offering?.provider_specific_name
        || record.model_name?.trim()
        || modelId,
      source_coverage: [...new Set([...(offering?.source_coverage ?? []), record.source_id])].sort((a, b) =>
        a.localeCompare(b),
      ),
      default_enabled: offering?.default_enabled ?? true,
    });

    sourceMap.push({
      source_id: record.source_id,
      source_type: record.source_type,
      provider_id: providerId,
      model_id: modelId,
      offering_id: offeringId,
    });
  }

  return {
    generated_at: params.generatedAt,
    providers: [...providerMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
    models: [...modelMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
    offerings: [...offeringMap.values()].sort((a, b) => a.offering_id.localeCompare(b.offering_id)),
    source_map: sourceMap.sort((a, b) => {
      if (a.offering_id !== b.offering_id) {
        return a.offering_id.localeCompare(b.offering_id);
      }
      return a.source_id.localeCompare(b.source_id);
    }),
  };
}
