import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CapabilityProfile } from "../src/core/capability_profile.js";
import type { OpenClawConfigDocument } from "../src/orchestrators/openclaw/config_updater.js";
import {
  buildAgentPolicyArtifact,
  writeAgentPolicyArtifact,
  type AgentPolicyInputRecord,
} from "../src/agent-policy/index.js";
import {
  buildNvidiaDiscoveryMappedResult,
  type NvidiaDiscoveryMetadata,
} from "../src/discovery-nvidia/index.js";
import {
  buildEvaluationArtifact,
  computeWorkloadOfferingScores,
  writeEvaluationArtifact,
  writeScoreArtifact,
  type EvaluationInputRecord,
} from "../src/evaluation/index.js";
import {
  buildOpenClawModelDefinitionsArtifact,
  writeOpenClawModelDefinitionsArtifact,
} from "../src/model-definitions/index.js";
import {
  buildPromotionArtifact,
  writePromotionArtifact,
} from "../src/promotion/index.js";
import {
  buildRegistryArtifact,
  writeRegistryArtifact,
} from "../src/registry/index.js";
import {
  appendRoutingDecisionLog,
  buildRoutingArtifact,
  writeRoutingArtifact,
} from "../src/routing/index.js";
import {
  buildRuntimeContextArtifact,
  writeRuntimeContextArtifact,
} from "../src/runtime-context/index.js";
import {
  appendIntegrationActions,
  appendSwitchActions,
  applyRuntimeIntegrationPlan,
  buildRuntimeIntegrationPlan,
  writeStatusArtifact,
} from "../src/runtime-integration/index.js";
import {
  appendTelemetryHistory,
  buildTelemetryArtifact,
  writeTelemetryArtifact,
  type TelemetryRecordInput,
} from "../src/telemetry/index.js";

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

function makeNvidiaDiscoveryMetadata(): NvidiaDiscoveryMetadata[] {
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
    {
      name: "NVIDIA Candidate",
      nvidia_id: "nvidia/candidate",
      api_model_id: "nvidia/candidate",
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

function makeEvaluationRecords(): EvaluationInputRecord[] {
  return [
    {
      offering_id: "nvidia::nvidia/a",
      capability_features: {
        general: 96,
        coding: 90,
        agentic_tools: 88,
        math_reasoning: 85,
        multilingual: 70,
        long_context: 72,
      },
      confidence: 95,
      provider_throughput_profile: {
        rpm_ceiling: 600,
        tpm_ceiling: 600_000,
        concurrency_ceiling: 50,
        burst_score: 80,
      },
      compatibility_prior: 95,
      evidence: {
        source_ids: ["catalog:nvidia/a"],
        benchmark_families: ["aa-general"],
      },
    },
    {
      offering_id: "nvidia::nvidia/b",
      capability_features: {
        general: 72,
        coding: 68,
        agentic_tools: 66,
        math_reasoning: 64,
        multilingual: 60,
        long_context: 62,
      },
      confidence: 84,
      provider_throughput_profile: {
        rpm_ceiling: 420,
        tpm_ceiling: 420_000,
        concurrency_ceiling: 28,
        burst_score: 60,
      },
      compatibility_prior: 82,
      evidence: {
        source_ids: ["catalog:nvidia/b"],
        benchmark_families: ["aa-general"],
      },
    },
    {
      offering_id: "nvidia::nvidia/candidate",
      capability_features: {
        general: 65,
        coding: 60,
        agentic_tools: 58,
        math_reasoning: 57,
        multilingual: 54,
        long_context: 66,
      },
      confidence: 80,
      provider_throughput_profile: {
        rpm_ceiling: 300,
        tpm_ceiling: 250_000,
        concurrency_ceiling: 20,
        burst_score: 50,
      },
      compatibility_prior: 75,
      evidence: {
        source_ids: ["catalog:nvidia/candidate"],
        benchmark_families: ["aa-general"],
      },
    },
  ];
}

function makeTelemetryRecords(): TelemetryRecordInput[] {
  return [
    {
      record_id: "probe-a-1",
      offering_id: "nvidia::nvidia/a",
      probe_timestamp: "2026-03-12T11:59:00Z",
      latency_ms: 210,
      success: true,
      timeout: false,
      runtime_context_ref: "openclaw:prewalk",
    },
    {
      record_id: "probe-a-2",
      offering_id: "nvidia::nvidia/a",
      probe_timestamp: "2026-03-12T11:58:00Z",
      latency_ms: 240,
      success: true,
      timeout: false,
      runtime_context_ref: "openclaw:prewalk",
    },
    {
      record_id: "probe-b-1",
      offering_id: "nvidia::nvidia/b",
      probe_timestamp: "2026-03-12T11:57:00Z",
      latency_ms: 310,
      success: true,
      timeout: false,
      runtime_context_ref: "openclaw:prewalk",
    },
    {
      record_id: "probe-b-2",
      offering_id: "nvidia::nvidia/b",
      probe_timestamp: "2026-03-12T11:56:00Z",
      latency_ms: 340,
      success: true,
      timeout: false,
      runtime_context_ref: "openclaw:prewalk",
    },
  ];
}

function makeCapabilityProfiles(): CapabilityProfile[] {
  return ["nvidia/a", "nvidia/b", "nvidia/candidate"].map((modelId) => ({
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
    ranking_score: modelId === "nvidia/a" ? 96 : modelId === "nvidia/b" ? 84 : 65,
    latency_ms: 0,
    availability: true,
  }));
}

function makeRuntimeConfig(): OpenClawConfigDocument {
  return {
    models: {
      providers: {
        nvidia: {
          models: [
            { id: "nvidia/a", name: "nvidia/a" },
            { id: "nvidia/candidate", name: "nvidia/candidate" },
          ],
        },
      },
    },
    agents: {
      defaults: {
        model: "nvidia/candidate",
      },
      list: [
        {
          id: "main",
          model: "nvidia/candidate",
        },
      ],
    },
  };
}

function makeAgentPolicyRecords(): AgentPolicyInputRecord[] {
  return [
    {
      agent_id: "main",
      workload_profile: "general",
      fallback_policy: {
        allow_backup: true,
        max_fallbacks: 1,
      },
    },
  ];
}

describe("pipeline-walk", () => {
  it("walks the canonical local artifact chain end to end for a registration-and-switch scenario", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-pipeline-walk-"));

    await withProjectRoot(projectRoot, async () => {
      const discovery = buildNvidiaDiscoveryMappedResult({
        generatedAt: "2026-03-12T11:00:00Z",
        metadata: makeNvidiaDiscoveryMetadata(),
        inputMode: "snapshot_file",
        sourceUrl: join(projectRoot, "fixtures", "nvidia-discovery.json"),
      });
      const registry = buildRegistryArtifact({
        generatedAt: discovery.generated_at,
        records: discovery.records,
      });
      const registryPath = await writeRegistryArtifact(registry);

      const evaluation = buildEvaluationArtifact({
        generatedAt: "2026-03-12T11:10:00Z",
        registry,
        records: makeEvaluationRecords(),
      });
      const evaluationPath = await writeEvaluationArtifact(evaluation);

      const scores = computeWorkloadOfferingScores({
        generatedAt: "2026-03-12T11:15:00Z",
        evaluation,
      });
      const scorePath = await writeScoreArtifact(scores);

      const telemetryHistoryPath = await appendTelemetryHistory(makeTelemetryRecords());
      const telemetry = buildTelemetryArtifact({
        generatedAt: "2026-03-12T12:00:00Z",
        registry,
        records: makeTelemetryRecords(),
      });
      const telemetryPath = await writeTelemetryArtifact(telemetry);

      const promotion = buildPromotionArtifact({
        generatedAt: "2026-03-12T12:05:00Z",
        scores,
        telemetry,
      });
      const promotionPath = await writePromotionArtifact(promotion);

      const routing = buildRoutingArtifact({
        generatedAt: "2026-03-12T12:10:00Z",
        scores,
        telemetry,
        promotion,
      });
      const routingPath = await writeRoutingArtifact(routing);
      const routingAuditPath = await appendRoutingDecisionLog(routing);

      const runtimeContext = buildRuntimeContextArtifact({
        generatedAt: "2026-03-12T12:15:00Z",
        observedAt: "2026-03-12T12:14:00Z",
        configPath: join(projectRoot, "openclaw.json"),
        orchestratorVersion: "0.9.0",
        config: makeRuntimeConfig(),
        agentIds: ["main"],
        sessions: [
          {
            agent_id: "main",
            session_id: "session-1",
            session_key: "main:session-1",
            current_model: "nvidia/candidate",
            model_provider: "nvidia",
          },
        ],
      });
      const runtimeContextPath = await writeRuntimeContextArtifact(runtimeContext);

      const agentPolicies = buildAgentPolicyArtifact({
        generatedAt: "2026-03-12T12:20:00Z",
        runtimeContext,
        defaults: {
          workload_profile: "general",
          fallback_policy: {
            allow_backup: true,
            max_fallbacks: 1,
          },
        },
        records: makeAgentPolicyRecords(),
      });
      const agentPoliciesPath = await writeAgentPolicyArtifact(agentPolicies);

      const modelDefinitions = buildOpenClawModelDefinitionsArtifact({
        generatedAt: "2026-03-12T12:25:00Z",
        registry,
        profiles: makeCapabilityProfiles(),
      });
      const modelDefinitionsPath = await writeOpenClawModelDefinitionsArtifact(modelDefinitions);

      const plan = buildRuntimeIntegrationPlan({
        generatedAt: "2026-03-12T12:30:00Z",
        runtimeContext,
        agentPolicies,
        promotion,
        routing,
      });
      const statusPath = await writeStatusArtifact(plan.status);
      const applied = applyRuntimeIntegrationPlan({
        config: makeRuntimeConfig(),
        plan,
        modelDefinitionsArtifact: modelDefinitions,
      });
      const integrationAuditPath = await appendIntegrationActions(applied.applied_integration_actions);
      const switchAuditPath = await appendSwitchActions(applied.switch_actions);

      expect(registryPath).toBe(join(projectRoot, "outputs", "models.registry.latest.json"));
      expect(discovery.discovery_adapter_version).toBe("nvidia-discovery-v1");
      expect(discovery.record_count).toBe(3);
      expect(evaluationPath).toBe(join(projectRoot, "outputs", "models.evaluation.latest.json"));
      expect(scorePath).toBe(join(projectRoot, "outputs", "models.scores.latest.json"));
      expect(telemetryHistoryPath).toBe(join(projectRoot, "outputs", "telemetry.history.jsonl"));
      expect(telemetryPath).toBe(join(projectRoot, "outputs", "telemetry.latest.json"));
      expect(promotionPath).toBe(join(projectRoot, "outputs", "promotion.latest.json"));
      expect(routingPath).toBe(join(projectRoot, "outputs", "routing.latest.json"));
      expect(runtimeContextPath).toBe(join(projectRoot, "outputs", "runtime_context.latest.json"));
      expect(agentPoliciesPath).toBe(join(projectRoot, "outputs", "agent_policies.latest.json"));
      expect(modelDefinitionsPath).toBe(join(projectRoot, "outputs", "openclaw.model_definitions.latest.json"));
      expect(statusPath).toBe(join(projectRoot, "outputs", "status.latest.json"));
      expect(routingAuditPath).toBe(join(projectRoot, "audit", "routing.decisions.jsonl"));
      expect(integrationAuditPath).toBe(join(projectRoot, "audit", "integration.changes.jsonl"));
      expect(switchAuditPath).toBe(join(projectRoot, "audit", "switch.changes.jsonl"));

      expect(evaluation.registry_generated_at).toBe(registry.generated_at);
      expect(scores.evaluation_generated_at).toBe(evaluation.generated_at);
      expect(telemetry.registry_generated_at).toBe(registry.generated_at);
      expect(promotion.score_generated_at).toBe(scores.generated_at);
      expect(promotion.telemetry_generated_at).toBe(telemetry.generated_at);
      expect(routing.score_generated_at).toBe(scores.generated_at);
      expect(routing.telemetry_generated_at).toBe(telemetry.generated_at);
      expect(routing.promotion_generated_at).toBe(promotion.generated_at);
      expect(agentPolicies.runtime_context_id).toBe(runtimeContext.runtime_context_id);
      expect(plan.status.runtime_context_id).toBe(runtimeContext.runtime_context_id);

      expect(promotion.rows.map((row) => [row.model_id, row.assigned_pool])).toEqual([
        ["nvidia/a", "active"],
        ["nvidia/b", "backup"],
        ["nvidia/candidate", "candidate"],
      ]);
      expect(routing.decisions.find((decision) => decision.workload_id === "general")).toMatchObject({
        selected_model_id: "nvidia/a",
        fallback_chain: ["nvidia::nvidia/b"],
      });
      expect(modelDefinitions.rows.map((row) => row.model_id)).toEqual([
        "nvidia/a",
        "nvidia/b",
        "nvidia/candidate",
      ]);

      expect(plan.status.registration).toEqual({
        current_model_ids: ["nvidia/a", "nvidia/candidate"],
        desired_model_ids: ["nvidia/a", "nvidia/b"],
        to_register: ["nvidia/b"],
        to_unregister: ["nvidia/candidate"],
      });
      expect(plan.status.defaults.desired).toEqual({
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
        image_primary: null,
        image_fallbacks: [],
      });
      expect(plan.status.agents[0]?.desired).toEqual({
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
      });
      expect(plan.status.sessions[0]).toMatchObject({
        current_model: "nvidia/candidate",
        desired_model: "nvidia/a",
        requires_switch: true,
      });
      expect(plan.status.summary).toEqual({
        known_agent_count: 1,
        active_session_count: 1,
        integration_action_count: 4,
        switch_action_count: 1,
      });

      expect(applied.applied_integration_actions.map((action) => action.action_type)).toEqual([
        "update_agent_model_binding",
        "update_default_model_binding",
        "register_model",
        "unregister_model",
      ]);
      expect(applied.skipped_integration_actions).toEqual([]);
      expect(applied.switch_actions).toHaveLength(1);
      expect(
        ((applied.config.models?.providers?.nvidia as { models: Array<{ id: string }> }).models).map((model) => model.id),
      ).toEqual(["nvidia/a", "nvidia/b"]);
      expect(applied.config.agents?.defaults?.model).toEqual({
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
      });
      expect(applied.config.agents?.list?.[0]?.model).toEqual({
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
      });

      const savedStatus = JSON.parse(await readFile(statusPath, "utf8")) as { summary: { switch_action_count: number } };
      expect(savedStatus.summary.switch_action_count).toBe(1);
      expect(await readFile(integrationAuditPath, "utf8")).toContain("\"action_type\":\"register_model\"");
      expect(await readFile(switchAuditPath, "utf8")).toContain("\"session_id\":\"session-1\"");
    });
  });
});
