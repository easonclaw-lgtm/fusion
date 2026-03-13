import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CapabilityProfile } from "../src/core/capability_profile.js";
import {
  buildOpenClawModelDefinitionsArtifact,
  normalizeOpenClawModelDefinitionsArtifact,
  writeOpenClawModelDefinitionsArtifact,
  type OpenClawModelDefinitionsArtifact,
} from "../src/model-definitions/index.js";
import type { RegistryArtifact } from "../src/registry/index.js";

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

function makeRegistryArtifact(overrides: Partial<RegistryArtifact> = {}): RegistryArtifact {
  return {
    generated_at: "2026-03-12T18:45:00Z",
    providers: [
      {
        id: "nvidia",
        name: "NVIDIA",
        provider_type: null,
        access_tier: null,
        last_seen_at: "2026-03-12T18:45:00Z",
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
        source_coverage: ["catalog"],
        default_enabled: true,
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        provider_specific_name: "nvidia/b",
        source_coverage: ["catalog"],
        default_enabled: true,
      },
    ],
    source_map: [
      {
        source_id: "src-a",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        offering_id: "off-a",
      },
      {
        source_id: "src-b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        offering_id: "off-b",
      },
    ],
    ...overrides,
  };
}

function makeProfile(modelId: string): CapabilityProfile {
  return {
    name: modelId,
    nvidia_id: modelId,
    api_model_id: modelId,
    family: modelId.split("/")[0] ?? "nvidia",
    context_window: 131072,
    max_output_tokens: 8192,
    input_type: "text",
    supports_tools: true,
    reasoning: false,
    parser_quirks: [],
    ranking_score: 42,
    latency_ms: 0,
    availability: true,
  };
}

describe("model-definitions", () => {
  it("builds an empty artifact when no linked profiles are provided", () => {
    const artifact = buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry: makeRegistryArtifact(),
      profiles: [],
    });

    expect(artifact.rows).toEqual([]);
    expect(artifact.summary).toEqual({
      model_count: 0,
      provider_counts: {},
    });
  });

  it("builds the same artifact regardless of profile and offering input order", () => {
    const registry = makeRegistryArtifact({
      offerings: [
        {
          offering_id: "off-b",
          provider_id: "nvidia",
          model_id: "nvidia/b",
          provider_specific_name: "nvidia/b",
          source_coverage: ["catalog"],
          default_enabled: true,
        },
        {
          offering_id: "off-a",
          provider_id: "nvidia",
          model_id: "nvidia/a",
          provider_specific_name: "nvidia/a",
          source_coverage: ["catalog"],
          default_enabled: true,
        },
      ],
    });
    const profiles = [makeProfile("nvidia/b"), makeProfile("nvidia/a")];

    const forward = buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry,
      profiles,
    });
    const reversed = buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry: {
        ...registry,
        offerings: [...registry.offerings].reverse(),
      },
      profiles: [...profiles].reverse(),
    });

    expect(reversed).toEqual(forward);
  });

  it("sorts and deduplicates offering linkage from registry metadata", () => {
    const artifact = buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry: makeRegistryArtifact({
        offerings: [
          {
            offering_id: "off-z",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            provider_specific_name: "nvidia/a",
            source_coverage: ["catalog"],
            default_enabled: true,
          },
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            provider_specific_name: "nvidia/a",
            source_coverage: ["catalog"],
            default_enabled: true,
          },
          {
            offering_id: "off-z",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            provider_specific_name: "nvidia/a",
            source_coverage: ["catalog"],
            default_enabled: true,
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
        ],
        source_map: [],
      }),
      profiles: [makeProfile("nvidia/a")],
    });

    expect(artifact.rows[0]?.offering_ids).toEqual(["off-a", "off-z"]);
  });

  it("rejects duplicate profile model ids", () => {
    expect(() => buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry: makeRegistryArtifact(),
      profiles: [makeProfile("nvidia/a"), makeProfile("nvidia/a")],
    })).toThrow(/Duplicate CapabilityProfile model IDs/);
  });

  it("rejects artifact rows whose definition id does not match model_id", () => {
    const artifact: OpenClawModelDefinitionsArtifact = {
      generated_at: "2026-03-12T18:45:00Z",
      runtime_target: "openclaw",
      definition_policy_version: "openclaw-model-definitions-v1",
      rows: [
        {
          model_id: "nvidia/a",
          provider_id: "nvidia",
          offering_ids: ["off-a"],
          definition: {
            id: "nvidia/b",
            name: "nvidia/b",
          },
        },
      ],
      summary: {
        model_count: 1,
        provider_counts: {
          nvidia: 1,
        },
      },
    };

    expect(() => normalizeOpenClawModelDefinitionsArtifact(artifact)).toThrow(/must match row model_id/);
  });

  it("writes the canonical artifact path and contents", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-model-definitions-"));
    const artifact = buildOpenClawModelDefinitionsArtifact({
      generatedAt: "2026-03-12T18:45:00Z",
      registry: makeRegistryArtifact(),
      profiles: [makeProfile("nvidia/a")],
    });

    await withProjectRoot(projectRoot, async () => {
      const path = await writeOpenClawModelDefinitionsArtifact(artifact);
      expect(path).toBe(join(projectRoot, "outputs", "openclaw.model_definitions.latest.json"));
      const saved = JSON.parse(await readFile(path, "utf8")) as OpenClawModelDefinitionsArtifact;
      expect(saved.summary.model_count).toBe(1);
      expect(saved.rows[0]?.model_id).toBe("nvidia/a");
    });
  });
});
