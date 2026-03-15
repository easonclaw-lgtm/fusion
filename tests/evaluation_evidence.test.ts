import { describe, expect, it } from "vitest";
import type { NvidiaDiscoveryMetadata } from "../src/discovery-nvidia/index.js";
import type { RegistryArtifact } from "../src/registry/index.js";
import {
  buildArtificialAnalysisEvidenceArtifact,
  buildEvaluationInputSourceArtifactFromEvidence,
  buildNvidiaModelCardEvidenceArtifact,
  parseNvidiaModelCardPageEvidence,
  buildSemanticAnalysisEvidenceArtifact,
  normalizeSemanticAnalysisEvidenceInput,
} from "../src/evaluation-evidence/index.js";
import type { NvidiaModelCardPageEvidence } from "../src/evaluation-evidence/index.js";

function makeRegistryArtifact(): RegistryArtifact {
  return {
    generated_at: "2026-03-14T11:00:00Z",
    providers: [
      {
        id: "nvidia",
        name: "NVIDIA",
        provider_type: null,
        access_tier: null,
        last_seen_at: "2026-03-14T11:00:00Z",
      },
    ],
    models: [
      {
        id: "nvidia/a",
        family: "a",
        vendor: "nvidia",
        display_name: "Model A",
        source_aliases: [],
        modalities: ["text"],
        metadata_snapshot: {},
      },
      {
        id: "nvidia/b",
        family: "b",
        vendor: "nvidia",
        display_name: "Model B",
        source_aliases: [],
        modalities: ["text"],
        metadata_snapshot: {},
      },
    ],
    offerings: [
      {
        offering_id: "nvidia::nvidia/a",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        provider_specific_name: "nvidia/a",
        source_coverage: ["catalog:nvidia/a"],
        default_enabled: true,
      },
      {
        offering_id: "nvidia::nvidia/b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        provider_specific_name: "nvidia/b",
        source_coverage: ["catalog:nvidia/b"],
        default_enabled: true,
      },
    ],
    source_map: [
      {
        source_id: "catalog:nvidia/a",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        offering_id: "nvidia::nvidia/a",
      },
      {
        source_id: "catalog:nvidia/b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        offering_id: "nvidia::nvidia/b",
      },
    ],
  };
}

function makeMetadata(): NvidiaDiscoveryMetadata[] {
  return [
    {
      name: "Model A",
      nvidia_id: "nvidia/a",
      api_model_id: "nvidia/a",
      family: "family-a",
      context_window: 131072,
      max_output_tokens: 8192,
      input_type: "text",
      availability: true,
      supports_tools: true,
      reasoning: true,
      language_support: {
        language_codes: ["en", "fr"],
        language_count: 2,
        source: "nvidia_card",
      },
      value_sources: {
        context_window: "explicit",
        max_output_tokens: "explicit",
      },
      model_card_url: "https://build.nvidia.com/models/a",
      source: "build.nvidia.com/models",
      card_extracted: true,
    },
    {
      name: "Model B",
      nvidia_id: "nvidia/b",
      api_model_id: "nvidia/b",
      family: "family-b",
      input_type: "text",
      availability: true,
      model_card_url: "https://build.nvidia.com/models/b",
      source: "build.nvidia.com/models",
      card_extracted: true,
    },
  ];
}

function makePageEvidenceMap(): Map<string, NvidiaModelCardPageEvidence> {
  return new Map<string, NvidiaModelCardPageEvidence>([
    ["nvidia/a", {
      fetch_status: "fetched",
      page_url: "https://build.nvidia.com/models/a",
      canonical_url: "https://build.nvidia.com/models/a",
      page_title: "Model A | NVIDIA NIM",
      meta_description: "Coding, reasoning, multilingual and 128K context model. Agent-ready.",
      page_fetch_error: null,
      extracted_phrases: ["agent_ready", "coding", "multilingual", "reasoning"],
      capability_hints: {
        coding: "explicit_signal",
        reasoning: "explicit_signal",
        math: "not_stated",
        multimodal: "not_stated",
        agent_ready: "explicit_signal",
        text_only: "not_stated",
        multilingual: "explicit_signal",
      },
      context_window: 131072,
      context_window_source: "meta_description",
      page_labels: ["reasoning_toggle_on"],
      evidence_snippets: [
        "Coding, reasoning, multilingual and 128K context model. Agent-ready.",
        "Model A | NVIDIA NIM",
      ],
    }],
    ["nvidia/b", {
      fetch_status: "fetched",
      page_url: "https://build.nvidia.com/models/b",
      canonical_url: "https://build.nvidia.com/models/b",
      page_title: "Model B | NVIDIA NIM",
      meta_description: "Text-only general chat model.",
      page_fetch_error: null,
      extracted_phrases: ["text_only"],
      capability_hints: {
        coding: "not_stated",
        reasoning: "not_stated",
        math: "not_stated",
        multimodal: "not_stated",
        agent_ready: "not_stated",
        text_only: "explicit_signal",
        multilingual: "not_stated",
      },
      context_window: null,
      context_window_source: "none",
      page_labels: [],
      evidence_snippets: [
        "Model B | NVIDIA NIM",
        "Text-only general chat model.",
      ],
    }],
  ]);
}

function makeSemanticInput() {
  return {
    artifact_type: "fusion.evaluation_semantic_analysis_evidence.v1",
    generated_at: "2026-03-14T11:10:00Z",
    producer: {
      name: "fusion",
      kind: "manual_semantic_review",
      version: "v1",
    },
    source_artifacts: ["artifact://semantic-source-a"],
    notes: ["test semantic evidence"],
    records: [
      {
        offering_id: "nvidia::nvidia/a",
        capability_features: {
          general: 84,
          coding: 79,
          agentic_tools: 82,
          math_reasoning: 77,
          multilingual: 63,
          long_context: 91,
        },
        confidence: 88,
        compatibility_prior: 86,
        provider_throughput_profile: {
          rpm_ceiling: 600,
          tpm_ceiling: 600_000,
          concurrency_ceiling: 40,
          burst_score: 80,
        },
        analysis: {
          analysis_kind: "manual",
          summary: "Manually reviewed against model-card evidence.",
          source_ids: ["semantic-review:a"],
          benchmark_families: ["general"],
          uncertainty_flags: ["limited_external_validation"],
          advisory_artifact_ids: ["artifact://advisory/a"],
        },
      },
      {
        offering_id: "nvidia::nvidia/b",
        capability_features: {
          general: 70,
          coding: 61,
          agentic_tools: 55,
          math_reasoning: 58,
          multilingual: 44,
          long_context: 50,
        },
        confidence: 73,
        compatibility_prior: 69,
        analysis: {
          analysis_kind: "rule_based",
          summary: "Explicit low-confidence rule-based analysis row.",
          source_ids: ["semantic-review:b"],
        },
      },
    ],
  };
}

function makeArtificialAnalysisEvidenceArtifact() {
  return buildArtificialAnalysisEvidenceArtifact({
    generatedAt: "2026-03-14T11:27:00Z",
    registry: makeRegistryArtifact(),
    apiRecords: [
      {
        id: "aa-a",
        slug: "a",
        model_name: "Model A",
        creator_name: "NVIDIA",
        creator_slug: "nvidia",
        intelligence_index: 84,
        coding_index: 79,
        math_index: 77,
        agentic_index: 82,
        long_context_index: 91,
        multilingual_index: 0.63,
        multilingual_scores_present: true,
        median_output_speed: 250,
        price_1m_input_tokens: 0.1,
        price_1m_output_tokens: 0.3,
        host_api_ids: ["nvidia/a"],
        benchmark_fields_present: [
          "agentic_index",
          "coding_index",
          "intelligence_index",
          "long_context_index",
          "math_index",
          "multilingual_index",
        ],
      },
      {
        id: "aa-b",
        slug: "b",
        model_name: "Model B",
        creator_name: "NVIDIA",
        creator_slug: "nvidia",
        intelligence_index: 70,
        coding_index: 61,
        math_index: 58,
        agentic_index: 55,
        long_context_index: 50,
        multilingual_index: null,
        multilingual_scores_present: false,
        median_output_speed: 200,
        price_1m_input_tokens: 0.2,
        price_1m_output_tokens: 0.4,
        host_api_ids: ["nvidia/b"],
        benchmark_fields_present: [
          "agentic_index",
          "coding_index",
          "intelligence_index",
          "long_context_index",
          "math_index",
        ],
      },
    ],
    pageEvidenceBySlug: new Map([
      ["a", {
        fetch_status: "fetched",
        page_url: "https://artificialanalysis.ai/models/a",
        canonical_url: "https://artificialanalysis.ai/models/a",
        page_title: "Model A",
        meta_description: "Model A supports text input and text output.",
        page_fetch_error: null,
        context_window: 131072,
        input_modalities: ["text"],
        output_modalities: ["text"],
        is_multimodal: false,
        provider_count: 8,
        evidence_snippets: ["Model A supports text input and text output."],
      }],
      ["b", {
        fetch_status: "fetched",
        page_url: "https://artificialanalysis.ai/models/b",
        canonical_url: "https://artificialanalysis.ai/models/b",
        page_title: "Model B",
        meta_description: "Model B supports text input and text output.",
        page_fetch_error: null,
        context_window: 65536,
        input_modalities: ["text"],
        output_modalities: ["text"],
        is_multimodal: false,
        provider_count: 3,
        evidence_snippets: ["Model B supports text input and text output."],
      }],
    ]),
  });
}

describe("evaluation evidence builders", () => {
  it("parses per-model page evidence into snippets, phrases, and provenance", () => {
    const pageEvidence = parseNvidiaModelCardPageEvidence(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>qwen3.5-122b-a10b Model by Qwen | NVIDIA NIM</title>
          <meta name="description" content="122B MoE LLM (10B active) for coding, reasoning, multimodal chat. Agent-ready." />
          <link rel="canonical" href="https://build.nvidia.com/qwen/qwen3.5-122b-a10b" />
        </head>
        <body>
          <button aria-pressed="true">ON</button>
          <span>Reasoning</span>
        </body>
      </html>
    `, "https://build.nvidia.com/qwen/qwen3.5-122b-a10b");

    expect(pageEvidence.fetch_status).toBe("fetched");
    expect(pageEvidence.page_title).toContain("qwen3.5-122b-a10b");
    expect(pageEvidence.meta_description).toContain("coding");
    expect(pageEvidence.extracted_phrases).toEqual(["agent_ready", "coding", "multimodal", "reasoning"]);
    expect(pageEvidence.capability_hints.coding).toBe("explicit_signal");
    expect(pageEvidence.capability_hints.agent_ready).toBe("explicit_signal");
    expect(pageEvidence.page_labels).toEqual(["reasoning_toggle_on"]);
    expect(pageEvidence.evidence_snippets).toContain("ui_label:Reasoning=ON");
  });

  it("builds NVIDIA model-card evidence aligned to Registry offerings", () => {
    const artifact = buildNvidiaModelCardEvidenceArtifact({
      generatedAt: "2026-03-14T11:20:00Z",
      registry: makeRegistryArtifact(),
      metadata: makeMetadata(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-snapshot.json",
      pageEvidenceByModelId: makePageEvidenceMap(),
    });

    expect(artifact.artifact_type).toBe("fusion.evaluation_nvidia_model_card_evidence.v1");
    expect(artifact.record_count).toBe(2);
    expect(artifact.records[0]?.offering_id).toBe("nvidia::nvidia/a");
    expect(artifact.records[0]?.page_evidence.meta_description).toContain("Coding");
    expect(artifact.records[0]?.facts.context_window_source).toBe("explicit");
    expect(artifact.records[0]?.support.capability_dimensions.agentic_tools).toBe("explicit_signal");
    expect(artifact.records[0]?.support.capability_dimensions.coding).toBe("explicit_signal");
    expect(artifact.records[0]?.support.confidence).toBe("unsupported");
    expect(artifact.records[1]?.support.capability_dimensions.coding).toBe("unsupported");
  });

  it("normalizes semantic analysis input and builds semantic evidence", () => {
    const input = normalizeSemanticAnalysisEvidenceInput(makeSemanticInput());
    const artifact = buildSemanticAnalysisEvidenceArtifact({
      generatedAt: "2026-03-14T11:25:00Z",
      registry: makeRegistryArtifact(),
      input,
    });

    expect(artifact.artifact_type).toBe("fusion.evaluation_semantic_analysis_evidence.v1");
    expect(artifact.record_count).toBe(2);
    expect(artifact.records[0]?.analysis.analysis_kind).toBe("manual");
    expect(artifact.records[0]?.analysis.source_ids).toEqual(["semantic-review:a"]);
    expect(artifact.records[1]?.provider_throughput_profile.burst_score).toBeNull();
  });

  it("rejects malformed semantic input rows", () => {
    expect(() =>
      normalizeSemanticAnalysisEvidenceInput({
        records: [
          {
            offering_id: "nvidia::nvidia/a",
            capability_features: {
              general: 84,
              coding: 79,
              agentic_tools: 82,
              math_reasoning: 77,
              multilingual: 63,
              long_context: 91,
            },
            confidence: 88,
            compatibility_prior: 86,
            analysis: {
              analysis_kind: "manual",
            },
          },
        ],
      }))
      .toThrow(/analysis.summary/);
  });

  it("emits evaluation input rows when NVIDIA and AA evidence are both present with at least one explicit numeric dimension", () => {
    const registry = makeRegistryArtifact();
    const nvidiaEvidence = buildNvidiaModelCardEvidenceArtifact({
      generatedAt: "2026-03-14T11:20:00Z",
      registry,
      metadata: [makeMetadata()[0]!],
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-snapshot.json",
      pageEvidenceByModelId: makePageEvidenceMap(),
    });
    const aaEvidence = makeArtificialAnalysisEvidenceArtifact();

    const result = buildEvaluationInputSourceArtifactFromEvidence({
      generatedAt: "2026-03-14T11:30:00Z",
      registry,
      nvidiaEvidence,
      aaEvidence,
      sourceArtifacts: ["/tmp/nvidia.json", "/tmp/aa.json"],
    });

    expect(result.eligible_record_count).toBe(1);
    expect(result.omitted_offering_ids).toEqual(["nvidia::nvidia/b"]);
    expect(result.artifact.artifact_type).toBe("fusion.evaluation_input.v1");
    expect(result.artifact.records[0]?.capability_features.multilingual).toBe(63);
    expect(result.artifact.records[0]?.confidence).toBe(91);
    expect(result.artifact.records[0]?.compatibility_prior).toBe(100);
    expect(result.artifact.records[0]?.evidence?.source_ids).toEqual([
      "aa-host-api:nvidia/a",
      "aa-model-page:https://artificialanalysis.ai/models/a",
      "aa-model:aa-a",
      "aa-slug:a",
      "nvidia-card:nvidia/a",
    ]);
    expect(result.artifact.records[0]?.evidence?.benchmark_families).toEqual([
      "agentic_tools",
      "coding",
      "general",
      "long_context",
      "math_reasoning",
      "multilingual",
    ]);
  });

  it("keeps unsupported capability dimensions absent instead of fabricating them", () => {
    const registry = makeRegistryArtifact();
    const nvidiaEvidence = buildNvidiaModelCardEvidenceArtifact({
      generatedAt: "2026-03-14T11:20:00Z",
      registry,
      metadata: makeMetadata(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-snapshot.json",
      pageEvidenceByModelId: makePageEvidenceMap(),
    });
    const aaEvidence = makeArtificialAnalysisEvidenceArtifact();

    const result = buildEvaluationInputSourceArtifactFromEvidence({
      generatedAt: "2026-03-14T11:30:00Z",
      registry,
      nvidiaEvidence,
      aaEvidence,
    });

    const modelB = result.artifact.records.find((record) => record.offering_id === "nvidia::nvidia/b");
    expect(modelB).toBeDefined();
    expect(modelB?.capability_features.general).toBe(70);
    expect(modelB?.capability_features.coding).toBe(61);
    expect(modelB?.capability_features.long_context).toBe(50);
    expect(modelB?.capability_features.multilingual).toBeUndefined();
  });
});
