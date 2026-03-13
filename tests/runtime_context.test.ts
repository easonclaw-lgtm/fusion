import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { OpenClawConfigDocument } from "../src/orchestrators/openclaw/config_updater.js";
import {
  buildRuntimeContextArtifact,
  writeRuntimeContextArtifact,
} from "../src/runtime-context/index.js";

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

describe("runtime-context", () => {
  it("builds a minimal runtime context from observed defaults only", () => {
    const artifact = buildRuntimeContextArtifact({
      generatedAt: "2026-03-12T11:00:00Z",
      orchestratorVersion: "0.9.0",
      configPath: "/Users/eason/.openclaw/openclaw.json",
      config: {
        agents: {
          defaults: {
            model: "nvidia/deepseek-r1",
            imageModel: {
              primary: "nvidia/vision-v1",
              fallbacks: ["nvidia/vision-v0"],
            },
          },
        },
      },
      agentIds: [],
      sessions: [],
    });

    expect(artifact).toEqual({
      generated_at: "2026-03-12T11:00:00Z",
      observed_at: "2026-03-12T11:00:00Z",
      runtime_context_id: `openclaw:${artifact.config_fingerprint}`,
      orchestrator_type: "openclaw",
      orchestrator_version: "0.9.0",
      config_path: "/Users/eason/.openclaw/openclaw.json",
      config_fingerprint: artifact.config_fingerprint,
      known_agents: [],
      registered_model_ids: [],
      default_bindings: {
        primary: "nvidia/deepseek-r1",
        fallbacks: [],
        image_primary: "nvidia/vision-v1",
        image_fallbacks: ["nvidia/vision-v0"],
      },
      agent_bindings: [],
      active_sessions: [],
      capabilities: {
        provider_catalog_registration: true,
        default_model_preferences: true,
        agent_model_override: true,
        default_image_model: true,
        agent_image_override: false,
        live_session_switch: true,
      },
    });
  });

  it("builds the same runtime context regardless of input order", () => {
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/default-b" }, { id: "nvidia/default-a" }],
          },
        },
      },
      agents: {
        defaults: {
          model: { primary: "nvidia/default-a", fallbacks: ["nvidia/default-b"] },
        },
        list: [
          {
            id: "coco",
            model: {
              primary: "nvidia/coco-a",
              fallbacks: ["nvidia/coco-b"],
            },
          },
          {
            id: "main",
          },
        ],
      },
    };

    const forward = buildRuntimeContextArtifact({
      generatedAt: "2026-03-12T11:00:00Z",
      observedAt: "2026-03-12T10:59:00Z",
      orchestratorVersion: "0.9.0",
      configPath: "/Users/eason/.openclaw/openclaw.json",
      config,
      agentIds: ["main", "coco"],
      sessions: [
        {
          agent_id: "main",
          session_id: "2",
          session_key: "main:2",
          current_model: "nvidia/default-a",
          model_provider: "nvidia",
        },
        {
          agent_id: "coco",
          session_id: "1",
          session_key: "coco:1",
          current_model: "nvidia/coco-a",
          model_provider: "nvidia",
        },
      ],
    });

    const reversed = buildRuntimeContextArtifact({
      generatedAt: "2026-03-12T11:00:00Z",
      observedAt: "2026-03-12T10:59:00Z",
      orchestratorVersion: "0.9.0",
      configPath: "/Users/eason/.openclaw/openclaw.json",
      config: {
        models: config.models,
        agents: {
          defaults: config.agents?.defaults,
          list: [...(config.agents?.list ?? [])].reverse(),
        },
      },
      agentIds: ["coco", "main"],
      sessions: [
        {
          agent_id: "coco",
          session_id: "1",
          session_key: "coco:1",
          current_model: "nvidia/coco-a",
          model_provider: "nvidia",
        },
        {
          agent_id: "main",
          session_id: "2",
          session_key: "main:2",
          current_model: "nvidia/default-a",
          model_provider: "nvidia",
        },
      ].reverse(),
    });

    expect(reversed).toEqual(forward);
  });

  it("extracts per-agent bindings from overrides and defaults", () => {
    const artifact = buildRuntimeContextArtifact({
      generatedAt: "2026-03-12T11:00:00Z",
      config: {
        models: {
          providers: {
            nvidia: {
              models: [
                { id: "nvidia/default-b" },
                { id: "nvidia/default-a" },
                { id: "nvidia/default-b" },
              ],
            },
          },
        },
        agents: {
          defaults: {
            model: { primary: "nvidia/default-a", fallbacks: ["nvidia/default-b"] },
            imageModel: "nvidia/vision-a",
          },
          list: [
            {
              id: "coco",
              model: {
                primary: "nvidia/coco-a",
                fallbacks: ["nvidia/coco-b"],
              },
            },
            {
              id: "main",
            },
          ],
        },
      },
      agentIds: ["main", "coco"],
      sessions: [
        {
          agent_id: "coco",
          session_id: "1",
          session_key: "coco:1",
          current_model: "nvidia/coco-a",
        },
      ],
    });

    expect(artifact.registered_model_ids).toEqual(["nvidia/default-a", "nvidia/default-b"]);
    expect(artifact.agent_bindings).toEqual([
      {
        agent_id: "coco",
        model: {
          primary: "nvidia/coco-a",
          fallbacks: ["nvidia/coco-b"],
        },
        image_model: {
          primary: "nvidia/vision-a",
          fallbacks: [],
        },
        active_sessions: [
          {
            agent_id: "coco",
            session_id: "1",
            session_key: "coco:1",
            current_model: "nvidia/coco-a",
            model_provider: null,
          },
        ],
      },
      {
        agent_id: "main",
        model: {
          primary: "nvidia/default-a",
          fallbacks: ["nvidia/default-b"],
        },
        image_model: {
          primary: "nvidia/vision-a",
          fallbacks: [],
        },
        active_sessions: [],
      },
    ]);
  });

  it("rejects duplicate agent ids and duplicate session ids", () => {
    expect(() =>
      buildRuntimeContextArtifact({
        generatedAt: "2026-03-12T11:00:00Z",
        config: {},
        agentIds: ["main", "main"],
      }),
    ).toThrow(/Duplicate agentIds/);

    expect(() =>
      buildRuntimeContextArtifact({
        generatedAt: "2026-03-12T11:00:00Z",
        config: {},
        agentIds: ["main"],
        sessions: [
          {
            agent_id: "main",
            session_id: "1",
            session_key: "main:1",
            current_model: "nvidia/default-a",
          },
          {
            agent_id: "main",
            session_id: "1",
            session_key: "main:2",
            current_model: "nvidia/default-b",
          },
        ],
      }),
    ).toThrow(/Duplicate session_id/);
  });

  it("persists runtime_context.latest.json under outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-runtime-context-"));
    const artifact = buildRuntimeContextArtifact({
      generatedAt: "2026-03-12T11:00:00Z",
      orchestratorVersion: "0.9.0",
      configPath: "/Users/eason/.openclaw/openclaw.json",
      config: {},
      agentIds: [],
    });

    await withProjectRoot(projectRoot, async () => {
      const path = await writeRuntimeContextArtifact(artifact);
      const contents = await readFile(path, "utf8");

      expect(path).toBe(join(projectRoot, "outputs", "runtime_context.latest.json"));
      expect(JSON.parse(contents)).toEqual(artifact);
    });
  });
});
