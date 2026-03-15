import type { RegistryArtifact } from "../registry/index.js";
import type { ThroughputProfileInput } from "../evaluation/index.js";
import {
  SEMANTIC_ANALYSIS_EVIDENCE_ADAPTER_VERSION,
  SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE,
  type EvaluationSourceArtifactProducer,
  type SemanticAnalysisEvidenceArtifact,
  type SemanticAnalysisEvidenceInputArtifact,
  type SemanticAnalysisEvidenceInputRecord,
  type SemanticAnalysisEvidenceRecord,
} from "./types.js";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeStringArray(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const normalized = values
    .map((value) => {
      if (!isNonEmptyString(value)) {
        throw new Error("Expected non-empty string entries.");
      }
      return value.trim();
    });
  return [...new Set(normalized)].sort((a, b) => a.localeCompare(b));
}

function normalizeThroughputProfile(value: ThroughputProfileInput | undefined): ThroughputProfileInput {
  return {
    rpm_ceiling: value?.rpm_ceiling ?? null,
    tpm_ceiling: value?.tpm_ceiling ?? null,
    concurrency_ceiling: value?.concurrency_ceiling ?? null,
    burst_score: value?.burst_score ?? null,
  };
}

function validateInputRecord(record: unknown, index: number): SemanticAnalysisEvidenceInputRecord {
  if (!record || typeof record !== "object") {
    throw new Error(`Semantic analysis input record at index ${index} must be an object.`);
  }
  const candidate = record as Record<string, unknown>;
  if (!isNonEmptyString(candidate.offering_id)) {
    throw new Error(`Semantic analysis input record at index ${index} must include offering_id.`);
  }
  if (!candidate.capability_features || typeof candidate.capability_features !== "object") {
    throw new Error(`Semantic analysis input record at index ${index} must include capability_features.`);
  }
  if (typeof candidate.confidence !== "number" || !Number.isFinite(candidate.confidence)) {
    throw new Error(`Semantic analysis input record at index ${index} must include numeric confidence.`);
  }
  if (typeof candidate.compatibility_prior !== "number" || !Number.isFinite(candidate.compatibility_prior)) {
    throw new Error(`Semantic analysis input record at index ${index} must include numeric compatibility_prior.`);
  }
  if (!candidate.analysis || typeof candidate.analysis !== "object") {
    throw new Error(`Semantic analysis input record at index ${index} must include analysis metadata.`);
  }
  const analysis = candidate.analysis as Record<string, unknown>;
  if (analysis.analysis_kind !== "manual" && analysis.analysis_kind !== "ai_assisted" && analysis.analysis_kind !== "rule_based") {
    throw new Error(
      `Semantic analysis input record at index ${index} must include analysis.analysis_kind as "manual", "ai_assisted", or "rule_based".`,
    );
  }
  if (!isNonEmptyString(analysis.summary)) {
    throw new Error(`Semantic analysis input record at index ${index} must include analysis.summary.`);
  }

  return {
    offering_id: candidate.offering_id.trim(),
    capability_features: candidate.capability_features as SemanticAnalysisEvidenceInputRecord["capability_features"],
    confidence: candidate.confidence,
    compatibility_prior: candidate.compatibility_prior,
    provider_throughput_profile: normalizeThroughputProfile(candidate.provider_throughput_profile as ThroughputProfileInput | undefined),
    analysis: {
      analysis_kind: analysis.analysis_kind,
      summary: analysis.summary.trim(),
      source_ids: normalizeStringArray(analysis.source_ids),
      benchmark_families: normalizeStringArray(analysis.benchmark_families),
      uncertainty_flags: normalizeStringArray(analysis.uncertainty_flags),
      advisory_artifact_ids: normalizeStringArray(analysis.advisory_artifact_ids),
    },
  };
}

export function normalizeSemanticAnalysisEvidenceInput(payload: unknown): {
  producer: EvaluationSourceArtifactProducer;
  sourceArtifacts: string[];
  notes: string[];
  records: SemanticAnalysisEvidenceInputRecord[];
} {
  if (Array.isArray(payload)) {
    return {
      producer: {
        name: "local-input",
        kind: "semantic_analysis_fixture",
      },
      sourceArtifacts: [],
      notes: [],
      records: payload.map((record, index) => validateInputRecord(record, index)),
    };
  }
  if (!payload || typeof payload !== "object") {
    throw new Error(
      "Semantic analysis input must be an array, { records: [...] }, or a fusion.evaluation_semantic_analysis_evidence.v1 artifact.",
    );
  }

  const record = payload as Record<string, unknown>;
  if (record.artifact_type === SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE) {
    if (!isNonEmptyString(record.generated_at)) {
      throw new Error("Semantic analysis evidence artifact input must include generated_at.");
    }
    if (!record.producer || typeof record.producer !== "object") {
      throw new Error("Semantic analysis evidence artifact input must include producer.");
    }
    const producer = record.producer as Record<string, unknown>;
    if (!isNonEmptyString(producer.name) || !isNonEmptyString(producer.kind)) {
      throw new Error("Semantic analysis evidence artifact input must include producer.name and producer.kind.");
    }
    if (!Array.isArray(record.records)) {
      throw new Error("Semantic analysis evidence artifact input must include records.");
    }
    return {
      producer: {
        name: producer.name.trim(),
        kind: producer.kind.trim(),
        version: isNonEmptyString(producer.version) ? producer.version.trim() : undefined,
      },
      sourceArtifacts: normalizeStringArray(record.source_artifacts),
      notes: normalizeStringArray(record.notes),
      records: record.records.map((entry, index) => validateInputRecord(entry, index)),
    };
  }
  if (Array.isArray(record.records)) {
    return {
      producer: {
        name: "local-input",
        kind: "semantic_analysis_fixture",
      },
      sourceArtifacts: [],
      notes: [],
      records: record.records.map((entry, index) => validateInputRecord(entry, index)),
    };
  }

  throw new Error(
    "Semantic analysis input must be an array, { records: [...] }, or a fusion.evaluation_semantic_analysis_evidence.v1 artifact.",
  );
}

type BuildSemanticAnalysisEvidenceParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  input: ReturnType<typeof normalizeSemanticAnalysisEvidenceInput>;
};

export function buildSemanticAnalysisEvidenceArtifact(
  params: BuildSemanticAnalysisEvidenceParams,
): SemanticAnalysisEvidenceArtifact {
  const offeringById = new Map(params.registry.offerings.map((offering) => [offering.offering_id, offering]));
  const seen = new Set<string>();
  const records: SemanticAnalysisEvidenceRecord[] = params.input.records
    .map((record) => {
      if (seen.has(record.offering_id)) {
        throw new Error(`Duplicate semantic analysis evidence offering_id is not allowed: ${record.offering_id}`);
      }
      seen.add(record.offering_id);
      const offering = offeringById.get(record.offering_id);
      if (!offering) {
        throw new Error(`Unknown offering_id in semantic analysis evidence input: ${record.offering_id}`);
      }
      return {
        offering_id: record.offering_id,
        provider_id: offering.provider_id,
        model_id: offering.model_id,
        capability_features: record.capability_features,
        confidence: record.confidence,
        compatibility_prior: record.compatibility_prior,
        provider_throughput_profile: normalizeThroughputProfile(record.provider_throughput_profile),
        analysis: {
          analysis_kind: record.analysis.analysis_kind,
          summary: record.analysis.summary,
          source_ids: record.analysis.source_ids ?? [],
          benchmark_families: record.analysis.benchmark_families ?? [],
          uncertainty_flags: record.analysis.uncertainty_flags ?? [],
          advisory_artifact_ids: record.analysis.advisory_artifact_ids ?? [],
        },
      };
    })
    .sort((a, b) => a.offering_id.localeCompare(b.offering_id));

  return {
    artifact_type: SEMANTIC_ANALYSIS_EVIDENCE_ARTIFACT_TYPE,
    generated_at: params.generatedAt,
    registry_generated_at: params.registry.generated_at,
    adapter: {
      name: params.input.producer.name,
      kind: params.input.producer.kind,
      version: params.input.producer.version ?? SEMANTIC_ANALYSIS_EVIDENCE_ADAPTER_VERSION,
    },
    source_artifacts: [...params.input.sourceArtifacts].sort((a, b) => a.localeCompare(b)),
    notes: [...params.input.notes].sort((a, b) => a.localeCompare(b)),
    record_count: records.length,
    records,
  };
}
