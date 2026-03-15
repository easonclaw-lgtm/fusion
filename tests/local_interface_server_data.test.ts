import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import {
  readArtifactDetail,
  readArtifactsInventory,
  readOverviewResponse,
} from "../src/local-interface/shared/server-data.js";

const originalProjectRoot = process.env.NVMOD_PROJECT_ROOT;

afterEach(() => {
  if (originalProjectRoot === undefined) {
    delete process.env.NVMOD_PROJECT_ROOT;
    return;
  }
  process.env.NVMOD_PROJECT_ROOT = originalProjectRoot;
});

async function writeJson(path: string, payload: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

describe("local-interface server data", () => {
  it("lists known artifacts with role labels and missing handling", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "fusion-local-interface-inventory-"));
    process.env.NVMOD_PROJECT_ROOT = projectRoot;

    await mkdir(join(projectRoot, "outputs"), { recursive: true });
    await writeJson(join(projectRoot, "outputs", "runtime_context.latest.json"), {
      generated_at: "2026-03-14T05:00:00Z",
      observed_at: "2026-03-14T05:00:00Z",
      runtime_context_id: "openclaw:test-context",
      orchestrator_type: "openclaw",
      orchestrator_version: "1.0.0",
      config_path: "/tmp/openclaw.json",
      config_fingerprint: "abc123",
      known_agents: ["main"],
      registered_model_ids: ["nvidia/a"],
      default_bindings: {
        primary: "nvidia/a",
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
        default_image_model: false,
        agent_image_override: false,
        live_session_switch: true,
      },
    });

    const artifacts = await readArtifactsInventory();
    const runtimeContext = artifacts.find((artifact) => artifact.id === "runtime-context");
    const status = artifacts.find((artifact) => artifact.id === "status");
    const promotion = artifacts.find((artifact) => artifact.id === "promotion");

    expect(runtimeContext?.present).toBe(true);
    expect(runtimeContext?.role).toBe("canonical");
    expect(runtimeContext?.identity).toBe("openclaw:test-context");
    expect(status?.role).toBe("derived/operator-facing");
    expect(status?.present).toBe(false);
    expect(status?.freshness).toBe("missing");
    expect(promotion?.present).toBe(false);
  });

  it("builds overview and detail responses from the fixed read-only artifact surface", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "fusion-local-interface-overview-"));
    process.env.NVMOD_PROJECT_ROOT = projectRoot;

    await mkdir(join(projectRoot, "outputs"), { recursive: true });
    await mkdir(join(projectRoot, "audit"), { recursive: true });

    await writeJson(join(projectRoot, "outputs", "models.evaluation.latest.json"), {
      generated_at: "2026-03-14T04:58:00Z",
      registry_generated_at: "2026-03-14T04:50:00Z",
      evaluations: [
        {
          offering_id: "off-a",
          provider_id: "nvidia",
          model_id: "nvidia/a",
          capability_features: {
            general: 0.92,
            coding: 0.88,
          },
          workload_coverage: {
            supported_workload_ids: ["general", "coding"],
            unknown_workload_ids: ["agentic_tools", "math_reasoning", "multilingual", "long_context"],
          },
          confidence: 0.91,
          provider_throughput_profile: {
            rpm_ceiling: null,
            tpm_ceiling: null,
            concurrency_ceiling: null,
            burst_score: null,
            normalized_score: 0.5,
          },
          compatibility_prior: 0.89,
          evidence: {
            source_ids: [],
            benchmark_families: [],
          },
        },
      ],
    });

    await writeJson(join(projectRoot, "outputs", "promotion.latest.json"), {
      generated_at: "2026-03-14T05:00:30Z",
      score_generated_at: "2026-03-14T04:59:00Z",
      telemetry_generated_at: "2026-03-14T05:00:00Z",
      promotion_policy_version: "promotion-v1",
      pool_counts: {
        active: 1,
        backup: 0,
        candidate: 0,
        quarantine: 0,
      },
      rows: [
        {
          offering_id: "off-a",
          provider_id: "nvidia",
          model_id: "nvidia/a",
          assigned_pool: "active",
          allowed_actions: ["set", "set-agent", "switch"],
          reason_codes: ["meets_active_thresholds"],
          workload_coverage: {
            supported_workload_ids: ["general", "coding"],
            unknown_workload_ids: ["agentic_tools", "math_reasoning", "multilingual", "long_context"],
          },
          best_workload_id: "general",
          best_workload_score: 0.92,
          average_workload_score: 0.9,
          score_count: 2,
          freshness_class: "fresh",
          sample_count: 10,
          success_rate: 1,
          timeout_rate: 0,
        },
      ],
    });

    await writeJson(join(projectRoot, "outputs", "routing.latest.json"), {
      generated_at: "2026-03-14T05:00:45Z",
      score_generated_at: "2026-03-14T04:59:00Z",
      telemetry_generated_at: "2026-03-14T05:00:00Z",
      promotion_generated_at: "2026-03-14T05:00:30Z",
      routing_policy_version: "routing-v1",
      decisions: [
        {
          decision_id: "coding:none",
          workload_id: "coding",
          selected_offering_id: null,
          selected_provider_id: null,
          selected_model_id: null,
          live_routing_score: null,
          fallback_chain: [],
          selected_pool: null,
          allowed_actions: [],
          reason_codes: ["no_active_offering_available", "no_scored_active_offering_for_workload"],
          coverage_summary: {
            active_legal_offering_count: 1,
            active_scored_offering_count: 0,
            backup_legal_offering_count: 0,
            backup_scored_offering_count: 0,
          },
          freshness_summary: {
            selected_offering: null,
            fallback_chain: {},
          },
          score_summary: {
            workload_score: null,
            best_workload_score: null,
            average_workload_score: null,
          },
          created_at: "2026-03-14T05:00:45Z",
        },
      ],
    });

    await writeJson(join(projectRoot, "outputs", "runtime_context.latest.json"), {
      generated_at: "2026-03-14T05:00:00Z",
      observed_at: "2026-03-14T05:00:00Z",
      runtime_context_id: "openclaw:test-context",
      orchestrator_type: "openclaw",
      orchestrator_version: "1.0.0",
      config_path: "/tmp/openclaw.json",
      config_fingerprint: "abc123",
      known_agents: ["main"],
      registered_model_ids: ["nvidia/a", "nvidia/b"],
      default_bindings: {
        primary: "nvidia/a",
        fallbacks: ["nvidia/b"],
        image_primary: null,
        image_fallbacks: [],
      },
      agent_bindings: [],
      active_sessions: [],
      capabilities: {
        provider_catalog_registration: true,
        default_model_preferences: true,
        agent_model_override: true,
        default_image_model: false,
        agent_image_override: false,
        live_session_switch: true,
      },
    });

    await writeJson(join(projectRoot, "outputs", "status.latest.json"), {
      generated_at: "2026-03-14T05:01:00Z",
      runtime_context_id: "openclaw:test-context",
      orchestrator_type: "openclaw",
      integration_policy_version: "runtime-integration-v1",
      agent_policy_version: "agent-policy-v1",
      promotion_generated_at: "2026-03-14T04:59:00Z",
      routing_generated_at: "2026-03-14T04:59:30Z",
      registration: {
        current_model_ids: ["nvidia/a"],
        desired_model_ids: ["nvidia/a", "nvidia/b"],
        to_register: ["nvidia/b"],
        to_unregister: [],
      },
      defaults: {
        workload_profile: "general",
        current: {
          primary: "nvidia/a",
          fallbacks: [],
          image_primary: null,
          image_fallbacks: [],
        },
        desired: {
          primary: "nvidia/a",
          fallbacks: ["nvidia/b"],
          image_primary: null,
          image_fallbacks: [],
        },
        in_sync: false,
        policy_advisories: [],
      },
      agents: [],
      sessions: [],
      summary: {
        known_agent_count: 1,
        active_session_count: 0,
        integration_action_count: 1,
        switch_action_count: 0,
      },
    });

    await writeJson(join(projectRoot, "outputs", "ai.discovery_advisories.latest.json"), {
      generated_at: "2026-03-14T05:02:00Z",
      advisory_run_id: "ai-discovery:test",
      advisory_policy_version: "ai-discovery-advisory-v1",
      advisory_type: "nvidia_discovery_semantic_review",
      run_status: "completed",
      runtime_mode: "local_text_json",
      input_summary: {
        input_mode: "snapshot_file",
        source_url: null,
        selection_policy: "flagged_rows_only",
        requested_row_count: 2,
        selected_row_count: 1,
        advised_row_count: 1,
        skipped_row_count: 0,
        failed_row_count: 0,
      },
      advisory_backend: {
        advisory_backend_provider: "fake",
        advisory_backend_model_id: "fake-model",
        advisory_backend_version: "fake-ai-discovery-advisory-v1",
        tool_calling_enabled: false,
      },
      rows: [],
      summary: {
        row_count: 1,
        advised_count: 1,
        skipped_count: 0,
        failed_count: 0,
        disagreement_count: 1,
        high_confidence_disagreement_count: 0,
      },
    });

    await writeFile(
      join(projectRoot, "audit", "integration.changes.jsonl"),
      `${JSON.stringify({
        action_id: "integration:1",
        action_type: "register_model",
        target_id: "nvidia/b",
        before: null,
        after: { id: "nvidia/b" },
        reason_codes: ["promotion_legal_registration_required"],
        created_at: "2026-03-14T05:03:00Z",
      })}\n`,
      "utf8",
    );

    await writeFile(
      join(projectRoot, "audit", "switch.changes.jsonl"),
      `${JSON.stringify({
        action_id: "switch:1",
        agent_id: "main",
        session_id: "s1",
        session_key: "main:s1",
        from_model_id: "nvidia/a",
        to_model_id: "nvidia/b",
        reason_codes: ["session_differs_from_desired_primary"],
        created_at: "2026-03-14T05:04:00Z",
      })}\n`,
      "utf8",
    );

    const overview = await readOverviewResponse();
    const detail = await readArtifactDetail("status");
    const artifacts = await readArtifactsInventory();
    const evaluation = artifacts.find((artifact) => artifact.id === "evaluation");
    const promotion = artifacts.find((artifact) => artifact.id === "promotion");
    const routing = artifacts.find((artifact) => artifact.id === "routing");

    expect(overview.currentRuntimeContextId).toBe("openclaw:test-context");
    expect(overview.latestStatus?.integrationActionCount).toBe(1);
    expect(overview.recentAudits.integrationCount).toBe(1);
    expect(overview.recentAudits.switchCount).toBe(1);
    expect(overview.advisory.present).toBe(true);
    expect(evaluation?.summary).toBe("1 evaluation rows, 2 supported workload entries");
    expect(promotion?.summary).toBe("1 active, 0 backup, 0 candidate, 1 partial");
    expect(routing?.summary).toBe("1 routing decisions, 1 no-selection");
    expect(detail.artifact.role).toBe("derived/operator-facing");
    expect(detail.raw).toBeTruthy();
  });
});
