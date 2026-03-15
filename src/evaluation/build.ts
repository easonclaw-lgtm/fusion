import type { RegistryArtifact } from "../registry/index.js";
import {
  buildWorkloadCoverageSummary,
  normalizeCapabilityFeatures,
  normalizeScoreInput,
  normalizeThroughputProfile,
} from "./normalize.js";
import type {
  EvaluationArtifact,
  EvaluationBuildParams,
  EvaluationInputRecord,
} from "./types.js";

function normalizeInputRecord(record: EvaluationInputRecord): EvaluationInputRecord {
  const offeringId = record.offering_id.trim();
  if (!offeringId) {
    throw new Error("offering_id must not be empty.");
  }
  return {
    ...record,
    offering_id: offeringId,
    evidence: {
      source_ids: [...new Set((record.evidence?.source_ids ?? []).map((entry) => entry.trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
      benchmark_families: [...new Set(
        (record.evidence?.benchmark_families ?? []).map((entry) => entry.trim()).filter(Boolean),
      )].sort((a, b) => a.localeCompare(b)),
    },
  };
}

function sortRecords(records: EvaluationInputRecord[]): EvaluationInputRecord[] {
  return [...records].sort((a, b) => a.offering_id.localeCompare(b.offering_id));
}

export function buildEvaluationArtifact(params: EvaluationBuildParams): EvaluationArtifact {
  const normalizedRecords = params.records.map(normalizeInputRecord);
  const duplicateOfferingIds = normalizedRecords
    .map((record) => record.offering_id)
    .filter((offeringId, index, values) => values.indexOf(offeringId) !== index);
  if (duplicateOfferingIds.length > 0) {
    throw new Error(`Duplicate offering_id values are not allowed: ${[...new Set(duplicateOfferingIds)].join(", ")}`);
  }

  const offeringIndex = new Map(
    params.registry.offerings.map((offering) => [offering.offering_id, offering] as const),
  );

  const evaluations = sortRecords(normalizedRecords).map((record) => {
    const offering = offeringIndex.get(record.offering_id);
    if (!offering) {
      throw new Error(`Unknown offering_id "${record.offering_id}" for evaluation input.`);
    }
    const capabilityFeatures = normalizeCapabilityFeatures(record.capability_features);
    return {
      offering_id: offering.offering_id,
      provider_id: offering.provider_id,
      model_id: offering.model_id,
      capability_features: capabilityFeatures,
      workload_coverage: buildWorkloadCoverageSummary(capabilityFeatures),
      confidence: normalizeScoreInput(record.confidence, "confidence"),
      provider_throughput_profile: normalizeThroughputProfile(record.provider_throughput_profile),
      compatibility_prior: normalizeScoreInput(record.compatibility_prior, "compatibility_prior"),
      evidence: {
        source_ids: record.evidence?.source_ids ?? [],
        benchmark_families: record.evidence?.benchmark_families ?? [],
      },
    };
  });

  return {
    generated_at: params.generatedAt,
    registry_generated_at: params.registry.generated_at,
    evaluations,
  };
}
