import {
  type NvidiaModelCardEvidenceRecord,
} from "../evaluation-evidence/index.js";
import type { RegistryArtifact } from "../registry/index.js";
import {
  SEMANTIC_ANALYSIS_PRODUCER_VERSION,
  type SemanticAnalysisProducerBuildParams,
  type SemanticAnalysisProducerBuildResult,
} from "./types.js";

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function normalizeOfferingIds(
  offeringIds: string[],
  nvidiaEvidenceRecords: NvidiaModelCardEvidenceRecord[],
): string[] {
  const known = new Set(nvidiaEvidenceRecords.map((record) => record.offering_id));
  const normalized = uniqueSorted(offeringIds.map((value) => value.trim()).filter((value) => value.length > 0));
  if (normalized.length === 0) {
    throw new Error("At least one offering_id is required for the semantic-analysis producer.");
  }
  for (const offeringId of normalized) {
    if (!known.has(offeringId)) {
      throw new Error(`Unknown offering_id for semantic-analysis producer: ${offeringId}`);
    }
  }
  return normalized;
}

function modelIndex(registry: RegistryArtifact): Map<string, RegistryArtifact["models"][number]> {
  return new Map(registry.models.map((model) => [model.id, model] as const));
}

export async function buildSemanticAnalysisEvidenceInputFromNvidiaEvidence(
  params: SemanticAnalysisProducerBuildParams,
): Promise<SemanticAnalysisProducerBuildResult> {
  const selectedOfferingIds = normalizeOfferingIds(params.offeringIds, params.nvidiaEvidenceRecords);
  const nvidiaByOfferingId = new Map(params.nvidiaEvidenceRecords.map((record) => [record.offering_id, record] as const));
  const registryModels = modelIndex(params.registry);
  const records: SemanticAnalysisProducerBuildResult["semanticInput"]["records"] = [];
  const omitted_offering_ids: string[] = [];
  const omission_reasons: Record<string, string> = {};
  const runId = `${params.generatedAt}:${params.backend.backend_provider}:${params.backend.backend_model_id}`;

  for (const offeringId of selectedOfferingIds) {
    const nvidiaRecord = nvidiaByOfferingId.get(offeringId)!;
    if (!nvidiaRecord.card_extracted || !nvidiaRecord.model_card_url) {
      omitted_offering_ids.push(offeringId);
      omission_reasons[offeringId] = "missing_model_card_evidence";
      continue;
    }

    const backendResult = await params.backend.analyzeRow({
      offering_id: offeringId,
      provider_id: nvidiaRecord.provider_id,
      model_id: nvidiaRecord.model_id,
      registry_model: registryModels.get(nvidiaRecord.model_id) ?? null,
      nvidia_evidence: nvidiaRecord,
    });

    if (backendResult.action === "omit") {
      omitted_offering_ids.push(offeringId);
      omission_reasons[offeringId] = backendResult.omission_reason;
      continue;
    }

    records.push({
      offering_id: offeringId,
      capability_features: backendResult.capability_features,
      confidence: backendResult.confidence,
      compatibility_prior: backendResult.compatibility_prior,
      provider_throughput_profile: backendResult.provider_throughput_profile,
      analysis: {
        analysis_kind: params.backend.analysis_kind,
        summary: backendResult.summary,
        source_ids: uniqueSorted([
          `semantic-analysis:${runId}:${offeringId}`,
          `model-card-url:${nvidiaRecord.model_card_url}`,
        ]),
        benchmark_families: uniqueSorted(backendResult.benchmark_families ?? []),
        uncertainty_flags: uniqueSorted(backendResult.uncertainty_flags ?? []),
        advisory_artifact_ids: [],
      },
    });
  }

  if (records.length === 0) {
    throw new Error("Semantic-analysis producer emitted no supported rows.");
  }

  return {
    selected_offering_count: selectedOfferingIds.length,
    emitted_record_count: records.length,
    omitted_offering_ids: uniqueSorted(omitted_offering_ids),
    omission_reasons,
    semanticInput: {
      artifact_type: "fusion.evaluation_semantic_analysis_evidence.v1",
      generated_at: params.generatedAt,
      producer: {
        name: "fusion",
        kind: "semantic_analysis_producer",
        version: SEMANTIC_ANALYSIS_PRODUCER_VERSION,
      },
      source_artifacts: [params.nvidiaEvidencePath],
      notes: [
        `semantic_backend=${params.backend.backend_provider}/${params.backend.backend_model_id}`,
        "Rows are emitted only when semantic-analysis evidence can be supported explicitly from NVIDIA model-card evidence.",
        "Unsupported rows are intentionally omitted instead of fabricating capability, confidence, or compatibility semantics.",
      ],
      records: records.sort((a, b) => a.offering_id.localeCompare(b.offering_id)),
    },
  };
}
