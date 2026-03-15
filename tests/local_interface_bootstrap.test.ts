import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import {
  getBootstrapState,
  resetBootstrapStateForTests,
  runBootstrapAction,
  setBootstrapProjectRoot,
} from "../src/local-interface/bootstrap.js";

const originalProjectRoot = process.env.NVMOD_PROJECT_ROOT;

afterEach(() => {
  resetBootstrapStateForTests(originalProjectRoot);
  if (originalProjectRoot === undefined) {
    delete process.env.NVMOD_PROJECT_ROOT;
  } else {
    process.env.NVMOD_PROJECT_ROOT = originalProjectRoot;
  }
});

async function writeJson(path: string, payload: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function seedIntegrationPlanArtifacts(projectRoot: string): Promise<void> {
  await mkdir(join(projectRoot, "outputs"), { recursive: true });
  await mkdir(join(projectRoot, "inputs"), { recursive: true });
  await writeFile(join(projectRoot, "inputs", "agent-policy.sample.json5"), "{ policies: [] }\n", "utf8");
  await writeFile(join(projectRoot, "inputs", "capability-profiles.sample.json5"), "{ profiles: [] }\n", "utf8");
  await writeFile(join(projectRoot, "openclaw.json"), "{ runtime: true }\n", "utf8");

  await writeJson(join(projectRoot, "outputs", "runtime_context.latest.json"), {
    generated_at: "2026-03-14T05:00:00Z",
    observed_at: "2026-03-14T05:00:00Z",
    runtime_context_id: "openclaw:ctx-1",
    orchestrator_type: "openclaw",
    orchestrator_version: "1.0.0",
    config_path: join(projectRoot, "openclaw.json"),
    config_fingerprint: "ctx-1",
    known_agents: ["main"],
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
    capabilities: {
      provider_catalog_registration: true,
      default_model_preferences: true,
      agent_model_override: true,
      default_image_model: false,
      agent_image_override: false,
      live_session_switch: true,
    },
  });

  await writeJson(join(projectRoot, "outputs", "agent_policies.latest.json"), {
    generated_at: "2026-03-14T05:01:00Z",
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
  });

  await writeJson(join(projectRoot, "outputs", "promotion.latest.json"), {
    generated_at: "2026-03-14T05:02:00Z",
    score_generated_at: "2026-03-14T04:58:00Z",
    telemetry_generated_at: "2026-03-14T04:59:00Z",
    promotion_policy_version: "promotion-policy-v1",
    pool_counts: {
      active: 1,
      backup: 1,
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
        best_workload_id: "general",
        best_workload_score: 0.92,
        average_workload_score: 0.87,
        score_count: 6,
        freshness_class: "fresh",
        sample_count: 12,
        success_rate: 1,
        timeout_rate: 0,
      },
      {
        offering_id: "off-b",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        assigned_pool: "backup",
        allowed_actions: ["set", "set-agent", "switch"],
        reason_codes: ["meets_backup_thresholds"],
        best_workload_id: "general",
        best_workload_score: 0.72,
        average_workload_score: 0.69,
        score_count: 6,
        freshness_class: "fresh",
        sample_count: 8,
        success_rate: 1,
        timeout_rate: 0,
      },
    ],
  });

  await writeJson(join(projectRoot, "outputs", "routing.latest.json"), {
    generated_at: "2026-03-14T05:03:00Z",
    score_generated_at: "2026-03-14T04:58:00Z",
    telemetry_generated_at: "2026-03-14T04:59:00Z",
    promotion_generated_at: "2026-03-14T05:02:00Z",
    routing_policy_version: "routing-policy-v1",
    decisions: [
      {
        decision_id: "general:1",
        workload_id: "general",
        selected_offering_id: "off-a",
        selected_provider_id: "nvidia",
        selected_model_id: "nvidia/a",
        live_routing_score: 0.92,
        fallback_chain: ["off-b"],
        selected_pool: "active",
        allowed_actions: ["set", "set-agent", "switch"],
        reason_codes: ["selected_with_backup_fallbacks"],
        freshness_summary: {
          selected_offering: "fresh",
          fallback_chain: {
            "off-b": "fresh",
          },
        },
        score_summary: {
          workload_score: 0.92,
          best_workload_score: 0.92,
          average_workload_score: 0.87,
        },
        created_at: "2026-03-14T05:03:00Z",
      },
    ],
  });
}

describe("local-interface bootstrap", () => {
  it("reports blocked actions when prerequisites are missing", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "fusion-bootstrap-blocked-"));
    await mkdir(join(projectRoot, "outputs"), { recursive: true });

    await setBootstrapProjectRoot(projectRoot);
    const state = await getBootstrapState();
    const integrationPlan = state.actions.find((action) => action.id === "integration-plan");

    expect(state.rootValid).toBe(true);
    expect(integrationPlan?.status).toBe("blocked");
    expect(integrationPlan?.blockedReason).toContain("runtime-context");
  });

  it("auto-fills safely derivable bootstrap input paths for the selected root", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "fusion-bootstrap-autofill-"));
    await seedIntegrationPlanArtifacts(projectRoot);

    await setBootstrapProjectRoot(projectRoot);
    const state = await getBootstrapState();
    const runtimeAction = state.actions.find((action) => action.id === "runtime-context-snapshot");
    const policyAction = state.actions.find((action) => action.id === "agent-policy-build");
    const profilesAction = state.actions.find((action) => action.id === "model-definitions-build");

    expect(runtimeAction?.requiredInputs.find((input) => input.id === "configPath")?.suggestedValue).toBe(
      join(projectRoot, "openclaw.json"),
    );
    expect(policyAction?.requiredInputs.find((input) => input.id === "policyFile")?.suggestedValue).toBe(
      join(projectRoot, "inputs", "agent-policy.sample.json5"),
    );
    expect(profilesAction?.requiredInputs.find((input) => input.id === "profilesFile")?.suggestedValue).toBe(
      join(projectRoot, "inputs", "capability-profiles.sample.json5"),
    );
  });

  it("selects an existing root and runs an allowlisted integration-plan action", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "fusion-bootstrap-run-"));
    await seedIntegrationPlanArtifacts(projectRoot);

    await setBootstrapProjectRoot(projectRoot);
    const result = await runBootstrapAction("integration-plan", {});
    const statusPath = join(projectRoot, "outputs", "status.latest.json");
    const statusRaw = await readFile(statusPath, "utf8");

    expect(result.action.succeeded).toBe(true);
    expect(result.action.exitCode).toBe(0);
    expect(result.action.argv).toEqual(["integration", "plan"]);
    expect(result.bootstrap.recentExecutions[0]?.actionId).toBe("integration-plan");
    expect(statusRaw).toContain("\"runtime_context_id\": \"openclaw:ctx-1\"");
  });

  it("rejects selecting a missing project root", async () => {
    await expect(setBootstrapProjectRoot("/definitely/not/a/real/fusion/root")).rejects.toThrow();
  });
});
