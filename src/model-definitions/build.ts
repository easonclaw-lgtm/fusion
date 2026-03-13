import type { CapabilityProfile } from "../core/capability_profile.js";
import { renderOpenClawModel, validateOpenClawModelDefinition } from "../orchestrators/openclaw/renderer.js";
import type { RegistryArtifact } from "../registry/index.js";
import {
  OPENCLAW_MODEL_DEFINITION_POLICY_VERSION,
  type OpenClawModelDefinitionRow,
  type OpenClawModelDefinitionsArtifact,
  type OpenClawModelDefinitionsBuildParams,
} from "./types.js";

function sortStrings(values: string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function canonicalModelId(profile: CapabilityProfile): string {
  return (profile.api_model_id ?? profile.nvidia_id).trim();
}

function assertNonEmptyString(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(`${label} must be a non-empty string.`);
  }
  return normalized;
}

function validateOfferingIds(offeringIds: string[], modelId: string): string[] {
  if (offeringIds.length === 0) {
    throw new Error(`OpenClaw model-definition rows must include at least one offering_id for model_id "${modelId}".`);
  }

  const normalized = offeringIds.map((offeringId) => assertNonEmptyString(offeringId, `offering_id for ${modelId}`));
  const duplicates = normalized.filter((offeringId, index, values) => values.indexOf(offeringId) !== index);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate offering_ids are not allowed for model_id "${modelId}": ${sortStrings([...new Set(duplicates)]).join(", ")}`);
  }
  return sortStrings(normalized);
}

function validateRow(row: OpenClawModelDefinitionRow): OpenClawModelDefinitionRow {
  const modelId = assertNonEmptyString(row.model_id, "model_id");
  const providerId = assertNonEmptyString(row.provider_id, `provider_id for ${modelId}`);
  const definition = validateOpenClawModelDefinition(row.definition);
  if (definition.id !== modelId) {
    throw new Error(`OpenClaw model definition id "${definition.id}" must match row model_id "${modelId}".`);
  }

  return {
    model_id: modelId,
    provider_id: providerId,
    offering_ids: validateOfferingIds(row.offering_ids, modelId),
    definition,
  };
}

function buildSummary(rows: OpenClawModelDefinitionRow[]): OpenClawModelDefinitionsArtifact["summary"] {
  const providerCounts = new Map<string, number>();
  for (const row of rows) {
    providerCounts.set(row.provider_id, (providerCounts.get(row.provider_id) ?? 0) + 1);
  }

  return {
    model_count: rows.length,
    provider_counts: Object.fromEntries(
      [...providerCounts.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    ),
  };
}

export function normalizeOpenClawModelDefinitionsArtifact(
  artifact: OpenClawModelDefinitionsArtifact,
): OpenClawModelDefinitionsArtifact {
  if (artifact.runtime_target !== "openclaw") {
    throw new Error(`Unsupported runtime_target "${artifact.runtime_target}".`);
  }
  if (artifact.definition_policy_version !== OPENCLAW_MODEL_DEFINITION_POLICY_VERSION) {
    throw new Error(
      `Unsupported definition_policy_version "${artifact.definition_policy_version}". Expected "${OPENCLAW_MODEL_DEFINITION_POLICY_VERSION}".`,
    );
  }

  const rows = artifact.rows.map(validateRow).sort((a, b) => a.model_id.localeCompare(b.model_id));
  const duplicateModelIds = rows
    .map((row) => row.model_id)
    .filter((modelId, index, values) => values.indexOf(modelId) !== index);
  if (duplicateModelIds.length > 0) {
    throw new Error(`Duplicate model_id rows are not allowed: ${sortStrings([...new Set(duplicateModelIds)]).join(", ")}`);
  }

  const summary = buildSummary(rows);
  if (artifact.summary.model_count !== summary.model_count) {
    throw new Error(`summary.model_count must equal rows.length (${summary.model_count}).`);
  }

  const providerKeys = sortStrings(Object.keys(artifact.summary.provider_counts));
  const summaryKeys = sortStrings(Object.keys(summary.provider_counts));
  if (providerKeys.join("\u0000") !== summaryKeys.join("\u0000")) {
    throw new Error("summary.provider_counts keys must match the normalized rows.");
  }
  for (const providerId of summaryKeys) {
    if (artifact.summary.provider_counts[providerId] !== summary.provider_counts[providerId]) {
      throw new Error(`summary.provider_counts["${providerId}"] does not match the normalized rows.`);
    }
  }

  return {
    generated_at: artifact.generated_at,
    runtime_target: "openclaw",
    definition_policy_version: OPENCLAW_MODEL_DEFINITION_POLICY_VERSION,
    rows,
    summary,
  };
}

function createRegistryOfferingIndex(registry: RegistryArtifact): Map<string, { providerIds: string[]; offeringIds: string[] }> {
  const grouped = new Map<string, { providerIds: Set<string>; offeringIds: Set<string> }>();
  for (const offering of registry.offerings) {
    const current = grouped.get(offering.model_id) ?? { providerIds: new Set<string>(), offeringIds: new Set<string>() };
    current.providerIds.add(offering.provider_id);
    current.offeringIds.add(offering.offering_id);
    grouped.set(offering.model_id, current);
  }

  return new Map(
    [...grouped.entries()].map(([modelId, value]) => [
      modelId,
      {
        providerIds: sortStrings([...value.providerIds]),
        offeringIds: sortStrings([...value.offeringIds]),
      },
    ]),
  );
}

export function buildOpenClawModelDefinitionsArtifact(
  params: OpenClawModelDefinitionsBuildParams,
): OpenClawModelDefinitionsArtifact {
  const registryOfferingsByModelId = createRegistryOfferingIndex(params.registry);
  const duplicateModelIds = params.profiles
    .map(canonicalModelId)
    .filter((modelId, index, values) => values.indexOf(modelId) !== index);
  if (duplicateModelIds.length > 0) {
    throw new Error(`Duplicate CapabilityProfile model IDs are not allowed: ${sortStrings([...new Set(duplicateModelIds)]).join(", ")}`);
  }

  const rows: OpenClawModelDefinitionRow[] = params.profiles
    .slice()
    .sort((a, b) => canonicalModelId(a).localeCompare(canonicalModelId(b)))
    .flatMap((profile) => {
      const modelId = canonicalModelId(profile);
      const registryEntry = registryOfferingsByModelId.get(modelId);
      if (!registryEntry) {
        return [];
      }
      if (registryEntry.providerIds.length !== 1) {
        throw new Error(`Expected exactly one provider_id for model_id "${modelId}", found: ${registryEntry.providerIds.join(", ")}`);
      }

      return [{
        model_id: modelId,
        provider_id: registryEntry.providerIds[0]!,
        offering_ids: registryEntry.offeringIds,
        definition: renderOpenClawModel(profile),
      }];
    });

  return normalizeOpenClawModelDefinitionsArtifact({
    generated_at: params.generatedAt,
    runtime_target: "openclaw",
    definition_policy_version: OPENCLAW_MODEL_DEFINITION_POLICY_VERSION,
    rows,
    summary: buildSummary(rows),
  });
}

export function createOpenClawModelDefinitionIndex(
  artifact: OpenClawModelDefinitionsArtifact,
): Map<string, OpenClawModelDefinitionRow["definition"]> {
  const normalized = normalizeOpenClawModelDefinitionsArtifact(artifact);
  return new Map(normalized.rows.map((row) => [row.model_id, row.definition] as const));
}
