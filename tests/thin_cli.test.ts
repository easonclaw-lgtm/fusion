import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentPolicyArtifact } from "../src/agent-policy/index.js";
import type { DiscoveryAdvisoryArtifact } from "../src/ai-discovery-advisory/index.js";
import type { NvidiaDiscoveryMetadata } from "../src/discovery-nvidia/index.js";
import type { OpenClawModelDefinitionsArtifact } from "../src/model-definitions/index.js";
import type { PromotionArtifact } from "../src/promotion/index.js";
import type { RegistryArtifact } from "../src/registry/index.js";
import type { RoutingArtifact } from "../src/routing/index.js";
import type { RuntimeContextArtifact } from "../src/runtime-context/index.js";
import type { StatusArtifact } from "../src/runtime-integration/index.js";
import { runThinCli } from "../src/cli/index.js";
import type { OpenClawConfigDocument } from "../src/orchestrators/openclaw/config_updater.js";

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

function makeIo() {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout(message: string) {
        stdout += message;
      },
      stderr(message: string) {
        stderr += message;
      },
    },
    getStdout() {
      return stdout;
    },
    getStderr() {
      return stderr;
    },
  };
}

function makeRegistryArtifact(): RegistryArtifact {
  return {
    generated_at: "2026-03-12T11:05:00Z",
    providers: [
      {
        id: "nvidia",
        name: "NVIDIA",
        provider_type: null,
        access_tier: null,
        last_seen_at: "2026-03-12T11:05:00Z",
      },
    ],
    models: [
      {
        id: "nvidia/a",
        family: "a",
        vendor: "nvidia",
        display_name: "nvidia/a",
        source_aliases: [],
        modalities: ["text"],
        metadata_snapshot: {},
      },
      {
        id: "nvidia/b",
        family: "b",
        vendor: "nvidia",
        display_name: "nvidia/b",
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
  };
}

function makeCapabilityProfile(modelId: string) {
  return {
    name: modelId,
    nvidia_id: modelId,
    api_model_id: modelId,
    family: "nvidia",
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

function makeNvidiaDiscoverySnapshot(): NvidiaDiscoveryMetadata[] {
  return [
    {
      name: "NVIDIA A",
      nvidia_id: "nvidia/a",
      api_model_id: "nvidia/a",
      family: "nvidia",
      context_window: 131072,
      max_output_tokens: 8192,
      input_type: "text",
      availability: true,
      supports_tools: true,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
    },
    {
      name: "NVIDIA B",
      nvidia_id: "nvidia/b",
      api_model_id: "nvidia/b",
      family: "nvidia",
      context_window: 131072,
      max_output_tokens: 8192,
      input_type: "text",
      availability: true,
      supports_tools: true,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
    },
  ];
}

function makeRuntimeContext(overrides: Partial<RuntimeContextArtifact> = {}): RuntimeContextArtifact {
  return {
    generated_at: "2026-03-12T11:00:00Z",
    observed_at: "2026-03-12T11:00:00Z",
    runtime_context_id: "openclaw:ctx-1",
    orchestrator_type: "openclaw",
    orchestrator_version: "0.9.0",
    config_path: "/tmp/openclaw.json",
    config_fingerprint: "ctx-1",
    known_agents: ["main"],
    registered_model_ids: ["nvidia/a", "nvidia/b"],
    default_bindings: {
      primary: "nvidia/a",
      fallbacks: ["nvidia/b"],
      image_primary: null,
      image_fallbacks: [],
    },
    agent_bindings: [
      {
        agent_id: "main",
        model: {
          primary: "nvidia/a",
          fallbacks: ["nvidia/b"],
        },
        image_model: {
          primary: null,
          fallbacks: [],
        },
        active_sessions: [],
      },
    ],
    active_sessions: [],
    capabilities: {
      provider_catalog_registration: true,
      default_model_preferences: true,
      agent_model_override: true,
      default_image_model: true,
      agent_image_override: false,
      live_session_switch: true,
    },
    ...overrides,
  };
}

function makeAgentPolicies(): AgentPolicyArtifact {
  return {
    generated_at: "2026-03-12T11:10:00Z",
    runtime_context_id: "openclaw:ctx-1",
    policy_version: "agent-policy-v1",
    default_policy: {
      workload_profile: "general",
      preference_mode: "balanced",
      allowed_providers: [],
      image_requirement: "allow",
      fallback_policy: {
        allow_backup: true,
        max_fallbacks: 1,
        pinned_primary: null,
        pinned_fallbacks: [],
      },
      switching_aggressiveness: "balanced",
    },
    policies: [
      {
        agent_policy_id: "main-policy",
        agent_id: "main",
        workload_profile: "general",
        preference_mode: "balanced",
        allowed_providers: [],
        image_requirement: "allow",
        fallback_policy: {
          allow_backup: true,
          max_fallbacks: 1,
          pinned_primary: null,
          pinned_fallbacks: [],
        },
        switching_aggressiveness: "balanced",
        inherited_fields: [],
        known_to_runtime_context: true,
      },
    ],
  };
}

function makePromotion(): PromotionArtifact {
  return {
    generated_at: "2026-03-12T11:20:00Z",
    score_generated_at: "2026-03-12T11:15:00Z",
    telemetry_generated_at: "2026-03-12T11:18:00Z",
    promotion_policy_version: "promotion-v1",
    pool_counts: { active: 1, backup: 1, candidate: 0, quarantine: 0 },
    rows: [
      {
        offering_id: "off-a",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        assigned_pool: "active",
        allowed_actions: ["set", "set-agent", "switch"],
        reason_codes: ["meets_active_thresholds"],
        best_workload_id: "general",
        best_workload_score: 0.95,
        average_workload_score: 0.9,
        score_count: 1,
        freshness_class: "fresh",
        sample_count: 3,
        success_rate: 1,
        timeout_rate: 0,
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        assigned_pool: "backup",
        allowed_actions: ["set-agent", "switch"],
        reason_codes: ["meets_backup_thresholds"],
        best_workload_id: "general",
        best_workload_score: 0.83,
        average_workload_score: 0.8,
        score_count: 1,
        freshness_class: "fresh",
        sample_count: 3,
        success_rate: 1,
        timeout_rate: 0,
      },
    ],
  };
}

function makeRouting(): RoutingArtifact {
  return {
    generated_at: "2026-03-12T11:25:00Z",
    score_generated_at: "2026-03-12T11:15:00Z",
    telemetry_generated_at: "2026-03-12T11:18:00Z",
    promotion_generated_at: "2026-03-12T11:20:00Z",
    routing_policy_version: "routing-v1",
    decisions: [
      {
        decision_id: "general",
        workload_id: "general",
        selected_offering_id: "off-a",
        selected_provider_id: "nvidia",
        selected_model_id: "nvidia/a",
        live_routing_score: 0.95,
        fallback_chain: ["off-b"],
        selected_pool: "active",
        allowed_actions: ["set", "set-agent", "switch"],
        reason_codes: ["selected_best_active_offering", "selected_with_backup_fallbacks"],
        freshness_summary: {
          selected_offering: "fresh",
          fallback_chain: {
            "off-b": "fresh",
          },
        },
        score_summary: {
          workload_score: 0.95,
          best_workload_score: 0.95,
          average_workload_score: 0.9,
        },
        created_at: "2026-03-12T11:25:00Z",
      },
    ],
  };
}

function makeModelDefinitionsArtifact(ids: string[]): OpenClawModelDefinitionsArtifact {
  return {
    generated_at: "2026-03-12T11:28:00Z",
    runtime_target: "openclaw",
    definition_policy_version: "openclaw-model-definitions-v1",
    rows: ids.map((id, index) => ({
      model_id: id,
      provider_id: "nvidia",
      offering_ids: [`off-${index + 1}`],
      definition: { id, name: id },
    })),
    summary: {
      model_count: ids.length,
      provider_counts: {
        nvidia: ids.length,
      },
    },
  };
}

function makeLegacyRenderedModelDefinitions(ids: string[]) {
  return ids.map((id) => ({ id, name: id }));
}

async function seedIntegrationArtifacts(projectRoot: string): Promise<void> {
  await mkdir(join(projectRoot, "outputs"), { recursive: true });
  await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(makeRuntimeContext(), null, 2)}\n`, "utf8");
  await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
  await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");
  await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(makeRouting(), null, 2)}\n`, "utf8");
}

describe("thin-cli", () => {
  it("prints usage for help", async () => {
    const terminal = makeIo();
    const exitCode = await runThinCli(["help"], undefined, terminal.io);
    expect(exitCode).toBe(0);
    expect(terminal.getStdout()).toContain("NVMOD Thin CLI");
  });

  it("writes runtime_context.latest.json from observed runtime inputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-"));
    const configPath = join(projectRoot, "openclaw.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a" }, { id: "nvidia/b" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main" }],
      },
    };
    await writeFile(configPath, JSON.stringify(config), "utf8");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      const exitCode = await runThinCli(
        ["runtime-context", "snapshot", "--config-path", configPath, "--generated-at", "2026-03-12T11:00:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [{ agentId: "main" }],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );
      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "runtime_context.latest.json"), "utf8")) as RuntimeContextArtifact;
      expect(saved.known_agents).toEqual(["main"]);
      expect(saved.registered_model_ids).toEqual(["nvidia/a", "nvidia/b"]);
    });
  });

  it("builds agent_policies.latest.json from a policy input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-policy-"));
    await mkdir(join(projectRoot, "outputs"), { recursive: true });
    await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(makeRuntimeContext(), null, 2)}\n`, "utf8");
    const policyPath = join(projectRoot, "policy.json");
    await writeFile(policyPath, JSON.stringify({
      defaults: {
        workload_profile: "coding",
      },
      records: [
        {
          agent_id: "main",
          fallback_policy: {
            pinned_primary: "nvidia/a",
          },
        },
      ],
    }), "utf8");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      const exitCode = await runThinCli(["agent-policy", "build", "--policy-file", policyPath], undefined, terminal.io);
      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "agent_policies.latest.json"), "utf8")) as AgentPolicyArtifact;
      expect(saved.default_policy.workload_profile).toBe("coding");
      expect(saved.policies[0]?.fallback_policy.pinned_primary).toBe("nvidia/a");
    });
  });

  it("builds models.registry.latest.json from a NVIDIA discovery snapshot input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-discovery-nvidia-"));
    const snapshotPath = join(projectRoot, "nvidia-discovery.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await writeFile(snapshotPath, `${JSON.stringify({ metadata: makeNvidiaDiscoverySnapshot() }, null, 2)}\n`, "utf8");
      const exitCode = await runThinCli(
        ["discovery-nvidia", "build", "--input-file", snapshotPath, "--generated-at", "2026-03-12T11:00:00Z"],
        undefined,
        terminal.io,
      );
      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "models.registry.latest.json"), "utf8")) as RegistryArtifact;
      expect(saved.providers.map((provider) => provider.id)).toEqual(["nvidia"]);
      expect(saved.models.map((model) => model.id)).toEqual(["nvidia/a", "nvidia/b"]);
      expect(saved.offerings.map((offering) => offering.offering_id)).toEqual(["nvidia::nvidia/a", "nvidia::nvidia/b"]);
    });
  });

  it("builds ai.discovery_advisories.latest.json from a NVIDIA discovery snapshot input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-ai-discovery-"));
    const snapshotPath = join(projectRoot, "nvidia-ai-discovery.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await writeFile(snapshotPath, `${JSON.stringify({
        metadata: [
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
        ],
      }, null, 2)}\n`, "utf8");
      const exitCode = await runThinCli(
        ["ai-discovery-advisory", "build", "--input-file", snapshotPath, "--generated-at", "2026-03-13T00:20:00Z"],
        undefined,
        terminal.io,
      );
      expect(exitCode).toBe(0);
      expect(terminal.getStdout()).toContain("AI DISCOVERY ADVISORY BUILD");
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "ai.discovery_advisories.latest.json"), "utf8")) as DiscoveryAdvisoryArtifact;
      expect(saved.run_status).toBe("completed");
      expect(saved.summary.row_count).toBe(1);
      expect(saved.rows[0]?.model_id).toBe("openai/whisper-large-v3");
    });
  });

  it("fails gemini AI advisory build without GEMINI_API_KEY and writes no partial artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-ai-discovery-gemini-"));
    const snapshotPath = join(projectRoot, "nvidia-ai-discovery.json");
    const terminal = makeIo();
    const previousKey = process.env.GEMINI_API_KEY;

    await withProjectRoot(projectRoot, async () => {
      delete process.env.GEMINI_API_KEY;
      await writeFile(snapshotPath, `${JSON.stringify({
        metadata: [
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
        ],
      }, null, 2)}\n`, "utf8");
      const exitCode = await runThinCli(
        ["ai-discovery-advisory", "build", "--input-file", snapshotPath, "--backend", "gemini", "--max-rows", "1"],
        undefined,
        terminal.io,
      );
      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("GEMINI_API_KEY is required for --backend gemini.");
      await expect(readFile(join(projectRoot, "outputs", "ai.discovery_advisories.latest.json"), "utf8")).rejects.toThrow();
    }).finally(() => {
      if (previousKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = previousKey;
      }
    });
  });

  it("fails agent-policy build with a malformed policy file and writes no partial artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-policy-malformed-"));
    await mkdir(join(projectRoot, "outputs"), { recursive: true });
    await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(makeRuntimeContext(), null, 2)}\n`, "utf8");
    const policyPath = join(projectRoot, "policy.json");
    await writeFile(policyPath, '{"defaults":{"workload_profile":"coding"', "utf8");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      const exitCode = await runThinCli(["agent-policy", "build", "--policy-file", policyPath], undefined, terminal.io);
      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("Failed to parse agent policy input file");
      expect(terminal.getStderr()).toContain("policy.json");
      await expect(readFile(join(projectRoot, "outputs", "agent_policies.latest.json"), "utf8")).rejects.toThrow();
    });
  });

  it("builds openclaw.model_definitions.latest.json from registry plus profile input", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-model-defs-"));
    const registryPath = join(projectRoot, "registry.json");
    const profilesPath = join(projectRoot, "profiles.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(profilesPath, JSON.stringify({ models: [makeCapabilityProfile("nvidia/a"), makeCapabilityProfile("nvidia/b")] }), "utf8");

      const exitCode = await runThinCli(
        ["model-definitions", "build", "--registry", registryPath, "--profiles-file", profilesPath, "--generated-at", "2026-03-12T11:29:00Z"],
        undefined,
        terminal.io,
      );
      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "openclaw.model_definitions.latest.json"), "utf8")) as OpenClawModelDefinitionsArtifact;
      expect(saved.summary.model_count).toBe(2);
      expect(saved.rows.map((row) => row.model_id)).toEqual(["nvidia/a", "nvidia/b"]);
    });
  });

  it("builds integration plan and writes status.latest.json", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-plan-"));
    const terminal = makeIo();
    await withProjectRoot(projectRoot, async () => {
      await seedIntegrationArtifacts(projectRoot);
      const exitCode = await runThinCli(["integration", "plan", "--generated-at", "2026-03-12T11:30:00Z"], undefined, terminal.io);
      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "status.latest.json"), "utf8")) as StatusArtifact;
      expect(saved.summary.integration_action_count).toBe(0);
    });
  });

  it("fails integration plan with a missing required artifact and writes no partial status output", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-missing-artifact-"));
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(makeRuntimeContext(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(["integration", "plan", "--generated-at", "2026-03-12T11:30:00Z"], undefined, terminal.io);
      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("routing.latest.json");
      await expect(readFile(join(projectRoot, "outputs", "status.latest.json"), "utf8")).rejects.toThrow();
    });
  });

  it("applies integration changes and writes config plus audits", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-apply-"));
    const configPath = join(projectRoot, "openclaw.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a", name: "nvidia/a" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main", model: "nvidia/a" }],
      },
    };
    const runtimeContext = makeRuntimeContext({
      config_path: configPath,
      registered_model_ids: ["nvidia/a"],
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: [],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [
        {
          agent_id: "main",
          model: {
            primary: "nvidia/a",
            fallbacks: [],
          },
          image_model: {
            primary: null,
            fallbacks: [],
          },
          active_sessions: [],
        },
      ],
      active_sessions: [],
    });
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(runtimeContext, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(makeRouting(), null, 2)}\n`, "utf8");
      await writeFile(
        join(projectRoot, "outputs", "openclaw.model_definitions.latest.json"),
        `${JSON.stringify(makeModelDefinitionsArtifact(["nvidia/b"]), null, 2)}\n`,
        "utf8",
      );

      let writtenConfig: OpenClawConfigDocument | null = null;
      const exitCode = await runThinCli(
        ["integration", "apply", "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async (_path: string, nextConfig: OpenClawConfigDocument) => {
            writtenConfig = nextConfig;
          },
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );
      expect(exitCode).toBe(0);
      expect((writtenConfig as OpenClawConfigDocument | null)?.agents?.defaults?.model).toEqual({
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
      });
      expect(await readFile(join(projectRoot, "audit", "integration.changes.jsonl"), "utf8")).toContain("\"action_type\":\"register_model\"");
    });
  });

  it("accepts an explicit canonical model-definitions artifact path for integration apply without deprecation warnings", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-apply-canonical-path-"));
    const configPath = join(projectRoot, "openclaw.json");
    const modelDefinitionsPath = join(projectRoot, "canonical-model-definitions.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a", name: "nvidia/a" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main", model: "nvidia/a" }],
      },
    };
    const runtimeContext = makeRuntimeContext({
      config_path: configPath,
      registered_model_ids: ["nvidia/a"],
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: [],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [
        {
          agent_id: "main",
          model: {
            primary: "nvidia/a",
            fallbacks: [],
          },
          image_model: {
            primary: null,
            fallbacks: [],
          },
          active_sessions: [],
        },
      ],
      active_sessions: [],
    });
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(runtimeContext, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(makeRouting(), null, 2)}\n`, "utf8");
      await writeFile(modelDefinitionsPath, `${JSON.stringify(makeModelDefinitionsArtifact(["nvidia/b"]), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["integration", "apply", "--model-definitions", modelDefinitionsPath, "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      expect(exitCode).toBe(0);
      expect(terminal.getStdout()).toContain("model_definitions_mode: canonical_artifact");
      expect(terminal.getStderr()).not.toContain("DEPRECATED:");
    });
  });

  it("fails integration apply when given legacy rendered model definitions", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-apply-legacy-model-defs-"));
    const configPath = join(projectRoot, "openclaw.json");
    const legacyModelDefinitionsPath = join(projectRoot, "legacy-model-definitions.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a", name: "nvidia/a" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main", model: "nvidia/a" }],
      },
    };
    const runtimeContext = makeRuntimeContext({
      config_path: configPath,
      registered_model_ids: ["nvidia/a"],
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: [],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [
        {
          agent_id: "main",
          model: {
            primary: "nvidia/a",
            fallbacks: [],
          },
          image_model: {
            primary: null,
            fallbacks: [],
          },
          active_sessions: [],
        },
      ],
      active_sessions: [],
    });
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(runtimeContext, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(makeRouting(), null, 2)}\n`, "utf8");
      await writeFile(legacyModelDefinitionsPath, `${JSON.stringify(makeLegacyRenderedModelDefinitions(["nvidia/b"]), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["integration", "apply", "--model-definitions", legacyModelDefinitionsPath, "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("canonical OpenClaw model-definitions artifact");
      expect(terminal.getStderr()).toContain("legacy rendered-definition payloads are no longer supported");
    });
  });

  it("fails integration apply with an explicit unsupported non-canonical model-definitions input", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-apply-invalid-model-defs-"));
    const invalidModelDefinitionsPath = join(projectRoot, "invalid-model-definitions.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await seedIntegrationArtifacts(projectRoot);
      await writeFile(invalidModelDefinitionsPath, "\"not-a-model-definition-payload\"\n", "utf8");

      const exitCode = await runThinCli(
        ["integration", "apply", "--model-definitions", invalidModelDefinitionsPath, "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => ({
            models: {
              providers: {
                nvidia: {
                  models: [{ id: "nvidia/a", name: "nvidia/a" }, { id: "nvidia/b", name: "nvidia/b" }],
                },
              },
            },
            agents: {
              defaults: {
                model: "nvidia/a",
              },
              list: [{ id: "main", model: "nvidia/a" }],
            },
          }),
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("Failed to load");
      expect(terminal.getStderr()).toContain("canonical OpenClaw model-definitions artifact");
      expect(terminal.getStderr()).toContain("legacy rendered-definition payloads are no longer supported");
    });
  });

  it("warns when registration apply lacks the canonical model-definitions artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-apply-missing-model-defs-"));
    const configPath = join(projectRoot, "openclaw.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a", name: "nvidia/a" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main", model: "nvidia/a" }],
      },
    };
    const runtimeContext = makeRuntimeContext({
      config_path: configPath,
      registered_model_ids: ["nvidia/a"],
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: [],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [
        {
          agent_id: "main",
          model: {
            primary: "nvidia/a",
            fallbacks: [],
          },
          image_model: {
            primary: null,
            fallbacks: [],
          },
          active_sessions: [],
        },
      ],
      active_sessions: [],
    });
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(runtimeContext, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(makeAgentPolicies(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(makeRouting(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["integration", "apply", "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      expect(exitCode).toBe(0);
      expect(terminal.getStdout()).toContain("model_definitions_mode: none");
      expect(terminal.getStderr()).toContain("No canonical OpenClaw model-definitions artifact was available for registration apply.");
    });
  });

  it("writes only applied integration actions to the audit log", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-audit-"));
    const configPath = join(projectRoot, "openclaw.json");
    const config: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [{ id: "nvidia/a", name: "nvidia/a" }, { id: "nvidia/b", name: "nvidia/b" }],
          },
        },
      },
      agents: {
        defaults: {
          model: "nvidia/a",
        },
        list: [{ id: "main", model: "nvidia/a" }],
      },
    };
    const terminal = makeIo();
    const runtimeContext = makeRuntimeContext({
      config_path: configPath,
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: [],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [
        {
          agent_id: "main",
          model: {
            primary: "nvidia/a",
            fallbacks: [],
          },
          image_model: {
            primary: null,
            fallbacks: [],
          },
          active_sessions: [],
        },
      ],
      active_sessions: [],
    });
    const agentPolicies = makeAgentPolicies();
    agentPolicies.policies = [
      {
        ...agentPolicies.policies[0]!,
        workload_profile: "coding",
      },
    ];
    const promotion = {
      ...makePromotion(),
      pool_counts: { active: 2, backup: 1, candidate: 0, quarantine: 0 },
      rows: [
        ...makePromotion().rows,
        {
          offering_id: "off-c",
          provider_id: "nvidia",
          model_id: "nvidia/c",
          assigned_pool: "active",
          allowed_actions: ["set", "set-agent", "switch"],
          reason_codes: ["meets_active_thresholds"],
          best_workload_id: "coding",
          best_workload_score: 0.97,
          average_workload_score: 0.93,
          score_count: 1,
          freshness_class: "fresh",
          sample_count: 3,
          success_rate: 1,
          timeout_rate: 0,
        },
      ],
    } satisfies PromotionArtifact;
    const routing = {
      ...makeRouting(),
      decisions: [
        ...makeRouting().decisions,
        {
          decision_id: "coding",
          workload_id: "coding",
          selected_offering_id: "off-c",
          selected_provider_id: "nvidia",
          selected_model_id: "nvidia/c",
          live_routing_score: 0.97,
          fallback_chain: [],
          selected_pool: "active",
          allowed_actions: ["set", "set-agent", "switch"],
          reason_codes: ["selected_best_active_offering"],
          freshness_summary: {
            selected_offering: "fresh",
            fallback_chain: {},
          },
          score_summary: {
            workload_score: 0.97,
            best_workload_score: 0.97,
            average_workload_score: 0.93,
          },
          created_at: "2026-03-12T11:25:00Z",
        },
      ],
    } satisfies RoutingArtifact;

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "runtime_context.latest.json"), `${JSON.stringify(runtimeContext, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "agent_policies.latest.json"), `${JSON.stringify(agentPolicies, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(promotion, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "routing.latest.json"), `${JSON.stringify(routing, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["integration", "apply", "--generated-at", "2026-03-12T11:30:00Z"],
        {
          readOpenClawConfig: async () => config,
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const auditLines = (await readFile(join(projectRoot, "audit", "integration.changes.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => {
          const parsed = JSON.parse(line) as { action_type: string; target_id: string };
          return {
            action_type: parsed.action_type,
            target_id: parsed.target_id,
          };
        });
      expect(auditLines).toEqual([
        {
          action_type: "update_default_model_binding",
          target_id: "default",
        },
      ]);
    });
  });

  it("renders status summary from status.latest.json", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-status-"));
    const terminal = makeIo();
    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "status.latest.json"), `${JSON.stringify({
        generated_at: "2026-03-12T11:30:00Z",
        runtime_context_id: "openclaw:ctx-1",
        orchestrator_type: "openclaw",
        integration_policy_version: "runtime-integration-v1",
        agent_policy_version: "agent-policy-v1",
        promotion_generated_at: "2026-03-12T11:20:00Z",
        routing_generated_at: "2026-03-12T11:25:00Z",
        registration: {
          current_model_ids: ["nvidia/a"],
          desired_model_ids: ["nvidia/a", "nvidia/b"],
          to_register: ["nvidia/b"],
          to_unregister: [],
        },
        defaults: {
          workload_profile: "general",
          current: { primary: "nvidia/a", fallbacks: [], image_primary: null, image_fallbacks: [] },
          desired: { primary: "nvidia/a", fallbacks: ["nvidia/b"], image_primary: null, image_fallbacks: [] },
          in_sync: false,
          policy_advisories: [],
        },
        agents: [],
        sessions: [],
        summary: {
          known_agent_count: 1,
          active_session_count: 0,
          integration_action_count: 2,
          switch_action_count: 0,
        },
      }, null, 2)}\n`, "utf8");
      const exitCode = await runThinCli(["status"], undefined, terminal.io);
      expect(exitCode).toBe(0);
      expect(terminal.getStdout()).toContain("STATUS");
      expect(terminal.getStdout()).toContain("integration / 0 switch");
    });
  });
});
