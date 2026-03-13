import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RuntimeContextArtifact } from "../src/runtime-context/index.js";
import {
  AGENT_POLICY_VERSION,
  buildAgentPolicyArtifact,
  writeAgentPolicyArtifact,
} from "../src/agent-policy/index.js";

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

function makeRuntimeContext(agentIds: string[]): RuntimeContextArtifact {
  return {
    generated_at: "2026-03-12T11:00:00Z",
    observed_at: "2026-03-12T11:00:00Z",
    runtime_context_id: "openclaw:context-1",
    orchestrator_type: "openclaw",
    orchestrator_version: "0.9.0",
    config_path: "/Users/eason/.openclaw/openclaw.json",
    config_fingerprint: "context-1",
    known_agents: [...agentIds].sort((a, b) => a.localeCompare(b)),
    registered_model_ids: [],
    default_bindings: {
      primary: null,
      fallbacks: [],
      image_primary: null,
      image_fallbacks: [],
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
  };
}

describe("agent-policy", () => {
  it("builds a minimal policy artifact from runtime context defaults only", () => {
    const artifact = buildAgentPolicyArtifact({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(["main"]),
      records: [],
    });

    expect(artifact).toEqual({
      generated_at: "2026-03-12T11:30:00Z",
      runtime_context_id: "openclaw:context-1",
      policy_version: AGENT_POLICY_VERSION,
      default_policy: {
        workload_profile: "general",
        preference_mode: "balanced",
        allowed_providers: [],
        image_requirement: "allow",
        fallback_policy: {
          allow_backup: true,
          max_fallbacks: 2,
          pinned_primary: null,
          pinned_fallbacks: [],
        },
        switching_aggressiveness: "balanced",
      },
      policies: [
        {
          agent_policy_id: artifact.policies[0]!.agent_policy_id,
          agent_id: "main",
          workload_profile: "general",
          preference_mode: "balanced",
          allowed_providers: [],
          image_requirement: "allow",
          fallback_policy: {
            allow_backup: true,
            max_fallbacks: 2,
            pinned_primary: null,
            pinned_fallbacks: [],
          },
          switching_aggressiveness: "balanced",
          inherited_fields: [
            "allowed_providers",
            "fallback_policy",
            "image_requirement",
            "preference_mode",
            "switching_aggressiveness",
            "workload_profile",
          ],
          known_to_runtime_context: true,
        },
      ],
    });
  });

  it("builds the same policy artifact regardless of input order", () => {
    const runtimeContext = makeRuntimeContext(["main", "coco"]);
    const defaults = {
      workload_profile: "coding" as const,
      allowed_providers: ["openrouter", "nvidia", "nvidia"],
    };
    const records = [
      {
        agent_id: "coco",
        switching_aggressiveness: "aggressive" as const,
      },
      {
        agent_id: "main",
        workload_profile: "general" as const,
        fallback_policy: {
          max_fallbacks: 4,
        },
      },
    ];

    const forward = buildAgentPolicyArtifact({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext,
      defaults,
      records,
    });
    const reversed = buildAgentPolicyArtifact({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(["coco", "main"]),
      defaults,
      records: [...records].reverse(),
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects duplicate agent policy rows", () => {
    expect(() =>
      buildAgentPolicyArtifact({
        generatedAt: "2026-03-12T11:30:00Z",
        runtimeContext: makeRuntimeContext(["main"]),
        records: [
          { agent_id: "main", workload_profile: "general" },
          { agent_id: "main", workload_profile: "coding" },
        ],
      }),
    ).toThrow(/Duplicate agent_id/);
  });

  it("inherits defaults and allows explicit policies for agents not currently in runtime context", () => {
    const artifact = buildAgentPolicyArtifact({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(["main"]),
      defaults: {
        workload_profile: "coding",
        preference_mode: "quality_first",
        allowed_providers: ["openrouter", "nvidia"],
        image_requirement: "require",
        fallback_policy: {
          allow_backup: false,
          max_fallbacks: 1,
        },
        switching_aggressiveness: "conservative",
      },
      records: [
        {
          agent_id: "future-agent",
          fallback_policy: {
            pinned_primary: "nvidia/qwen3.5",
            pinned_fallbacks: ["nvidia/deepseek-r1", "nvidia/deepseek-r1"],
          },
        },
      ],
    });

    expect(artifact.policies).toEqual([
      {
        agent_policy_id: artifact.policies[0]!.agent_policy_id,
        agent_id: "future-agent",
        workload_profile: "coding",
        preference_mode: "quality_first",
        allowed_providers: ["nvidia", "openrouter"],
        image_requirement: "require",
        fallback_policy: {
          allow_backup: false,
          max_fallbacks: 1,
          pinned_primary: "nvidia/qwen3.5",
          pinned_fallbacks: ["nvidia/deepseek-r1"],
        },
        switching_aggressiveness: "conservative",
        inherited_fields: [
          "allowed_providers",
          "image_requirement",
          "preference_mode",
          "switching_aggressiveness",
          "workload_profile",
        ],
        known_to_runtime_context: false,
      },
      {
        agent_policy_id: artifact.policies[1]!.agent_policy_id,
        agent_id: "main",
        workload_profile: "coding",
        preference_mode: "quality_first",
        allowed_providers: ["nvidia", "openrouter"],
        image_requirement: "require",
        fallback_policy: {
          allow_backup: false,
          max_fallbacks: 1,
          pinned_primary: null,
          pinned_fallbacks: [],
        },
        switching_aggressiveness: "conservative",
        inherited_fields: [
          "allowed_providers",
          "fallback_policy",
          "image_requirement",
          "preference_mode",
          "switching_aggressiveness",
          "workload_profile",
        ],
        known_to_runtime_context: true,
      },
    ]);
  });

  it("persists agent_policies.latest.json under outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-agent-policy-"));
    const artifact = buildAgentPolicyArtifact({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(["main"]),
      records: [],
    });

    await withProjectRoot(projectRoot, async () => {
      const path = await writeAgentPolicyArtifact(artifact);
      const contents = await readFile(path, "utf8");

      expect(path).toBe(join(projectRoot, "outputs", "agent_policies.latest.json"));
      expect(JSON.parse(contents)).toEqual(artifact);
    });
  });
});
