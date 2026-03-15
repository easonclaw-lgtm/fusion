import type { EvaluationInputSourceArtifact } from "../evaluation/index.js";
import type { RegistryArtifact } from "../registry/index.js";
import {
  EVALUATION_PRODUCER_VERSION,
  type EvaluationProducerResult,
  type ArtificialAnalysisEvidenceArtifact,
  type NvidiaModelCardEvidenceArtifact,
} from "./types.js";

type BuildEvaluationProducerArtifactParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  nvidiaEvidence: NvidiaModelCardEvidenceArtifact;
  aaEvidence: ArtificialAnalysisEvidenceArtifact;
  sourceArtifacts?: string[];
};

type CapabilityFeatureRecord = EvaluationInputSourceArtifact["records"][number]["capability_features"];

function clampScore(value: number): number {
  return Number(Math.max(0, Math.min(100, value)).toFixed(6));
}

function scaleAaScore(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error("Artificial Analysis score must be finite.");
  }
  if (value >= 0 && value <= 1) {
    return clampScore(value * 100);
  }
  return clampScore(value);
}

function hasExplicitCoverage(
  record: ArtificialAnalysisEvidenceArtifact["records"][number],
): boolean {
  return Object.values(record.support.capability_dimensions).some((status) => status === "explicit_signal");
}

function buildCapabilityFeatures(
  record: ArtificialAnalysisEvidenceArtifact["records"][number],
): CapabilityFeatureRecord | null {
  const metricEntries: Array<[keyof CapabilityFeatureRecord, number | null]> = [
    ["general", record.api_evidence.intelligence_index],
    ["coding", record.api_evidence.coding_index],
    ["agentic_tools", record.api_evidence.agentic_index],
    ["math_reasoning", record.api_evidence.math_index],
    ["multilingual", record.api_evidence.multilingual_index],
    ["long_context", record.api_evidence.long_context_index],
  ];
  const entries: Array<[keyof CapabilityFeatureRecord, number]> = [];
  for (const [dimension, value] of metricEntries) {
    if (value != null) {
      entries.push([dimension, scaleAaScore(value)]);
    }
  }

  if (entries.length === 0) {
    return null;
  }

  return Object.fromEntries(entries) as CapabilityFeatureRecord;
}

function deriveConfidence(
  nvidiaRecord: NvidiaModelCardEvidenceArtifact["records"][number],
  aaRecord: ArtificialAnalysisEvidenceArtifact["records"][number],
): number {
  const corroborationCount = [
    nvidiaRecord.support.capability_dimensions.coding === "explicit_signal",
    nvidiaRecord.support.capability_dimensions.agentic_tools === "explicit_signal",
    nvidiaRecord.support.capability_dimensions.multilingual === "explicit_signal",
    nvidiaRecord.facts.context_window != null || aaRecord.page_evidence.context_window != null,
  ].filter(Boolean).length;

  return clampScore(
    55
      + (nvidiaRecord.page_evidence.fetch_status === "fetched" ? 8 : 0)
      + (aaRecord.page_evidence.fetch_status === "fetched" ? 8 : 0)
      + (corroborationCount * 5),
  );
}

function deriveCompatibilityPrior(
  nvidiaRecord: NvidiaModelCardEvidenceArtifact["records"][number],
  aaRecord: ArtificialAnalysisEvidenceArtifact["records"][number],
): number {
  const textInputSupported = aaRecord.page_evidence.input_modalities.includes("text");
  const textOutputSupported = aaRecord.page_evidence.output_modalities.includes("text");
  const agentReady =
    nvidiaRecord.facts.supports_tools === true
    || nvidiaRecord.page_evidence.capability_hints.agent_ready === "explicit_signal";
  const textPathFit =
    nvidiaRecord.facts.input_type === "text"
    || nvidiaRecord.page_evidence.capability_hints.text_only === "explicit_signal"
    || textInputSupported;

  return clampScore(
    55
      + (nvidiaRecord.facts.availability ? 10 : 0)
      + (textInputSupported ? 10 : 0)
      + (textOutputSupported ? 10 : 0)
      + (aaRecord.page_evidence.provider_count != null && aaRecord.page_evidence.provider_count > 0 ? 5 : 0)
      + (agentReady ? 5 : 0)
      + (textPathFit ? 5 : 0),
  );
}

function buildBenchmarkFamilies(
  record: ArtificialAnalysisEvidenceArtifact["records"][number],
): string[] {
  const families = new Set<string>();
  if (record.api_evidence.intelligence_index != null) {
    families.add("general");
  }
  if (record.api_evidence.coding_index != null) {
    families.add("coding");
  }
  if (record.api_evidence.agentic_index != null) {
    families.add("agentic_tools");
  }
  if (record.api_evidence.math_index != null) {
    families.add("math_reasoning");
  }
  if (record.api_evidence.multilingual_index != null || record.api_evidence.multilingual_scores_present) {
    families.add("multilingual");
  }
  if (record.api_evidence.long_context_index != null) {
    families.add("long_context");
  }
  return [...families].sort((a, b) => a.localeCompare(b));
}

function buildEvaluationRecord(
  aaRecord: ArtificialAnalysisEvidenceArtifact["records"][number],
  nvidiaRecord: NvidiaModelCardEvidenceArtifact["records"][number],
) {
  const capabilityFeatures = buildCapabilityFeatures(aaRecord);
  if (capabilityFeatures == null) {
    return null;
  }

  return {
    offering_id: aaRecord.offering_id,
    capability_features: capabilityFeatures,
    confidence: deriveConfidence(nvidiaRecord, aaRecord),
    compatibility_prior: deriveCompatibilityPrior(nvidiaRecord, aaRecord),
    provider_throughput_profile: {},
    evidence: {
      source_ids: [
        nvidiaRecord.source_id,
        ...aaRecord.source_ids,
      ].sort((a, b) => a.localeCompare(b)),
      benchmark_families: buildBenchmarkFamilies(aaRecord),
    },
  };
}

export function buildEvaluationInputSourceArtifactFromEvidence(
  params: BuildEvaluationProducerArtifactParams,
): EvaluationProducerResult {
  const offeringIds = new Set(params.registry.offerings.map((offering) => offering.offering_id));
  const nvidiaByOfferingId = new Map(
    params.nvidiaEvidence.records.map((record) => [record.offering_id, record]),
  );

  const records = [];
  const omittedOfferingIds: string[] = [];
  for (const aaRecord of params.aaEvidence.records) {
    if (!offeringIds.has(aaRecord.offering_id)) {
      omittedOfferingIds.push(aaRecord.offering_id);
      continue;
    }
    const nvidiaRecord = nvidiaByOfferingId.get(aaRecord.offering_id);
    if (!nvidiaRecord || !hasExplicitCoverage(aaRecord)) {
      omittedOfferingIds.push(aaRecord.offering_id);
      continue;
    }
    const record = buildEvaluationRecord(aaRecord, nvidiaRecord);
    if (!record) {
      omittedOfferingIds.push(aaRecord.offering_id);
      continue;
    }
    records.push(record);
  }

  const artifact: EvaluationInputSourceArtifact = {
    artifact_type: "fusion.evaluation_input.v1",
    generated_at: params.generatedAt,
    producer: {
      name: "fusion",
      kind: "evaluation_evidence_producer",
      version: EVALUATION_PRODUCER_VERSION,
    },
    registry_generated_at: params.registry.generated_at,
    source_artifacts: [...new Set(params.sourceArtifacts ?? [])].sort((a, b) => a.localeCompare(b)),
    notes: [
      "Rows are emitted only when both NVIDIA model-card evidence and Artificial Analysis evidence are present for the same canonical offering_id.",
      "Artificial Analysis evidence provides explicit benchmark-backed capability signals; the producer derives final confidence and compatibility_prior from explicit evidence coverage and corroboration rules.",
      "Unsupported rows are intentionally omitted instead of backfilling missing semantics.",
    ],
    records: records.sort((a, b) => a.offering_id.localeCompare(b.offering_id)),
  };

  return {
    artifact,
    eligible_record_count: artifact.records.length,
    omitted_offering_ids: [...new Set(omittedOfferingIds)].sort((a, b) => a.localeCompare(b)),
  };
}
