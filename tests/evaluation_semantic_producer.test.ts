import { describe, expect, it } from "vitest";
import type { RegistryArtifact } from "../src/registry/index.js";
import type { NvidiaModelCardEvidenceRecord } from "../src/evaluation-evidence/index.js";
import {
  buildSemanticAnalysisEvidenceInputFromNvidiaEvidence,
  createFakeSemanticAnalysisBackend,
  parseGeminiSemanticAnalysisResponseText,
} from "../src/evaluation-semantic-producer/index.js";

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
        offering_id: "off-a",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        provider_specific_name: "nvidia/a",
        source_coverage: ["catalog:a"],
        default_enabled: true,
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        provider_specific_name: "nvidia/b",
        source_coverage: ["catalog:b"],
        default_enabled: true,
      },
    ],
    source_map: [
      {
        source_id: "catalog:a",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        offering_id: "off-a",
      },
      {
        source_id: "catalog:b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        offering_id: "off-b",
      },
    ],
  };
}

function makeNvidiaEvidenceRecords(): NvidiaModelCardEvidenceRecord[] {
  return [
    {
      offering_id: "off-a",
      provider_id: "nvidia",
      model_id: "nvidia/a",
      source_id: "nvidia-card:nvidia/a",
      model_card_url: "https://build.nvidia.com/nvidia/a",
      card_extracted: true,
      facts: {
        family: "a",
        input_type: "text",
        availability: true,
        context_window: 131072,
        context_window_source: "explicit",
        max_output_tokens: 8192,
        max_output_tokens_source: "explicit",
        supports_tools: true,
        reasoning: true,
        language_support: {
          language_codes: ["en", "fr", "de"],
          language_count: 3,
          source: "nvidia_card",
        },
        parser_quirks: [],
      },
      support: {
        capability_dimensions: {
          general: "unsupported",
          coding: "unsupported",
          agentic_tools: "not_stated",
          math_reasoning: "not_stated",
          multilingual: "not_stated",
          long_context: "explicit_signal",
        },
        confidence: "unsupported",
        compatibility_prior: "unsupported",
      },
      page_evidence: {
        fetch_status: "fetched",
        page_url: "https://build.nvidia.com/nvidia/a",
        canonical_url: "https://build.nvidia.com/nvidia/a",
        page_title: "Model A | NVIDIA NIM",
        meta_description: "Coding and reasoning model with 128K context. Agent-ready.",
        page_fetch_error: null,
        extracted_phrases: ["agent_ready", "coding", "reasoning"],
        capability_hints: {
          coding: "explicit_signal",
          reasoning: "explicit_signal",
          math: "not_stated",
          multimodal: "not_stated",
          agent_ready: "explicit_signal",
          text_only: "not_stated",
          multilingual: "not_stated",
        },
        context_window: 131072,
        context_window_source: "meta_description",
        page_labels: ["reasoning_toggle_on"],
        evidence_snippets: [
          "Coding and reasoning model with 128K context. Agent-ready.",
          "Model A | NVIDIA NIM",
        ],
      },
    },
    {
      offering_id: "off-b",
      provider_id: "nvidia",
      model_id: "nvidia/b",
      source_id: "nvidia-card:nvidia/b",
      model_card_url: null,
      card_extracted: false,
      facts: {
        family: "b",
        input_type: "text",
        availability: true,
        context_window: null,
        context_window_source: "none",
        max_output_tokens: null,
        max_output_tokens_source: "none",
        supports_tools: null,
        reasoning: null,
        language_support: null,
        parser_quirks: [],
      },
      support: {
        capability_dimensions: {
          general: "unsupported",
          coding: "unsupported",
          agentic_tools: "unsupported",
          math_reasoning: "unsupported",
          multilingual: "unsupported",
          long_context: "unsupported",
        },
        confidence: "unsupported",
        compatibility_prior: "unsupported",
      },
      page_evidence: {
        fetch_status: "fetch_failed",
        page_url: "https://build.nvidia.com/nvidia/b",
        canonical_url: null,
        page_title: null,
        meta_description: null,
        page_fetch_error: "HTTP 500",
        extracted_phrases: [],
        capability_hints: {
          coding: "not_stated",
          reasoning: "not_stated",
          math: "not_stated",
          multimodal: "not_stated",
          agent_ready: "not_stated",
          text_only: "not_stated",
          multilingual: "not_stated",
        },
        context_window: null,
        context_window_source: "none",
        page_labels: [],
        evidence_snippets: [],
      },
    },
  ];
}

describe("evaluation semantic producer", () => {
  it("emits explicit semantic rows and omits unsupported evidence rows", async () => {
    const result = await buildSemanticAnalysisEvidenceInputFromNvidiaEvidence({
      generatedAt: "2026-03-14T12:00:00Z",
      registry: makeRegistryArtifact(),
      nvidiaEvidencePath: "/tmp/evaluation.nvidia_model_card_evidence.latest.json",
      nvidiaEvidenceRecords: makeNvidiaEvidenceRecords(),
      offeringIds: ["off-a", "off-b"],
      backend: createFakeSemanticAnalysisBackend(),
    });

    expect(result.selected_offering_count).toBe(2);
    expect(result.emitted_record_count).toBe(1);
    expect(result.omitted_offering_ids).toEqual(["off-b"]);
    expect(result.omission_reasons["off-b"]).toBe("missing_model_card_evidence");
    expect(result.semanticInput.records[0]?.offering_id).toBe("off-a");
    expect(result.semanticInput.records[0]?.analysis.analysis_kind).toBe("rule_based");
    expect(result.semanticInput.records[0]?.analysis.source_ids).toContain("model-card-url:https://build.nvidia.com/nvidia/a");
    expect(result.semanticInput.source_artifacts).toEqual(["/tmp/evaluation.nvidia_model_card_evidence.latest.json"]);
  });

  it("fails when no selected offering can be supported honestly", async () => {
    await expect(buildSemanticAnalysisEvidenceInputFromNvidiaEvidence({
      generatedAt: "2026-03-14T12:00:00Z",
      registry: makeRegistryArtifact(),
      nvidiaEvidencePath: "/tmp/evaluation.nvidia_model_card_evidence.latest.json",
      nvidiaEvidenceRecords: makeNvidiaEvidenceRecords(),
      offeringIds: ["off-b"],
      backend: createFakeSemanticAnalysisBackend(),
    })).rejects.toThrow(/emitted no supported rows/);
  });

  it("rejects malformed gemini semantic-analysis output", () => {
    expect(() =>
      parseGeminiSemanticAnalysisResponseText(JSON.stringify({
        action: "emit",
        capability_features: {
          general: 80,
          coding: 70,
        },
        confidence: 75,
        compatibility_prior: 80,
        summary: "Malformed output.",
      })))
      .toThrow(/finite numbers/);
  });
});
