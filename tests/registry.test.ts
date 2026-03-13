import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRegistryArtifact,
  canonicalModelId,
  canonicalOfferingId,
  normalizeModelId,
  normalizeProviderId,
  writeRegistryArtifact,
  type RegistrySourceRecord,
} from "../src/registry/index.js";

describe("registry", () => {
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

  it("normalizes provider, model, and offering ids deterministically", () => {
    const record: RegistrySourceRecord = {
      source_id: "catalog:nvidia",
      source_type: "catalog",
      provider_id: "NVIDIA",
      model_id: "Llama-3.3 Nemotron Super 49B v1",
    };

    expect(normalizeProviderId(record.provider_id)).toBe("nvidia");
    expect(normalizeModelId(record.model_id)).toBe("llama-3.3-nemotron-super-49b-v1");
    expect(canonicalModelId(record)).toBe("nvidia/llama-3.3-nemotron-super-49b-v1");
    expect(canonicalOfferingId(record)).toBe("nvidia::nvidia/llama-3.3-nemotron-super-49b-v1");
  });

  it("builds an empty artifact from no records", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [],
    });

    expect(artifact.providers).toEqual([]);
    expect(artifact.models).toEqual([]);
    expect(artifact.offerings).toEqual([]);
    expect(artifact.source_map).toEqual([]);
  });

  it("builds the same artifact regardless of input record order", () => {
    const generatedAt = "2026-03-12T08:00:00Z";
    const records: RegistrySourceRecord[] = [
      {
        source_id: "b",
        source_type: "model_card",
        provider_id: "nvidia",
        model_id: "deepseek-r1",
        aliases: ["DeepSeek R1"],
        modalities: ["tools"],
        metadata: { supports_tools: true },
      },
      {
        source_id: "a",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        model_id: "deepseek-r1",
        aliases: ["deepseek_r1"],
        modalities: ["text"],
        metadata: { context_window: 128000 },
      },
    ];

    const forward = buildRegistryArtifact({ generatedAt, records });
    const reversed = buildRegistryArtifact({ generatedAt, records: [...records].reverse() });

    expect(reversed).toEqual(forward);
  });

  it("builds a canonical registry artifact with merged aliases and source coverage", () => {
    const generatedAt = "2026-03-12T08:00:00Z";
    const records: RegistrySourceRecord[] = [
      {
        source_id: "catalog:nvidia",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        provider_type: "hosted",
        access_tier: "free",
        model_id: "deepseek-r1",
        model_name: "DeepSeek R1",
        aliases: ["deepseek_r1"],
        offering_name: "DeepSeek R1",
        modalities: ["text"],
        metadata: { context_window: 128000 },
      },
      {
        source_id: "modelcard:nvidia:deepseek-r1",
        source_type: "model_card",
        provider_id: "nvidia",
        model_id: "deepseek-r1",
        model_name: "DeepSeek R1",
        aliases: ["deepseek-r1", "DeepSeek R1"],
        modalities: ["text", "tools"],
        metadata: { supports_tools: true },
      },
    ];

    const artifact = buildRegistryArtifact({ generatedAt, records });

    expect(artifact.providers).toEqual([
      {
        id: "nvidia",
        name: "NVIDIA",
        provider_type: "hosted",
        access_tier: "free",
        last_seen_at: generatedAt,
      },
    ]);
    expect(artifact.models).toEqual([
      {
        id: "nvidia/deepseek-r1",
        family: "deepseek",
        vendor: "nvidia",
        display_name: "DeepSeek R1",
        source_aliases: ["deepseek_r1", "deepseek-r1"],
        modalities: ["text", "tools"],
        metadata_snapshot: {
          context_window: 128000,
          supports_tools: true,
        },
      },
    ]);
    expect(artifact.offerings).toEqual([
      {
        offering_id: "nvidia::nvidia/deepseek-r1",
        provider_id: "nvidia",
        model_id: "nvidia/deepseek-r1",
        provider_specific_name: "DeepSeek R1",
        source_coverage: ["catalog:nvidia", "modelcard:nvidia:deepseek-r1"],
        default_enabled: true,
      },
    ]);
    expect(artifact.source_map).toEqual([
      {
        source_id: "catalog:nvidia",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/deepseek-r1",
        offering_id: "nvidia::nvidia/deepseek-r1",
      },
      {
        source_id: "modelcard:nvidia:deepseek-r1",
        source_type: "model_card",
        provider_id: "nvidia",
        model_id: "nvidia/deepseek-r1",
        offering_id: "nvidia::nvidia/deepseek-r1",
      },
    ]);
  });

  it("deduplicates aliases and unions modalities deterministically", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "a",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
          model_name: "DeepSeek R1",
          aliases: ["DeepSeek R1", "deepseek-r1", " deepseek_r1 "],
          modalities: ["tools", "text"],
        },
        {
          source_id: "b",
          source_type: "model_card",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
          aliases: ["deepseek-r1"],
          modalities: ["text", "image"],
        },
      ],
    });

    expect(artifact.models[0]?.source_aliases).toEqual(["deepseek_r1", "deepseek-r1"]);
    expect(artifact.models[0]?.modalities).toEqual(["image", "text", "tools"]);
  });

  it("merges metadata shallowly with deterministic conflict behavior", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "a",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
          metadata: { supports_tools: false, context_window: 128000 },
        },
        {
          source_id: "b",
          source_type: "model_card",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
          metadata: { supports_tools: true },
        },
      ],
    });

    expect(artifact.models[0]?.metadata_snapshot).toEqual({
      context_window: 128000,
      supports_tools: true,
    });
  });

  it("merges provider fields deterministically independent of input order", () => {
    const generatedAt = "2026-03-12T08:00:00Z";
    const records: RegistrySourceRecord[] = [
      {
        source_id: "b",
        source_type: "model_card",
        provider_id: "nvidia",
        provider_name: "NVIDIA AI",
        provider_type: "hosted",
        model_id: "deepseek-r1",
      },
      {
        source_id: "a",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        access_tier: "free",
        model_id: "deepseek-r1",
      },
    ];

    const forward = buildRegistryArtifact({ generatedAt, records });
    const reversed = buildRegistryArtifact({ generatedAt, records: [...records].reverse() });

    expect(forward.providers).toEqual(reversed.providers);
    expect(forward.providers[0]).toEqual({
      id: "nvidia",
      name: "NVIDIA AI",
      provider_type: "hosted",
      access_tier: "free",
      last_seen_at: generatedAt,
    });
  });

  it("applies source type priority rather than raw input order for conflicting fields", () => {
    const generatedAt = "2026-03-12T08:00:00Z";
    const records: RegistrySourceRecord[] = [
      {
        source_id: "z-model-card",
        source_type: "model_card",
        provider_id: "nvidia",
        provider_name: "NVIDIA AI",
        model_id: "deepseek-r1",
      },
      {
        source_id: "a-catalog",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        model_id: "deepseek-r1",
      },
    ];

    const artifact = buildRegistryArtifact({ generatedAt, records: [...records].reverse() });

    expect(artifact.providers[0]).toEqual({
      id: "nvidia",
      name: "NVIDIA AI",
      provider_type: null,
      access_tier: null,
      last_seen_at: generatedAt,
    });
  });

  it("builds from a minimal valid record", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "catalog:nvidia",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "qwen3.5",
        },
      ],
    });

    expect(artifact.providers).toHaveLength(1);
    expect(artifact.models).toHaveLength(1);
    expect(artifact.offerings).toHaveLength(1);
    expect(artifact.source_map).toHaveLength(1);
    expect(artifact.offerings[0]?.default_enabled).toBe(true);
  });

  it("rejects duplicate source ids", () => {
    expect(() =>
      buildRegistryArtifact({
        generatedAt: "2026-03-12T08:00:00Z",
        records: [
          {
            source_id: "dup",
            source_type: "catalog",
            provider_id: "nvidia",
            model_id: "deepseek-r1",
          },
          {
            source_id: "dup",
            source_type: "model_card",
            provider_id: "nvidia",
            model_id: "deepseek-r1",
          },
        ],
      })
    ).toThrow(/Duplicate source_id/);
  });

  it("rejects invalid required fields", () => {
    expect(() =>
      buildRegistryArtifact({
        generatedAt: "2026-03-12T08:00:00Z",
        records: [
          {
            source_id: "   ",
            source_type: "catalog",
            provider_id: "nvidia",
            model_id: "deepseek-r1",
          },
        ],
      })
    ).toThrow(/source_id must not be empty/);

    expect(() =>
      buildRegistryArtifact({
        generatedAt: "2026-03-12T08:00:00Z",
        records: [
          {
            source_id: "catalog:nvidia",
            source_type: "catalog",
            provider_id: "   ",
            model_id: "deepseek-r1",
          },
        ],
      })
    ).toThrow(/provider_id must not be empty/);

    expect(() =>
      buildRegistryArtifact({
        generatedAt: "2026-03-12T08:00:00Z",
        records: [
          {
            source_id: "catalog:nvidia",
            source_type: "catalog",
            provider_id: "nvidia",
            model_id: "   ",
          },
        ],
      })
    ).toThrow(/model_id must not be empty/);
  });

  it("keeps source_map complete and aligned with canonical outputs", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "b",
          source_type: "model_card",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
        },
        {
          source_id: "a",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "qwen3.5",
        },
      ],
    });

    expect(artifact.source_map).toHaveLength(2);
    for (const entry of artifact.source_map) {
      expect(artifact.providers.some((provider) => provider.id === entry.provider_id)).toBe(true);
      expect(artifact.models.some((model) => model.id === entry.model_id)).toBe(true);
      expect(artifact.offerings.some((offering) => offering.offering_id === entry.offering_id)).toBe(true);
    }
  });

  it("sorts providers, models, offerings, and source_map deterministically", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "z-source",
          source_type: "catalog",
          provider_id: "z-provider",
          model_id: "beta-model",
        },
        {
          source_id: "a-source",
          source_type: "catalog",
          provider_id: "a-provider",
          model_id: "alpha-model",
        },
        {
          source_id: "m-source",
          source_type: "catalog",
          provider_id: "a-provider",
          model_id: "zeta-model",
        },
      ],
    });

    expect(artifact.providers.map((entry) => entry.id)).toEqual(["a-provider", "z-provider"]);
    expect(artifact.models.map((entry) => entry.id)).toEqual([
      "a-provider/alpha-model",
      "a-provider/zeta-model",
      "z-provider/beta-model",
    ]);
    expect(artifact.offerings.map((entry) => entry.offering_id)).toEqual([
      "a-provider::a-provider/alpha-model",
      "a-provider::a-provider/zeta-model",
      "z-provider::z-provider/beta-model",
    ]);
    expect(artifact.source_map.map((entry) => entry.source_id)).toEqual(["a-source", "m-source", "z-source"]);
  });

  it("keeps the same logical model separate across different providers", () => {
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "nvidia:deepseek-r1",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "deepseek-r1",
        },
        {
          source_id: "openrouter:deepseek-r1",
          source_type: "catalog",
          provider_id: "openrouter",
          model_id: "deepseek-r1",
        },
      ],
    });

    expect(artifact.providers.map((entry) => entry.id)).toEqual(["nvidia", "openrouter"]);
    expect(artifact.models.map((entry) => entry.id)).toEqual([
      "nvidia/deepseek-r1",
      "openrouter/deepseek-r1",
    ]);
    expect(artifact.offerings.map((entry) => entry.offering_id)).toEqual([
      "nvidia::nvidia/deepseek-r1",
      "openrouter::openrouter/deepseek-r1",
    ]);
  });

  it("writes the registry artifact to outputs/models.registry.latest.json and creates missing outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-next-registry-"));
    const artifact = buildRegistryArtifact({
      generatedAt: "2026-03-12T08:00:00Z",
      records: [
        {
          source_id: "catalog:nvidia",
          source_type: "catalog",
          provider_id: "nvidia",
          model_id: "qwen3.5",
        },
      ],
    });

    await withProjectRoot(projectRoot, async () => {
      const path = await writeRegistryArtifact(artifact);
      const saved = JSON.parse(await readFile(path, "utf8")) as typeof artifact;

      expect(path).toBe(join(projectRoot, "outputs", "models.registry.latest.json"));
      expect(saved).toEqual(artifact);
    });
  });
});
