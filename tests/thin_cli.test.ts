import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentPolicyArtifact } from "../src/agent-policy/index.js";
import type { DiscoveryAdvisoryArtifact } from "../src/ai-discovery-advisory/index.js";
import type { NvidiaDiscoveryMetadata } from "../src/discovery-nvidia/index.js";
import type {
  ArtificialAnalysisEvidenceArtifact,
  NvidiaModelCardEvidenceArtifact,
  SemanticAnalysisEvidenceArtifact,
} from "../src/evaluation-evidence/index.js";
import type { OpenClawModelDefinitionsArtifact } from "../src/model-definitions/index.js";
import type { PromotionArtifact } from "../src/promotion/index.js";
import type { RegistryArtifact } from "../src/registry/index.js";
import type { RoutingArtifact } from "../src/routing/index.js";
import type { RuntimeContextArtifact } from "../src/runtime-context/index.js";
import type { StatusArtifact } from "../src/runtime-integration/index.js";
import { runThinCli } from "../src/cli/index.js";
import type { OpenClawConfigDocument } from "../src/orchestrators/openclaw/config_updater.js";
import { readOpenClawConfig, writeOpenClawConfig } from "../src/orchestrators/openclaw/config_updater.js";
import { loadOpenClawAgents, loadOpenClawSessions } from "../src/orchestrators/openclaw/sessions.js";
import type { EvaluationArtifact, ScoreArtifact } from "../src/evaluation/index.js";
import type { TelemetryArtifact } from "../src/telemetry/index.js";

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

function makeEvaluationInputRecords() {
  return [
    {
      offering_id: "off-a",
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
        source_ids: ["src-a"],
        benchmark_families: ["general"],
      },
    },
    {
      offering_id: "off-b",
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
        source_ids: ["src-b"],
        benchmark_families: ["general"],
      },
    },
  ];
}

function makeEvaluationInputArtifact() {
  return {
    artifact_type: "fusion.evaluation_input.v1",
    generated_at: "2026-03-14T10:00:00Z",
    producer: {
      name: "real-source-export",
      kind: "external_profile_export",
      version: "v1",
    },
    registry_generated_at: "2026-03-14T09:40:00Z",
    source_artifacts: ["artifact://source-a"],
    notes: ["real input artifact fixture"],
    records: makeEvaluationInputRecords(),
  };
}

function makeSemanticAnalysisInputArtifact() {
  return {
    artifact_type: "fusion.evaluation_semantic_analysis_evidence.v1",
    generated_at: "2026-03-14T10:30:00Z",
    producer: {
      name: "fusion",
      kind: "manual_semantic_review",
      version: "v1",
    },
    source_artifacts: ["artifact://semantic-source"],
    notes: ["semantic evidence fixture"],
    records: makeEvaluationInputRecords().map((record, index) => ({
      offering_id: record.offering_id,
      capability_features: record.capability_features,
      confidence: record.confidence,
      compatibility_prior: record.compatibility_prior,
      provider_throughput_profile: record.provider_throughput_profile,
      analysis: {
        analysis_kind: index === 0 ? "manual" : "rule_based",
        summary: `analysis for ${record.offering_id}`,
        source_ids: [`semantic:${record.offering_id}`],
        benchmark_families: record.evidence?.benchmark_families ?? [],
        uncertainty_flags: index === 0 ? [] : ["limited_external_validation"],
        advisory_artifact_ids: [],
      },
    })),
  };
}

function makeNvidiaModelCardEvidenceArtifact(): NvidiaModelCardEvidenceArtifact {
  return {
    artifact_type: "fusion.evaluation_nvidia_model_card_evidence.v1",
    generated_at: "2026-03-14T10:20:00Z",
    registry_generated_at: "2026-03-12T11:05:00Z",
    adapter: {
      name: "fusion",
      kind: "nvidia_model_card_evidence_adapter",
      version: "test",
    },
    input_mode: "snapshot_file",
    source_url: "/tmp/nvidia-discovery.json",
    record_count: 2,
    unmapped_record_count: 0,
    records: [
      {
        offering_id: "off-a",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        source_id: "src-a",
        model_card_url: "https://build.nvidia.com/nvidia/a",
        card_extracted: true,
        page_evidence: {
          fetch_status: "fetched",
          page_url: "https://build.nvidia.com/nvidia/a",
          canonical_url: "https://build.nvidia.com/nvidia/a",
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
        },
        facts: {
          family: "nvidia",
          input_type: "text",
          availability: true,
          context_window: 131072,
          context_window_source: "explicit",
          max_output_tokens: 8192,
          max_output_tokens_source: "explicit",
          supports_tools: true,
          reasoning: true,
          language_support: {
            language_codes: ["en", "fr"],
            language_count: 2,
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
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        source_id: "src-b",
        model_card_url: null,
        card_extracted: false,
        page_evidence: {
          fetch_status: "missing_url",
          page_url: null,
          canonical_url: null,
          page_title: null,
          meta_description: null,
          page_fetch_error: null,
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
        facts: {
          family: "nvidia",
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
      },
    ],
  };
}

function makeArtificialAnalysisEvidenceArtifact(): ArtificialAnalysisEvidenceArtifact {
  return {
    artifact_type: "fusion.evaluation_artificial_analysis_evidence.v1",
    generated_at: "2026-03-14T10:25:00Z",
    registry_generated_at: "2026-03-12T11:05:00Z",
    adapter: {
      name: "fusion",
      kind: "artificial_analysis_evidence_adapter",
      version: "test",
    },
    source_surfaces: [
      {
        kind: "api_v2_llms_models",
        url: "https://artificialanalysis.ai/api/v2/data/llms/models",
      },
      {
        kind: "model_page",
        url: "https://artificialanalysis.ai/models/{slug}",
      },
    ],
    record_count: 2,
    unmapped_record_count: 0,
    records: [
      {
        offering_id: "off-a",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        source_id: "artificial-analysis:aa-a",
        source_ids: [
          "aa-host-api:nvidia/a",
          "aa-model-page:https://artificialanalysis.ai/models/a",
          "aa-model:aa-a",
          "aa-slug:a",
        ],
        model_page_url: "https://artificialanalysis.ai/models/a",
        api_evidence: {
          aa_model_id: "aa-a",
          model_name: "Model A",
          aa_model_slug: "a",
          creator_name: "NVIDIA",
          creator_slug: "nvidia",
          host_api_ids: ["nvidia/a"],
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
          benchmark_fields_present: [
            "agentic_index",
            "coding_index",
            "intelligence_index",
            "long_context_index",
            "math_index",
            "multilingual_index",
          ],
        },
        page_evidence: {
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
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        source_id: "artificial-analysis:aa-b",
        source_ids: [
          "aa-host-api:nvidia/b",
          "aa-model-page:https://artificialanalysis.ai/models/b",
          "aa-model:aa-b",
          "aa-slug:b",
        ],
        model_page_url: "https://artificialanalysis.ai/models/b",
        api_evidence: {
          aa_model_id: "aa-b",
          model_name: "Model B",
          aa_model_slug: "b",
          creator_name: "NVIDIA",
          creator_slug: "nvidia",
          host_api_ids: ["nvidia/b"],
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
          benchmark_fields_present: [
            "agentic_index",
            "coding_index",
            "intelligence_index",
            "long_context_index",
            "math_index",
          ],
        },
        page_evidence: {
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
        },
        support: {
          capability_dimensions: {
            general: "explicit_signal",
            coding: "explicit_signal",
            agentic_tools: "explicit_signal",
            math_reasoning: "explicit_signal",
            multilingual: "not_stated",
            long_context: "explicit_signal",
          },
        },
      },
    ],
  };
}

function makeTelemetryInputRecords() {
  return [
    {
      record_id: "probe-a-1",
      offering_id: "off-a",
      probe_timestamp: "2026-03-12T11:20:00Z",
      latency_ms: 120,
      success: true,
      timeout: false,
    },
    {
      record_id: "probe-a-2",
      offering_id: "off-a",
      probe_timestamp: "2026-03-12T11:21:00Z",
      latency_ms: 130,
      success: true,
      timeout: false,
    },
    {
      record_id: "probe-b-1",
      offering_id: "off-b",
      probe_timestamp: "2026-03-12T11:22:00Z",
      latency_ms: 180,
      success: true,
      timeout: false,
    },
  ];
}

function makeTelemetryInputArtifact() {
  return {
    artifact_type: "fusion.telemetry_input.v1",
    generated_at: "2026-03-14T12:00:00Z",
    producer: {
      name: "fusion-probe-runner",
      kind: "local_probe_suite",
      version: "v1",
    },
    registry_generated_at: "2026-03-14T11:40:00Z",
    source_artifacts: ["artifact://probe-run-123"],
    probe_suite_id: "general-latency-smoke",
    run_id: "run-2026-03-14T12:00:00Z",
    records: makeTelemetryInputRecords().map((record, index) => ({
      ...record,
      measurement_kind: "single_prompt_latency",
      raw_error: record.success ? null : "This operation was aborted",
      first_token_latency_ms: record.latency_ms ?? null,
      total_latency_ms: record.latency_ms == null ? null : record.latency_ms + 20,
      source_ids: [`artifact://probe-row-${index + 1}`],
    })),
  };
}

function makeSuccessfulTelemetryFetch(): typeof fetch {
  return (async () =>
    new Response(JSON.stringify({ id: "resp_123" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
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
      model_card_url: "https://build.nvidia.com/nvidia/a",
      source: "build.nvidia.com/models",
      card_extracted: true,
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
      model_card_url: "https://build.nvidia.com/nvidia/b",
      source: "build.nvidia.com/models",
      card_extracted: true,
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

  it("builds models.evaluation.latest.json and models.scores.latest.json from an evaluation input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "evaluation-input.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify({ records: makeEvaluationInputRecords() }, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation", "build", "--registry", registryPath, "--input-file", inputPath, "--generated-at", "2026-03-12T11:12:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const evaluation = JSON.parse(
        await readFile(join(projectRoot, "outputs", "models.evaluation.latest.json"), "utf8"),
      ) as EvaluationArtifact;
      const scores = JSON.parse(
        await readFile(join(projectRoot, "outputs", "models.scores.latest.json"), "utf8"),
      ) as ScoreArtifact;
      expect(evaluation.evaluations).toHaveLength(2);
      expect(scores.scores).toHaveLength(12);
      expect(terminal.getStdout()).toContain("EVALUATION BUILD");
    });
  });

  it("builds models.evaluation.latest.json and models.scores.latest.json from a fusion.evaluation_input.v1 artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-artifact-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "evaluation-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify(makeEvaluationInputArtifact(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation", "build", "--registry", registryPath, "--input-file", inputPath, "--generated-at", "2026-03-12T11:12:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const evaluation = JSON.parse(
        await readFile(join(projectRoot, "outputs", "models.evaluation.latest.json"), "utf8"),
      ) as EvaluationArtifact;
      const scores = JSON.parse(
        await readFile(join(projectRoot, "outputs", "models.scores.latest.json"), "utf8"),
      ) as ScoreArtifact;
      expect(evaluation.evaluations).toHaveLength(2);
      expect(scores.scores).toHaveLength(12);
    });
  });

  it("builds NVIDIA model-card evidence from a discovery snapshot input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evidence-nvidia-"));
    const registryPath = join(projectRoot, "registry.json");
    const snapshotPath = join(projectRoot, "nvidia-discovery.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(snapshotPath, `${JSON.stringify({ metadata: makeNvidiaDiscoverySnapshot() }, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation-evidence-nvidia", "build", "--registry", registryPath, "--input-file", snapshotPath],
        {
          readOpenClawConfig,
          writeOpenClawConfig,
          loadOpenClawAgents,
          loadOpenClawSessions,
          fetchImpl: (async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes("/nvidia/a")) {
              return new Response(`
                <html>
                  <head>
                    <title>NVIDIA A | NVIDIA NIM</title>
                    <meta name="description" content="Coding, reasoning, multilingual and 128K context model. Agent-ready." />
                    <link rel="canonical" href="https://build.nvidia.com/nvidia/a" />
                  </head>
                  <body>
                    <button aria-pressed="true">ON</button><span>Reasoning</span>
                  </body>
                </html>
              `, { status: 200, headers: { "content-type": "text/html" } });
            }
            if (url.includes("/nvidia/b")) {
              return new Response(`
                <html>
                  <head>
                    <title>NVIDIA B | NVIDIA NIM</title>
                    <meta name="description" content="Text-only general chat model." />
                    <link rel="canonical" href="https://build.nvidia.com/nvidia/b" />
                  </head>
                </html>
              `, { status: 200, headers: { "content-type": "text/html" } });
            }
            return new Response("not found", { status: 404 });
          }) as typeof fetch,
        },
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "evaluation.nvidia_model_card_evidence.latest.json"), "utf8"),
      ) as NvidiaModelCardEvidenceArtifact;
      const offA = artifact.records.find((record) => record.offering_id === "off-a");
      expect(artifact.record_count).toBe(2);
      expect(offA?.page_evidence.fetch_status).toBe("fetched");
      expect(offA?.page_evidence.extracted_phrases).toContain("coding");
      expect(offA?.support.capability_dimensions.coding).toBe("explicit_signal");
      expect(offA?.support.confidence).toBe("unsupported");
      expect(terminal.getStdout()).toContain("EVALUATION EVIDENCE NVIDIA BUILD");
    });
  });

  it("builds semantic analysis evidence from an explicit semantic input artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evidence-semantic-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "semantic-analysis.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify(makeSemanticAnalysisInputArtifact(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation-evidence-semantic", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "evaluation.semantic_analysis_evidence.latest.json"), "utf8"),
      ) as SemanticAnalysisEvidenceArtifact;
      expect(artifact.record_count).toBe(2);
      expect(artifact.records[0]?.analysis.source_ids).toEqual(["semantic:off-a"]);
      expect(terminal.getStdout()).toContain("EVALUATION EVIDENCE SEMANTIC BUILD");
    });
  });

  it("builds semantic analysis evidence from the Fusion-owned semantic producer", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-semantic-producer-"));
    const registryPath = join(projectRoot, "registry.json");
    const nvidiaEvidencePath = join(projectRoot, "evaluation.nvidia_model_card_evidence.latest.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(nvidiaEvidencePath, `${JSON.stringify(makeNvidiaModelCardEvidenceArtifact(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        [
          "evaluation-semantic-producer",
          "build",
          "--registry",
          registryPath,
          "--nvidia-evidence",
          nvidiaEvidencePath,
          "--offering-ids",
          "off-a,off-b",
          "--backend",
          "fake",
          "--json",
        ],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "evaluation.semantic_analysis_evidence.latest.json"), "utf8"),
      ) as SemanticAnalysisEvidenceArtifact;
      const payload = JSON.parse(terminal.getStdout()) as {
        selected_offering_count: number;
        emitted_record_count: number;
        omitted_offering_ids: string[];
      };
      expect(artifact.record_count).toBe(1);
      expect(artifact.records[0]?.offering_id).toBe("off-a");
      expect(artifact.records[0]?.analysis.analysis_kind).toBe("rule_based");
      expect(payload.selected_offering_count).toBe(2);
      expect(payload.emitted_record_count).toBe(1);
      expect(payload.omitted_offering_ids).toEqual(["off-b"]);
    });
  });

  it("builds fusion.evaluation_input.latest.json from NVIDIA and Artificial Analysis evidence artifacts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-producer-"));
    const registryPath = join(projectRoot, "registry.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(
        join(projectRoot, "outputs", "evaluation.nvidia_model_card_evidence.latest.json"),
        `${JSON.stringify(makeNvidiaModelCardEvidenceArtifact(), null, 2)}\n`,
        "utf8",
      );
      await writeFile(
        join(projectRoot, "outputs", "evaluation.artificial_analysis_evidence.latest.json"),
        `${JSON.stringify(makeArtificialAnalysisEvidenceArtifact(), null, 2)}\n`,
        "utf8",
      );

      const exitCode = await runThinCli(
        ["evaluation-producer", "build", "--registry", registryPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "fusion.evaluation_input.latest.json"), "utf8"),
      ) as ReturnType<typeof makeEvaluationInputArtifact>;
      expect(artifact.artifact_type).toBe("fusion.evaluation_input.v1");
      expect(artifact.records).toHaveLength(2);
      expect(artifact.records.find((record) => record.offering_id === "off-a")?.capability_features.multilingual).toBe(63);
      expect(artifact.records.find((record) => record.offering_id === "off-b")?.capability_features.multilingual).toBeUndefined();
      expect(artifact.source_artifacts).toEqual([
        join(projectRoot, "outputs", "evaluation.artificial_analysis_evidence.latest.json"),
        join(projectRoot, "outputs", "evaluation.nvidia_model_card_evidence.latest.json"),
      ]);
      expect(terminal.getStdout()).toContain("EVALUATION PRODUCER BUILD");
    });
  });

  it("fails evaluation build with malformed input and writes no partial evaluation artifacts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-malformed-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "evaluation-input.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, "{\"records\":[", "utf8");

      const exitCode = await runThinCli(
        ["evaluation", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("Failed to parse evaluation input file");
      await expect(readFile(join(projectRoot, "outputs", "models.evaluation.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "models.scores.latest.json"), "utf8")).rejects.toThrow();
    });
  });

  it("fails evaluation build for a wrapped artifact missing required metadata", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-artifact-invalid-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "evaluation-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      const invalidArtifact = {
        artifact_type: "fusion.evaluation_input.v1",
        generated_at: "2026-03-14T10:00:00Z",
        records: makeEvaluationInputRecords(),
      };
      await writeFile(inputPath, `${JSON.stringify(invalidArtifact, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("must include a producer object");
      await expect(readFile(join(projectRoot, "outputs", "models.evaluation.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "models.scores.latest.json"), "utf8")).rejects.toThrow();
    });
  });

  it("fails evaluation build for wrapped artifact rows missing required semantics", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-evaluation-artifact-rows-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "evaluation-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      const invalidArtifact = makeEvaluationInputArtifact() as Record<string, unknown>;
      const [firstRecord] = makeEvaluationInputRecords();
      const { compatibility_prior: _removed, ...invalidRow } = firstRecord;
      invalidArtifact.records = [invalidRow];
      await writeFile(inputPath, `${JSON.stringify(invalidArtifact, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["evaluation", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("compatibility_prior");
      await expect(readFile(join(projectRoot, "outputs", "models.evaluation.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "models.scores.latest.json"), "utf8")).rejects.toThrow();
    });
  });

  it("builds telemetry.latest.json and telemetry.history.jsonl from a telemetry input file", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "telemetry-input.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify({ telemetry: makeTelemetryInputRecords() }, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["telemetry", "build", "--registry", registryPath, "--input-file", inputPath, "--generated-at", "2026-03-12T11:23:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const telemetry = JSON.parse(
        await readFile(join(projectRoot, "outputs", "telemetry.latest.json"), "utf8"),
      ) as TelemetryArtifact;
      const history = await readFile(join(projectRoot, "outputs", "telemetry.history.jsonl"), "utf8");
      expect(telemetry.rollups).toHaveLength(2);
      expect(history.trim().split("\n")).toHaveLength(3);
      expect(terminal.getStdout()).toContain("TELEMETRY BUILD");
    });
  });

  it("builds telemetry.latest.json and telemetry.history.jsonl from a fusion.telemetry_input.v1 artifact", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-artifact-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "telemetry-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify(makeTelemetryInputArtifact(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["telemetry", "build", "--registry", registryPath, "--input-file", inputPath, "--generated-at", "2026-03-12T11:23:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const telemetry = JSON.parse(
        await readFile(join(projectRoot, "outputs", "telemetry.latest.json"), "utf8"),
      ) as TelemetryArtifact;
      const history = await readFile(join(projectRoot, "outputs", "telemetry.history.jsonl"), "utf8");
      expect(telemetry.rollups).toHaveLength(2);
      expect(history.trim().split("\n")).toHaveLength(3);
      expect(terminal.getStdout()).toContain("TELEMETRY BUILD");
    });
  });

  it("fails telemetry build for a wrapped artifact missing required metadata", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-artifact-invalid-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "telemetry-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      const invalidArtifact = {
        artifact_type: "fusion.telemetry_input.v1",
        generated_at: "2026-03-14T12:00:00Z",
        records: makeTelemetryInputRecords(),
      };
      await writeFile(inputPath, `${JSON.stringify(invalidArtifact, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["telemetry", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("must include a producer object");
      await expect(readFile(join(projectRoot, "outputs", "telemetry.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "telemetry.history.jsonl"), "utf8")).rejects.toThrow();
    });
  });

  it("fails telemetry build for wrapped artifact rows missing required telemetry semantics", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-artifact-rows-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "telemetry-input-artifact.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      const invalidArtifact = makeTelemetryInputArtifact() as Record<string, unknown>;
      const [firstRecord] = makeTelemetryInputRecords();
      const invalidRow = {
        ...firstRecord,
        timeout: undefined,
      };
      invalidArtifact.records = [invalidRow];
      await writeFile(inputPath, `${JSON.stringify(invalidArtifact, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["telemetry", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("timeout must be a boolean");
      await expect(readFile(join(projectRoot, "outputs", "telemetry.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "telemetry.history.jsonl"), "utf8")).rejects.toThrow();
    });
  });

  it("fails telemetry build with unknown offerings and writes no partial telemetry artifacts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-invalid-"));
    const registryPath = join(projectRoot, "registry.json");
    const inputPath = join(projectRoot, "telemetry-input.json5");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      await writeFile(inputPath, `${JSON.stringify([{ record_id: "bad", offering_id: "missing", probe_timestamp: "2026-03-12T11:20:00Z", latency_ms: 100, success: true, timeout: false }], null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["telemetry", "build", "--registry", registryPath, "--input-file", inputPath],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(1);
      expect(terminal.getStderr()).toContain("Unknown offering_id");
      await expect(readFile(join(projectRoot, "outputs", "telemetry.latest.json"), "utf8")).rejects.toThrow();
      await expect(readFile(join(projectRoot, "outputs", "telemetry.history.jsonl"), "utf8")).rejects.toThrow();
    });
  });

  it("builds fusion.telemetry_input.latest.json from Fusion-owned live probes", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-telemetry-producer-"));
    const registryPath = join(projectRoot, "registry.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify(makeRegistryArtifact(), null, 2)}\n`, "utf8");
      process.env.NVIDIA_API_KEY = "test-key";

      const exitCode = await runThinCli(
        ["telemetry-producer", "build", "--registry", registryPath, "--offering-ids", "off-a", "--timeout-ms", "50"],
        {
          fetchImpl: makeSuccessfulTelemetryFetch(),
          readOpenClawConfig: async () => ({ models: {}, agents: {} }),
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      delete process.env.NVIDIA_API_KEY;
      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "fusion.telemetry_input.latest.json"), "utf8"),
      ) as ReturnType<typeof makeTelemetryInputArtifact>;
      expect(artifact.artifact_type).toBe("fusion.telemetry_input.v1");
      expect(artifact.records).toHaveLength(1);
      expect(artifact.records[0]?.success).toBe(true);
      expect(artifact.records[0]?.timeout).toBe(false);
      expect(terminal.getStdout()).toContain("TELEMETRY PRODUCER BUILD");
    });
  });

  it("builds evaluation.artificial_analysis_evidence.latest.json from Artificial Analysis API data plus model-page facts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-aa-evidence-"));
    const registryPath = join(projectRoot, "registry.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(registryPath, `${JSON.stringify({
        ...makeRegistryArtifact(),
        models: [
          {
            id: "openai/gpt-oss-20b",
            family: "openai",
            vendor: "openai",
            display_name: "gpt-oss-20b",
            source_aliases: [],
            modalities: ["text"],
            metadata_snapshot: {},
          },
        ],
        offerings: [
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "openai/gpt-oss-20b",
            provider_specific_name: "openai/gpt-oss-20b",
            source_coverage: ["catalog:openai/gpt-oss-20b"],
            default_enabled: true,
          },
        ],
        source_map: [
          {
            source_id: "src-a",
            source_type: "catalog",
            provider_id: "nvidia",
            model_id: "openai/gpt-oss-20b",
            offering_id: "off-a",
          },
        ],
      }, null, 2)}\n`, "utf8");

      process.env.ARTIFICIAL_ANALYSIS_API_KEY = "test-aa-key";

      const fetchImpl: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url === "https://artificialanalysis.ai/api/v2/data/llms/models") {
          return new Response(JSON.stringify({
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
                intelligence_index: 24.47,
                coding_index: 18.53,
                artificial_analysis_math_index: 21.5,
                agentic_index: 27.6,
                aa_lcr: 16.2,
                multilingual_aa: {
                  en: {
                    score: 0.8,
                  },
                },
                median_output_speed: 296.42,
                price_1m_input_tokens: 0.04,
                price_1m_output_tokens: 0.15,
              },
            ],
          }), { status: 200 });
        }
        if (url === "https://artificialanalysis.ai/models/gpt-oss-20b") {
          return new Response(`
            <!DOCTYPE html>
            <html>
              <head>
                <title>gpt-oss-20B (high) - Intelligence, Performance &amp; Price Analysis</title>
                <meta name="description" content="Analysis of OpenAI's gpt-oss-20B (high) across intelligence, speed, context window &amp; more." />
                <link rel="canonical" href="https://artificialanalysis.ai/models/gpt-oss-20b" />
              </head>
              <body>
                <p class="text-gray-700">gpt-oss-20B (high) supports text input.</p>
                <p class="text-gray-700">gpt-oss-20B (high) supports text output.</p>
                <p class="text-gray-700">No, gpt-oss-20B (high) does not support image input. It can only process text.</p>
                <p class="text-gray-700">No, gpt-oss-20B (high) is not multimodal. It only supports text input.</p>
                <p class="text-gray-700">gpt-oss-20B (high) has a context window of 130k tokens.</p>
                <p class="text-gray-700">Yes, gpt-oss-20B (high) is available via API through 12 providers.</p>
              </body>
            </html>
          `, { status: 200 });
        }
        throw new Error(`Unexpected fetch URL in test: ${url}`);
      };

      const exitCode = await runThinCli(
        ["evaluation-evidence-aa", "build", "--registry", registryPath],
        {
          fetchImpl,
          readOpenClawConfig: async () => ({ models: {}, agents: {} }),
          writeOpenClawConfig: async () => undefined,
          loadOpenClawAgents: async () => [],
          loadOpenClawSessions: async () => [],
        },
        terminal.io,
      );

      delete process.env.ARTIFICIAL_ANALYSIS_API_KEY;
      expect(exitCode).toBe(0);
      const artifact = JSON.parse(
        await readFile(join(projectRoot, "outputs", "evaluation.artificial_analysis_evidence.latest.json"), "utf8"),
      ) as ArtificialAnalysisEvidenceArtifact;
      expect(artifact.artifact_type).toBe("fusion.evaluation_artificial_analysis_evidence.v1");
      expect(artifact.record_count).toBe(1);
      expect(artifact.unmapped_record_count).toBe(0);
      expect(artifact.records[0]?.api_evidence.intelligence_index).toBe(24.47);
      expect(artifact.records[0]?.page_evidence.context_window).toBe(133120);
      expect(artifact.records[0]?.support.capability_dimensions.general).toBe("explicit_signal");
      expect(terminal.getStdout()).toContain("EVALUATION EVIDENCE ARTIFICIAL ANALYSIS BUILD");
    });
  });

  it("builds promotion.latest.json from score and telemetry artifacts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-promotion-"));
    const scoresPath = join(projectRoot, "scores.json");
    const telemetryPath = join(projectRoot, "telemetry.json");
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await writeFile(scoresPath, `${JSON.stringify({
        generated_at: "2026-03-12T11:15:00Z",
        policy_version: "baseline-v1",
        evaluation_generated_at: "2026-03-12T11:10:00Z",
        workload_profiles: [],
        scores: [
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            workload_id: "general",
            score: 0.95,
            breakdown: { capability: 0.5, confidence: 0.15, provider_throughput: 0.15, compatibility_prior: 0.15 },
            policy_version: "baseline-v1",
            evidence_snapshot_id: "2026-03-12T11:10:00Z",
          },
          {
            offering_id: "off-b",
            provider_id: "nvidia",
            model_id: "nvidia/b",
            workload_id: "general",
            score: 0.68,
            breakdown: { capability: 0.35, confidence: 0.12, provider_throughput: 0.11, compatibility_prior: 0.1 },
            policy_version: "baseline-v1",
            evidence_snapshot_id: "2026-03-12T11:10:00Z",
          },
        ],
      }, null, 2)}\n`, "utf8");
      await writeFile(telemetryPath, `${JSON.stringify({
        generated_at: "2026-03-12T11:18:00Z",
        registry_generated_at: "2026-03-12T11:05:00Z",
        rollup_policy_version: "telemetry-rollup-v1",
        rollups: [
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            sample_count: 3,
            successful_sample_count: 3,
            failure_count: 0,
            timeout_count: 0,
            success_rate: 1,
            timeout_rate: 0,
            p50_latency_ms: 120,
            p95_latency_ms: 130,
            last_probe_at: "2026-03-12T11:21:00Z",
            last_successful_probe_at: "2026-03-12T11:21:00Z",
            freshness_class: "fresh",
            recent_error_classes: [],
          },
          {
            offering_id: "off-b",
            provider_id: "nvidia",
            model_id: "nvidia/b",
            sample_count: 3,
            successful_sample_count: 3,
            failure_count: 0,
            timeout_count: 0,
            success_rate: 1,
            timeout_rate: 0,
            p50_latency_ms: 180,
            p95_latency_ms: 180,
            last_probe_at: "2026-03-12T11:22:00Z",
            last_successful_probe_at: "2026-03-12T11:22:00Z",
            freshness_class: "fresh",
            recent_error_classes: [],
          },
        ],
      }, null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["promotion", "build", "--scores", scoresPath, "--telemetry", telemetryPath, "--generated-at", "2026-03-12T11:20:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "promotion.latest.json"), "utf8")) as PromotionArtifact;
      expect(saved.rows).toHaveLength(2);
      expect(saved.pool_counts.active).toBe(1);
      expect(saved.pool_counts.backup).toBe(1);
    });
  });

  it("builds routing.latest.json and audit/routing.decisions.jsonl from score, telemetry, and promotion artifacts", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-thin-cli-routing-"));
    const terminal = makeIo();

    await withProjectRoot(projectRoot, async () => {
      await mkdir(join(projectRoot, "outputs"), { recursive: true });
      await writeFile(join(projectRoot, "outputs", "models.scores.latest.json"), `${JSON.stringify({
        generated_at: "2026-03-12T11:15:00Z",
        policy_version: "baseline-v1",
        evaluation_generated_at: "2026-03-12T11:10:00Z",
        workload_profiles: [],
        scores: [
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            workload_id: "general",
            score: 0.95,
            breakdown: { capability: 0.5, confidence: 0.15, provider_throughput: 0.15, compatibility_prior: 0.15 },
            policy_version: "baseline-v1",
            evidence_snapshot_id: "2026-03-12T11:10:00Z",
          },
          {
            offering_id: "off-b",
            provider_id: "nvidia",
            model_id: "nvidia/b",
            workload_id: "general",
            score: 0.83,
            breakdown: { capability: 0.43, confidence: 0.14, provider_throughput: 0.13, compatibility_prior: 0.13 },
            policy_version: "baseline-v1",
            evidence_snapshot_id: "2026-03-12T11:10:00Z",
          },
        ],
      }, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "telemetry.latest.json"), `${JSON.stringify({
        generated_at: "2026-03-12T11:18:00Z",
        registry_generated_at: "2026-03-12T11:05:00Z",
        rollup_policy_version: "telemetry-rollup-v1",
        rollups: [
          {
            offering_id: "off-a",
            provider_id: "nvidia",
            model_id: "nvidia/a",
            sample_count: 3,
            successful_sample_count: 3,
            failure_count: 0,
            timeout_count: 0,
            success_rate: 1,
            timeout_rate: 0,
            p50_latency_ms: 120,
            p95_latency_ms: 130,
            last_probe_at: "2026-03-12T11:21:00Z",
            last_successful_probe_at: "2026-03-12T11:21:00Z",
            freshness_class: "fresh",
            recent_error_classes: [],
          },
          {
            offering_id: "off-b",
            provider_id: "nvidia",
            model_id: "nvidia/b",
            sample_count: 3,
            successful_sample_count: 3,
            failure_count: 0,
            timeout_count: 0,
            success_rate: 1,
            timeout_rate: 0,
            p50_latency_ms: 180,
            p95_latency_ms: 180,
            last_probe_at: "2026-03-12T11:22:00Z",
            last_successful_probe_at: "2026-03-12T11:22:00Z",
            freshness_class: "fresh",
            recent_error_classes: [],
          },
        ],
      }, null, 2)}\n`, "utf8");
      await writeFile(join(projectRoot, "outputs", "promotion.latest.json"), `${JSON.stringify(makePromotion(), null, 2)}\n`, "utf8");

      const exitCode = await runThinCli(
        ["routing", "build", "--generated-at", "2026-03-12T11:25:00Z"],
        undefined,
        terminal.io,
      );

      expect(exitCode).toBe(0);
      const saved = JSON.parse(await readFile(join(projectRoot, "outputs", "routing.latest.json"), "utf8")) as RoutingArtifact;
      const audit = await readFile(join(projectRoot, "audit", "routing.decisions.jsonl"), "utf8");
      expect(saved.decisions).toHaveLength(1);
      expect(audit).toContain("\"workload_id\":\"general\"");
      expect(terminal.getStdout()).toContain("ROUTING BUILD");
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
