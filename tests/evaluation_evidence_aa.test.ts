import { describe, expect, it } from "vitest";
import type { RegistryArtifact } from "../src/registry/index.js";
import {
  buildArtificialAnalysisEvidenceArtifact,
  fetchArtificialAnalysisApiModels,
  parseArtificialAnalysisModelPageEvidence,
  type ArtificialAnalysisApiRecord,
  type ArtificialAnalysisPageEvidence,
} from "../src/evaluation-evidence/index.js";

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
        id: "openai/gpt-oss-20b",
        family: "openai",
        vendor: "openai",
        display_name: "gpt-oss-20b",
        source_aliases: ["gpt-oss-20b", "openai/gpt-oss-20b"],
        modalities: ["text"],
        metadata_snapshot: {},
      },
      {
        id: "qwen/qwen3.5-122b-a10b",
        family: "qwen3",
        vendor: "qwen",
        display_name: "qwen3.5-122b-a10b",
        source_aliases: ["qwen/qwen3.5-122b-a10b", "qwen3.5-122b-a10b"],
        modalities: ["text"],
        metadata_snapshot: {},
      },
    ],
    offerings: [
      {
        offering_id: "nvidia::openai/gpt-oss-20b",
        provider_id: "nvidia",
        model_id: "openai/gpt-oss-20b",
        provider_specific_name: "openai/gpt-oss-20b",
        source_coverage: ["catalog:openai/gpt-oss-20b"],
        default_enabled: true,
      },
      {
        offering_id: "nvidia::qwen/qwen3.5-122b-a10b",
        provider_id: "nvidia",
        model_id: "qwen/qwen3.5-122b-a10b",
        provider_specific_name: "qwen/qwen3.5-122b-a10b",
        source_coverage: ["catalog:qwen/qwen3.5-122b-a10b"],
        default_enabled: true,
      },
    ],
    source_map: [
      {
        source_id: "catalog:openai/gpt-oss-20b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "openai/gpt-oss-20b",
        offering_id: "nvidia::openai/gpt-oss-20b",
      },
      {
        source_id: "catalog:qwen/qwen3.5-122b-a10b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "qwen/qwen3.5-122b-a10b",
        offering_id: "nvidia::qwen/qwen3.5-122b-a10b",
      },
    ],
  };
}

function makeApiRecord(overrides: Partial<ArtificialAnalysisApiRecord> = {}): ArtificialAnalysisApiRecord {
  return {
    id: "aa-model-1",
    slug: "gpt-oss-20b",
    model_name: "gpt-oss-20B (high)",
    creator_name: "OpenAI",
    creator_slug: "openai",
    intelligence_index: 24.47,
    coding_index: 18.53,
    math_index: 21.5,
    agentic_index: 27.6,
    long_context_index: 16.2,
    multilingual_index: 0.75,
    multilingual_scores_present: true,
    median_output_speed: 296.42,
    price_1m_input_tokens: 0.04,
    price_1m_output_tokens: 0.15,
    host_api_ids: ["openai/gpt-oss-20b"],
    benchmark_fields_present: [
      "agentic_index",
      "coding_index",
      "intelligence_index",
      "long_context_index",
      "math_index",
      "multilingual_index",
    ],
    ...overrides,
  };
}

function makePageEvidence(): ArtificialAnalysisPageEvidence {
  return {
    fetch_status: "fetched",
    page_url: "https://artificialanalysis.ai/models/gpt-oss-20b",
    canonical_url: "https://artificialanalysis.ai/models/gpt-oss-20b",
    page_title: "gpt-oss-20B (high) - Intelligence, Performance & Price Analysis",
    meta_description: "Analysis of OpenAI's gpt-oss-20B (high) across intelligence, speed, context window & more.",
    page_fetch_error: null,
    context_window: 133120,
    input_modalities: ["text"],
    output_modalities: ["text"],
    is_multimodal: false,
    provider_count: 12,
    evidence_snippets: [
      "gpt-oss-20B (high) supports text input.",
      "gpt-oss-20B (high) has a context window of 130k tokens.",
    ],
  };
}

describe("Artificial Analysis evaluation evidence", () => {
  it("parses model-page factual evidence", () => {
    const pageEvidence = parseArtificialAnalysisModelPageEvidence(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>gpt-oss-20B (high) - Intelligence, Performance &amp; Price Analysis</title>
          <meta name="description" content="Analysis of OpenAI's gpt-oss-20B (high) and comparison across intelligence, context window &amp; more." />
          <link rel="canonical" href="https://artificialanalysis.ai/models/gpt-oss-20b" />
        </head>
        <body>
          <p class="text-gray-700">gpt-oss-20B (high) supports text input.</p>
          <p class="text-gray-700">gpt-oss-20B (high) supports text output.</p>
          <p class="text-gray-700">No, gpt-oss-20B (high) does not support image input. It can only process text.</p>
          <p class="text-gray-700">No, gpt-oss-20B (high) is not multimodal. It only supports text input.</p>
          <p class="text-gray-700">gpt-oss-20B (high) has a context window of 130k tokens. This determines how much text it can process.</p>
          <p class="text-gray-700">Yes, gpt-oss-20B (high) is available via API through 12 providers.</p>
        </body>
      </html>
    `, "https://artificialanalysis.ai/models/gpt-oss-20b");

    expect(pageEvidence.fetch_status).toBe("fetched");
    expect(pageEvidence.page_title).toContain("gpt-oss-20B");
    expect(pageEvidence.context_window).toBe(133120);
    expect(pageEvidence.input_modalities).toEqual(["text"]);
    expect(pageEvidence.output_modalities).toEqual(["text"]);
    expect(pageEvidence.is_multimodal).toBe(false);
    expect(pageEvidence.provider_count).toBe(12);
  });

  it("normalizes API records from the live-style response shape", async () => {
    const fetchImpl: typeof fetch = async () => new Response(JSON.stringify({
      data: [
        {
          id: "aa-model-1",
          slug: "gpt-oss-20b",
          model_name: "gpt-oss-20B (high)",
          model_creator: {
            id: "creator-1",
            name: "OpenAI",
            slug: "openai",
          },
          host_api_id: "openai/gpt-oss-20b",
          evaluations: {
            artificial_analysis_intelligence_index: 24.47,
            artificial_analysis_coding_index: 18.53,
            artificial_analysis_math_index: 21.5,
            aa_lcr: 16.2,
            multilingual_aa: {
              en: {
                score: 0.8,
              },
            },
            ifbench: 0.65,
            terminalbench_hard: 0.11,
          },
          median_output_tokens_per_second: 296.42,
          pricing: {
            price_1m_input_tokens: 0.04,
            price_1m_output_tokens: 0.15,
          },
        },
      ],
    }), { status: 200 });

    const records = await fetchArtificialAnalysisApiModels({
      apiKey: "test-key",
      fetchImpl,
    });

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      slug: "gpt-oss-20b",
      creator_slug: "openai",
      intelligence_index: 24.47,
      coding_index: 18.53,
      math_index: 21.5,
      long_context_index: 16.2,
      multilingual_index: 0.8,
      multilingual_scores_present: true,
      median_output_speed: 296.42,
      price_1m_input_tokens: 0.04,
      price_1m_output_tokens: 0.15,
    });
    expect(records[0].host_api_ids).toEqual(["openai/gpt-oss-20b"]);
    expect(records[0].benchmark_fields_present).toContain("aa_lcr");
    expect(records[0].benchmark_fields_present).toContain("ifbench");
  });

  it("maps explicit host ids and normalized registry aliases into registry offerings and omits unmapped rows", () => {
    const artifact = buildArtificialAnalysisEvidenceArtifact({
      generatedAt: "2026-03-14T11:20:00Z",
      registry: makeRegistryArtifact(),
      apiRecords: [
        makeApiRecord(),
        makeApiRecord({
          id: "aa-model-qwen",
          slug: "qwen3-5-122b-a10b",
          model_name: "Qwen3.5 122B A10B (Reasoning)",
          creator_name: "Alibaba",
          creator_slug: "alibaba",
          intelligence_index: 41.6,
          coding_index: 34.7,
          math_index: null,
          agentic_index: null,
          long_context_index: 0.667,
          multilingual_index: null,
          multilingual_scores_present: false,
          host_api_ids: [],
          benchmark_fields_present: [
            "coding_index",
            "gpqa",
            "ifbench",
            "intelligence_index",
            "long_context_index",
            "scicode",
            "terminalbench_hard",
          ],
        }),
        makeApiRecord({
          id: "aa-model-2",
          slug: "unmapped-model",
          host_api_ids: [],
          creator_slug: "unknown",
          benchmark_fields_present: ["intelligence_index"],
        }),
      ],
      pageEvidenceBySlug: new Map<string, ArtificialAnalysisPageEvidence>([
        ["gpt-oss-20b", makePageEvidence()],
        ["qwen3-5-122b-a10b", {
          fetch_status: "fetched",
          page_url: "https://artificialanalysis.ai/models/qwen3-5-122b-a10b",
          canonical_url: "https://artificialanalysis.ai/models/qwen3-5-122b-a10b",
          page_title: "Qwen3.5 122B A10B",
          meta_description: "Reasoning model with strong coding and long-context performance.",
          page_fetch_error: null,
          context_window: 133120,
          input_modalities: ["text"],
          output_modalities: ["text"],
          is_multimodal: false,
          provider_count: 9,
          evidence_snippets: ["Qwen3.5 122B A10B supports text input."],
        }],
      ]),
    });

    expect(artifact.record_count).toBe(2);
    expect(artifact.unmapped_record_count).toBe(1);
    expect(artifact.records[0]).toMatchObject({
      offering_id: "nvidia::openai/gpt-oss-20b",
      model_id: "openai/gpt-oss-20b",
      api_evidence: {
        aa_model_slug: "gpt-oss-20b",
        intelligence_index: 24.47,
        coding_index: 18.53,
      },
      support: {
        capability_dimensions: {
          general: "explicit_signal",
          coding: "explicit_signal",
          agentic_tools: "explicit_signal",
          math_reasoning: "explicit_signal",
          multilingual: "explicit_signal",
          long_context: "explicit_signal",
        },
      },
    });
    expect(artifact.records[0].source_ids).toContain("aa-host-api:openai/gpt-oss-20b");
    expect(artifact.records[0].source_ids).toContain("aa-model-page:https://artificialanalysis.ai/models/gpt-oss-20b");
    expect(artifact.records[1]).toMatchObject({
      offering_id: "nvidia::qwen/qwen3.5-122b-a10b",
      model_id: "qwen/qwen3.5-122b-a10b",
      api_evidence: {
        aa_model_slug: "qwen3-5-122b-a10b",
        intelligence_index: 41.6,
        coding_index: 34.7,
        long_context_index: 0.667,
      },
    });
  });
});
