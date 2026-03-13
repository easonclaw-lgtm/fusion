import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildAiDiscoveryAdvisoryArtifact,
  createFakeAiDiscoveryAdvisoryBackend,
  selectFlaggedNvidiaDiscoveryRows,
  writeAiDiscoveryAdvisoryArtifact,
} from "../src/ai-discovery-advisory/index.js";
import type { NvidiaDiscoveryMetadata } from "../src/discovery-nvidia/index.js";

function makeMetadataSnapshot(): NvidiaDiscoveryMetadata[] {
  return [
    {
      name: "Normal Text Model",
      nvidia_id: "nvidia/normal-text",
      api_model_id: "nvidia/normal-text",
      family: "nvidia",
      input_type: "text",
      availability: true,
      supports_tools: true,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
      context_window: 131072,
      max_output_tokens: 8192,
      card_extracted: true,
    },
    {
      name: "Generic Instruct Model",
      nvidia_id: "generic/generic-instruct",
      api_model_id: "generic/generic-instruct",
      family: "generic",
      input_type: "text",
      availability: true,
      supports_tools: false,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
      context_window: 131072,
      max_output_tokens: 8192,
      card_extracted: false,
    },
    {
      name: "OpenAI Whisper Large V3",
      nvidia_id: "openai/whisper-large-v3",
      api_model_id: "openai/whisper-large-v3",
      family: "openai",
      input_type: "text",
      availability: true,
      supports_tools: false,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
      context_window: 131072,
      max_output_tokens: 8192,
      card_extracted: false,
    },
    {
      name: "Black Forest Labs Flux 1 Dev",
      nvidia_id: "black-forest-labs/flux_1-dev",
      api_model_id: "black-forest-labs/flux_1-dev",
      family: "black-forest-labs",
      input_type: "text",
      availability: true,
      supports_tools: false,
      reasoning: false,
      parser_quirks: ["weak_card_semantics"],
      latency_ms: 0,
      context_window: 131072,
      max_output_tokens: 8192,
      card_extracted: true,
    },
    {
      name: "PaddleOCR VL 0.9B",
      nvidia_id: "baidu/paddleocr-vl",
      api_model_id: "baidu/paddleocr-vl",
      family: "baidu",
      input_type: "text",
      availability: true,
      supports_tools: false,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
      context_window: 131072,
      max_output_tokens: 8192,
      card_extracted: false,
    },
  ];
}

function withProjectRoot<T>(projectRoot: string, run: () => Promise<T>): Promise<T> {
  const previousRoot = process.env.NVMOD_PROJECT_ROOT;
  process.env.NVMOD_PROJECT_ROOT = projectRoot;
  return run().finally(() => {
    if (previousRoot === undefined) {
      delete process.env.NVMOD_PROJECT_ROOT;
    } else {
      process.env.NVMOD_PROJECT_ROOT = previousRoot;
    }
  });
}

describe("ai-discovery-advisory", () => {
  it("selects flagged NVIDIA rows deterministically and excludes normal text rows", () => {
    const selected = selectFlaggedNvidiaDiscoveryRows(makeMetadataSnapshot());

    expect(selected.map((row) => row.model_id)).toEqual([
      "baidu/paddleocr-vl",
      "openai/whisper-large-v3",
      "black-forest-labs/flux_1-dev",
      "generic/generic-instruct",
    ]);
    expect(selected[0]?.current_state.selection_reasons).toEqual([
      "conflicting_name_metadata_hints",
      "keyword_parser_suspicion",
      "likely_non_text_classified_as_text",
      "weak_or_missing_metadata",
    ]);
    expect(selected[1]?.current_state.source_hints).toContain("name_contains_whisper");
    expect(selected[3]?.current_state.selection_reasons).toEqual([
      "weak_or_missing_metadata",
    ]);
  });

  it("prioritizes semantic ambiguity ahead of generic weak-metadata rows", () => {
    const selected = selectFlaggedNvidiaDiscoveryRows(makeMetadataSnapshot(), 2);
    expect(selected.map((row) => row.model_id)).toEqual([
      "baidu/paddleocr-vl",
      "openai/whisper-large-v3",
    ]);
  });

  it("keeps flagged-row ordering deterministic across input order changes", () => {
    const forward = selectFlaggedNvidiaDiscoveryRows(makeMetadataSnapshot()).map((row) => row.model_id);
    const reversed = selectFlaggedNvidiaDiscoveryRows([...makeMetadataSnapshot()].reverse()).map((row) => row.model_id);
    expect(reversed).toEqual(forward);
  });

  it("builds a deterministic advisory artifact with the fake backend and normalizes modalities", async () => {
    const artifact = await buildAiDiscoveryAdvisoryArtifact({
      generatedAt: "2026-03-13T00:15:00Z",
      metadata: [...makeMetadataSnapshot()].reverse(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-ai.json",
      backend: createFakeAiDiscoveryAdvisoryBackend({
        overrides: {
          "baidu/paddleocr-vl": {
            type: "result",
            result: {
              recommended_modalities: ["text", "image", "image"],
            },
          },
        },
      }),
    });

    expect(artifact.run_status).toBe("completed");
    expect(artifact.rows.map((row) => row.model_id)).toEqual([
      "baidu/paddleocr-vl",
      "black-forest-labs/flux_1-dev",
      "generic/generic-instruct",
      "openai/whisper-large-v3",
    ]);
    expect(artifact.rows[0]?.ai_assessment.recommended_modalities).toEqual(["image", "text"]);
    expect(artifact.rows[0]?.recommended_action).toBe("human_review");
    expect(artifact.rows[1]?.ai_assessment.task_family_hint).toBe("image_generation");
    expect(artifact.summary).toEqual({
      row_count: 4,
      advised_count: 4,
      skipped_count: 0,
      failed_count: 0,
      disagreement_count: 2,
      high_confidence_disagreement_count: 2,
    });
  });

  it("marks partial runs when selected rows hit mixed backend outcomes", async () => {
    const artifact = await buildAiDiscoveryAdvisoryArtifact({
      generatedAt: "2026-03-13T00:20:00Z",
      metadata: makeMetadataSnapshot(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-ai.json",
      backend: createFakeAiDiscoveryAdvisoryBackend({
        overrides: {
          "black-forest-labs/flux_1-dev": { type: "rate_limit", message: "Rate limit." },
          "baidu/paddleocr-vl": { type: "backend_error", message: "Backend error." },
        },
      }),
    });

    expect(artifact.run_status).toBe("partial");
    expect(artifact.rows.map((row) => [row.model_id, row.row_status])).toEqual([
      ["baidu/paddleocr-vl", "failed_backend_error"],
      ["black-forest-labs/flux_1-dev", "skipped_rate_limited"],
      ["generic/generic-instruct", "advised"],
      ["openai/whisper-large-v3", "advised"],
    ]);
    expect(artifact.summary).toEqual({
      row_count: 4,
      advised_count: 2,
      skipped_count: 1,
      failed_count: 1,
      disagreement_count: 1,
      high_confidence_disagreement_count: 1,
    });
  });

  it("marks runs as failed when no selected row produces useful advisory output", async () => {
    const artifact = await buildAiDiscoveryAdvisoryArtifact({
      generatedAt: "2026-03-13T00:25:00Z",
      metadata: makeMetadataSnapshot(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-ai.json",
      backend: createFakeAiDiscoveryAdvisoryBackend({
        overrides: {
          "openai/whisper-large-v3": { type: "rate_limit" },
          "black-forest-labs/flux_1-dev": { type: "backend_error" },
          "baidu/paddleocr-vl": { type: "invalid_input" },
          "generic/generic-instruct": { type: "invalid_input" },
        },
      }),
    });

    expect(artifact.run_status).toBe("failed");
    expect(artifact.summary).toEqual({
      row_count: 4,
      advised_count: 0,
      skipped_count: 3,
      failed_count: 1,
      disagreement_count: 0,
      high_confidence_disagreement_count: 0,
    });
  });

  it("marks runs as skipped when no rows are selected for advisory review", async () => {
    const artifact = await buildAiDiscoveryAdvisoryArtifact({
      generatedAt: "2026-03-13T00:30:00Z",
      metadata: [
        {
          name: "Text Only",
          nvidia_id: "nvidia/text-only",
          api_model_id: "nvidia/text-only",
          family: "nvidia",
          input_type: "text",
          availability: true,
          supports_tools: true,
          reasoning: false,
          parser_quirks: [],
          latency_ms: 0,
          context_window: 131072,
          max_output_tokens: 8192,
          card_extracted: true,
        },
      ],
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-ai.json",
      backend: createFakeAiDiscoveryAdvisoryBackend(),
    });

    expect(artifact.run_status).toBe("skipped");
    expect(artifact.rows).toEqual([]);
    expect(artifact.summary.row_count).toBe(0);
  });

  it("persists the advisory artifact to the canonical output path", async () => {
    const artifact = await buildAiDiscoveryAdvisoryArtifact({
      generatedAt: "2026-03-13T00:35:00Z",
      metadata: makeMetadataSnapshot(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-ai.json",
      backend: createFakeAiDiscoveryAdvisoryBackend(),
    });
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-ai-advisory-"));

    const path = await withProjectRoot(projectRoot, () => writeAiDiscoveryAdvisoryArtifact(artifact));
    const loaded = JSON.parse(await readFile(path, "utf8")) as typeof artifact;

    expect(path).toBe(join(projectRoot, "outputs", "ai.discovery_advisories.latest.json"));
    expect(loaded.summary.row_count).toBe(4);
    expect(loaded.rows[0]?.advisory_id).toBe("ai-discovery:2026-03-13T00:35:00Z:catalog:baidu/paddleocr-vl");
  });
});
