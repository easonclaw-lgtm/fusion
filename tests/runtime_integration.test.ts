import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentPolicyArtifact } from "../src/agent-policy/index.js";
import type { PromotionArtifact } from "../src/promotion/index.js";
import type { RoutingArtifact } from "../src/routing/index.js";
import type { RuntimeContextArtifact } from "../src/runtime-context/index.js";
import type { OpenClawModelDefinitionsArtifact } from "../src/model-definitions/index.js";
import {
  appendIntegrationChangeLog,
  appendSwitchChangeLog,
  applyRuntimeIntegrationPlan,
  buildRuntimeIntegrationPlan,
  writeStatusArtifact,
} from "../src/runtime-integration/index.js";
import type { OpenClawConfigDocument } from "../src/orchestrators/openclaw/config_updater.js";
import type { OpenClawModelDefinition } from "../src/orchestrators/openclaw/renderer.js";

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

function makeRuntimeContext(params?: Partial<RuntimeContextArtifact>): RuntimeContextArtifact {
  return {
    generated_at: "2026-03-12T11:00:00Z",
    observed_at: "2026-03-12T11:00:00Z",
    runtime_context_id: "openclaw:ctx-1",
    orchestrator_type: "openclaw",
    orchestrator_version: "0.9.0",
    config_path: "/Users/eason/.openclaw/openclaw.json",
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
        active_sessions: [
          {
            agent_id: "main",
            session_id: "1",
            session_key: "main:1",
            current_model: "nvidia/a",
            model_provider: "nvidia",
          },
        ],
      },
    ],
    active_sessions: [
      {
        agent_id: "main",
        session_id: "1",
        session_key: "main:1",
        current_model: "nvidia/a",
        model_provider: "nvidia",
      },
    ],
    capabilities: {
      provider_catalog_registration: true,
      default_model_preferences: true,
      agent_model_override: true,
      default_image_model: true,
      agent_image_override: false,
      live_session_switch: true,
    },
    ...params,
  };
}

function makeAgentPolicies(params?: Partial<AgentPolicyArtifact>): AgentPolicyArtifact {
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
    ...params,
  };
}

function makePromotion(params?: Partial<PromotionArtifact>): PromotionArtifact {
  return {
    generated_at: "2026-03-12T11:20:00Z",
    score_generated_at: "2026-03-12T11:15:00Z",
    telemetry_generated_at: "2026-03-12T11:18:00Z",
    promotion_policy_version: "promotion-v1",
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
        best_workload_score: 0.95,
        average_workload_score: 0.9,
        score_count: 2,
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
        score_count: 2,
        freshness_class: "fresh",
        sample_count: 3,
        success_rate: 1,
        timeout_rate: 0,
      },
    ],
    ...params,
  };
}

function makeRouting(params?: Partial<RoutingArtifact>): RoutingArtifact {
  return {
    generated_at: "2026-03-12T11:25:00Z",
    score_generated_at: "2026-03-12T11:15:00Z",
    telemetry_generated_at: "2026-03-12T11:18:00Z",
    promotion_generated_at: "2026-03-12T11:20:00Z",
    routing_policy_version: "routing-v1",
    decisions: [
      {
        decision_id: "general-decision",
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
    ...params,
  };
}

function makeModelDefinition(id: string): OpenClawModelDefinition {
  return {
    id,
    name: id,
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
      definition: makeModelDefinition(id),
    })),
    summary: {
      model_count: ids.length,
      provider_counts: {
        nvidia: ids.length,
      },
    },
  };
}

describe("runtime-integration", () => {
  it("builds a no-op reconciliation plan when runtime state already matches intent", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    expect(plan.status.registration).toEqual({
      current_model_ids: ["nvidia/a", "nvidia/b"],
      desired_model_ids: ["nvidia/a", "nvidia/b"],
      to_register: [],
      to_unregister: [],
    });
    expect(plan.integration_actions).toEqual([]);
    expect(plan.switch_actions).toEqual([]);
    expect(plan.status.defaults.in_sync).toBe(true);
    expect(plan.status.agents[0]?.in_sync).toBe(true);
    expect(plan.status.sessions[0]?.requires_switch).toBe(false);
    expect(plan.status).not.toHaveProperty("decisions");
    expect(plan.status).not.toHaveProperty("rows");
  });

  it("builds the same plan regardless of input order", () => {
    const forward = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        known_agents: ["coco", "main"],
        agent_bindings: [
          {
            agent_id: "coco",
            model: { primary: "nvidia/a", fallbacks: [] },
            image_model: { primary: null, fallbacks: [] },
            active_sessions: [],
          },
          ...makeRuntimeContext().agent_bindings,
        ],
      }),
      agentPolicies: makeAgentPolicies({
        policies: [
          {
            agent_policy_id: "coco-policy",
            agent_id: "coco",
            workload_profile: "general" as const,
            preference_mode: "balanced" as const,
            allowed_providers: [],
            image_requirement: "allow" as const,
            fallback_policy: {
              allow_backup: true,
              max_fallbacks: 1,
              pinned_primary: null,
              pinned_fallbacks: [],
            },
            switching_aggressiveness: "balanced" as const,
            inherited_fields: [],
            known_to_runtime_context: true,
          },
          ...makeAgentPolicies().policies,
        ],
      }),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    const reversed = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        known_agents: ["main", "coco"],
        agent_bindings: [
          ...makeRuntimeContext().agent_bindings,
          {
            agent_id: "coco",
            model: { primary: "nvidia/a", fallbacks: [] },
            image_model: { primary: null, fallbacks: [] },
            active_sessions: [],
          },
        ],
      }),
      agentPolicies: makeAgentPolicies({
        policies: [
          ...makeAgentPolicies().policies,
          {
            agent_policy_id: "coco-policy",
            agent_id: "coco",
            workload_profile: "general" as const,
            preference_mode: "balanced" as const,
            allowed_providers: [],
            image_requirement: "allow" as const,
            fallback_policy: {
              allow_backup: true,
              max_fallbacks: 1,
              pinned_primary: null,
              pinned_fallbacks: [],
            },
            switching_aggressiveness: "balanced" as const,
            inherited_fields: [],
            known_to_runtime_context: true,
          },
        ].reverse(),
      }),
      promotion: {
        ...makePromotion(),
        rows: [...makePromotion().rows].reverse(),
      },
      routing: makeRouting(),
    });

    expect(reversed).toEqual(forward);
  });

  it("plans minimal registration, binding, and session switch changes", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        registered_model_ids: ["nvidia/a", "nvidia/candidate"],
        default_bindings: {
          primary: "nvidia/candidate",
          fallbacks: [],
          image_primary: null,
          image_fallbacks: [],
        },
        agent_bindings: [
          {
            agent_id: "main",
            model: {
              primary: "nvidia/candidate",
              fallbacks: [],
            },
            image_model: {
              primary: null,
              fallbacks: [],
            },
            active_sessions: [
              {
                agent_id: "main",
                session_id: "1",
                session_key: "main:1",
                current_model: "nvidia/candidate",
                model_provider: "nvidia",
              },
            ],
          },
        ],
        active_sessions: [
          {
            agent_id: "main",
            session_id: "1",
            session_key: "main:1",
            current_model: "nvidia/candidate",
            model_provider: "nvidia",
          },
        ],
      }),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion({
        pool_counts: { active: 1, backup: 1, candidate: 1, quarantine: 0 },
        rows: [
          ...makePromotion().rows,
          {
            offering_id: "off-candidate",
            provider_id: "nvidia",
            model_id: "nvidia/candidate",
            assigned_pool: "candidate",
            allowed_actions: [],
            reason_codes: ["missing_telemetry"],
            best_workload_id: "general",
            best_workload_score: 0.5,
            average_workload_score: 0.4,
            score_count: 1,
            freshness_class: null,
            sample_count: null,
            success_rate: null,
            timeout_rate: null,
          },
        ],
      }),
      routing: makeRouting(),
    });

    expect(plan.status.registration.to_register).toEqual(["nvidia/b"]);
    expect(plan.status.registration.to_unregister).toEqual(["nvidia/candidate"]);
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
    expect(plan.switch_actions).toEqual([
      {
        action_id: "2026-03-12T11:30:00Z:switch:main:1",
        agent_id: "main",
        session_id: "1",
        session_key: "main:1",
        from_model_id: "nvidia/candidate",
        to_model_id: "nvidia/a",
        reason_codes: ["session_differs_from_desired_primary"],
        created_at: "2026-03-12T11:30:00Z",
      },
    ]);
    expect(plan.integration_actions.map((action) => action.action_type)).toEqual([
      "register_model",
      "unregister_model",
      "update_agent_model_binding",
      "update_default_model_binding",
    ]);
  });

  it("filters desired bindings by provider constraints and backup posture", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        registered_model_ids: ["openrouter/a", "nvidia/c", "nvidia/b"],
        default_bindings: {
          primary: "openrouter/a",
          fallbacks: ["nvidia/b"],
          image_primary: null,
          image_fallbacks: [],
        },
      }),
      agentPolicies: makeAgentPolicies({
        default_policy: {
          ...makeAgentPolicies().default_policy,
          allowed_providers: ["nvidia"],
          fallback_policy: {
            allow_backup: false,
            max_fallbacks: 2,
            pinned_primary: null,
            pinned_fallbacks: [],
          },
        },
        policies: [
          {
            ...makeAgentPolicies().policies[0]!,
            allowed_providers: ["nvidia"],
            fallback_policy: {
              allow_backup: false,
              max_fallbacks: 2,
              pinned_primary: null,
              pinned_fallbacks: [],
            },
          },
        ],
      }),
      promotion: makePromotion({
        pool_counts: { active: 2, backup: 1, candidate: 0, quarantine: 0 },
        rows: [
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-openrouter",
            provider_id: "openrouter",
            model_id: "openrouter/a",
          },
          {
            ...makePromotion().rows[1]!,
            offering_id: "off-backup",
            provider_id: "nvidia",
            model_id: "nvidia/b",
          },
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-active-nvidia",
            provider_id: "nvidia",
            model_id: "nvidia/c",
          },
        ],
      }),
      routing: makeRouting({
        decisions: [
          {
            ...makeRouting().decisions[0]!,
            selected_offering_id: "off-openrouter",
            selected_provider_id: "openrouter",
            selected_model_id: "openrouter/a",
            fallback_chain: ["off-active-nvidia", "off-backup"],
            freshness_summary: {
              selected_offering: "fresh",
              fallback_chain: {
                "off-active-nvidia": "fresh",
                "off-backup": "fresh",
              },
            },
          },
        ],
      }),
    });

    expect(plan.status.defaults.desired.primary).toBe("nvidia/c");
    expect(plan.status.defaults.desired.fallbacks).toEqual([]);
    expect(plan.status.agents[0]?.desired).toEqual({
      primary: "nvidia/c",
      fallbacks: [],
    });
  });

  it("preserves surviving routed candidate order instead of re-ranking locally", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        registered_model_ids: ["nvidia/a", "nvidia/b", "nvidia/c"],
        default_bindings: {
          primary: "nvidia/a",
          fallbacks: [],
          image_primary: null,
          image_fallbacks: [],
        },
      }),
      agentPolicies: makeAgentPolicies({
        default_policy: {
          ...makeAgentPolicies().default_policy,
          allowed_providers: ["nvidia"],
          fallback_policy: {
            allow_backup: true,
            max_fallbacks: 2,
            pinned_primary: null,
            pinned_fallbacks: [],
          },
        },
        policies: [
          {
            ...makeAgentPolicies().policies[0]!,
            allowed_providers: ["nvidia"],
            fallback_policy: {
              allow_backup: true,
              max_fallbacks: 2,
              pinned_primary: null,
              pinned_fallbacks: [],
            },
          },
        ],
      }),
      promotion: makePromotion({
        pool_counts: { active: 3, backup: 0, candidate: 0, quarantine: 0 },
        rows: [
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-openrouter",
            provider_id: "openrouter",
            model_id: "openrouter/a",
          },
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-nvidia-b",
            provider_id: "nvidia",
            model_id: "nvidia/b",
            best_workload_score: 0.7,
            average_workload_score: 0.65,
          },
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-nvidia-c",
            provider_id: "nvidia",
            model_id: "nvidia/c",
            best_workload_score: 0.99,
            average_workload_score: 0.98,
          },
        ],
      }),
      routing: makeRouting({
        decisions: [
          {
            ...makeRouting().decisions[0]!,
            selected_offering_id: "off-openrouter",
            selected_provider_id: "openrouter",
            selected_model_id: "openrouter/a",
            fallback_chain: ["off-nvidia-b", "off-nvidia-c"],
            freshness_summary: {
              selected_offering: "fresh",
              fallback_chain: {
                "off-nvidia-b": "fresh",
                "off-nvidia-c": "fresh",
              },
            },
          },
        ],
      }),
    });

    expect(plan.status.defaults.desired).toEqual({
      primary: "nvidia/b",
      fallbacks: ["nvidia/c"],
      image_primary: null,
      image_fallbacks: [],
    });
    expect(plan.status.agents[0]?.desired).toEqual({
      primary: "nvidia/b",
      fallbacks: ["nvidia/c"],
    });
  });

  it("rejects agent policy artifacts whose runtime_context_id does not match runtime context", () => {
    expect(() =>
      buildRuntimeIntegrationPlan({
        generatedAt: "2026-03-12T11:30:00Z",
        runtimeContext: makeRuntimeContext({
          runtime_context_id: "openclaw:ctx-runtime",
        }),
        agentPolicies: makeAgentPolicies({
          runtime_context_id: "openclaw:ctx-policy",
        }),
        promotion: makePromotion(),
        routing: makeRouting(),
      }),
    ).toThrow(/Agent Policy runtime_context_id must match Runtime Context runtime_context_id/);
  });

  it("rejects duplicate promotion rows by offering_id and model_id", () => {
    expect(() =>
      buildRuntimeIntegrationPlan({
        generatedAt: "2026-03-12T11:30:00Z",
        runtimeContext: makeRuntimeContext(),
        agentPolicies: makeAgentPolicies(),
        promotion: makePromotion({
          rows: [
            ...makePromotion().rows,
            {
              ...makePromotion().rows[0]!,
              offering_id: "off-a",
              model_id: "nvidia/c",
            },
          ],
        }),
        routing: makeRouting(),
      }),
    ).toThrow(/Duplicate promotion rows are not allowed: off-a/);

    expect(() =>
      buildRuntimeIntegrationPlan({
        generatedAt: "2026-03-12T11:30:00Z",
        runtimeContext: makeRuntimeContext(),
        agentPolicies: makeAgentPolicies(),
        promotion: makePromotion({
          rows: [
            ...makePromotion().rows,
            {
              ...makePromotion().rows[0]!,
              offering_id: "off-c",
              model_id: "nvidia/a",
            },
          ],
        }),
        routing: makeRouting({
          decisions: [
            {
              ...makeRouting().decisions[0]!,
              fallback_chain: ["off-b", "off-c"],
              freshness_summary: {
                selected_offering: "fresh",
                fallback_chain: {
                  "off-b": "fresh",
                  "off-c": "fresh",
                },
              },
            },
          ],
        }),
      }),
    ).toThrow(/Duplicate promotion model_id values are not allowed for Runtime Integration: nvidia\/a/);
  });

  it("rejects duplicate routing decisions for the same workload_id", () => {
    expect(() =>
      buildRuntimeIntegrationPlan({
        generatedAt: "2026-03-12T11:30:00Z",
        runtimeContext: makeRuntimeContext(),
        agentPolicies: makeAgentPolicies(),
        promotion: makePromotion(),
        routing: makeRouting({
          decisions: [
            ...makeRouting().decisions,
            {
              ...makeRouting().decisions[0]!,
              decision_id: "general-duplicate",
            },
          ],
        }),
      }),
    ).toThrow(/Duplicate routing decisions are not allowed: general/);
  });

  it("honors legal pinned models and ignores illegal or provider-disallowed pinned models", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        registered_model_ids: ["nvidia/a", "nvidia/b", "nvidia/c"],
      }),
      agentPolicies: makeAgentPolicies({
        default_policy: {
          ...makeAgentPolicies().default_policy,
          allowed_providers: ["nvidia"],
          fallback_policy: {
            allow_backup: true,
            max_fallbacks: 2,
            pinned_primary: "nvidia/b",
            pinned_fallbacks: ["nvidia/candidate", "nvidia/c", "nvidia/c", "openrouter/a"],
          },
        },
        policies: [
          {
            ...makeAgentPolicies().policies[0]!,
            allowed_providers: ["nvidia"],
            fallback_policy: {
              allow_backup: true,
              max_fallbacks: 2,
              pinned_primary: "nvidia/b",
              pinned_fallbacks: ["nvidia/candidate", "nvidia/c", "nvidia/c", "openrouter/a"],
            },
          },
        ],
      }),
      promotion: makePromotion({
        pool_counts: { active: 2, backup: 1, candidate: 2, quarantine: 0 },
        rows: [
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-openrouter",
            provider_id: "openrouter",
            model_id: "openrouter/a",
          },
          {
            ...makePromotion().rows[1]!,
            offering_id: "off-pinned-primary",
            provider_id: "nvidia",
            model_id: "nvidia/b",
          },
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-legal-fallback",
            provider_id: "nvidia",
            model_id: "nvidia/c",
          },
          {
            ...makePromotion().rows[0]!,
            offering_id: "off-illegal-candidate",
            provider_id: "nvidia",
            model_id: "nvidia/candidate",
            assigned_pool: "candidate",
            allowed_actions: [],
          },
        ],
      }),
      routing: makeRouting({
        decisions: [
          {
            ...makeRouting().decisions[0]!,
            selected_offering_id: "off-openrouter",
            selected_provider_id: "openrouter",
            selected_model_id: "openrouter/a",
            fallback_chain: ["off-pinned-primary", "off-legal-fallback", "off-illegal-candidate"],
            freshness_summary: {
              selected_offering: "fresh",
              fallback_chain: {
                "off-pinned-primary": "fresh",
                "off-legal-fallback": "fresh",
                "off-illegal-candidate": "fresh",
              },
            },
          },
        ],
      }),
    });

    expect(plan.status.defaults.desired).toEqual({
      primary: "nvidia/b",
      fallbacks: ["nvidia/c"],
      image_primary: null,
      image_fallbacks: [],
    });
    expect(plan.status.agents[0]?.desired).toEqual({
      primary: "nvidia/b",
      fallbacks: ["nvidia/c"],
    });
  });

  it("keeps non-executed policy fields advisory-only during binding resolution", () => {
    const baselinePlan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    const advisoryPlan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(),
      agentPolicies: makeAgentPolicies({
        default_policy: {
          ...makeAgentPolicies().default_policy,
          preference_mode: "speed_first" as const,
          image_requirement: "require" as const,
          switching_aggressiveness: "aggressive" as const,
        },
        policies: [
          {
            ...makeAgentPolicies().policies[0]!,
            preference_mode: "speed_first" as const,
            image_requirement: "require" as const,
            switching_aggressiveness: "aggressive" as const,
          },
        ],
      }),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    expect(advisoryPlan.status.defaults.desired).toEqual(baselinePlan.status.defaults.desired);
    expect(advisoryPlan.status.agents[0]?.desired).toEqual(baselinePlan.status.agents[0]?.desired);
    expect(advisoryPlan.status.defaults.policy_advisories).toEqual([
      "image_requirement_not_applied",
      "preference_mode_not_applied",
      "switching_aggressiveness_not_applied",
    ]);
    expect(advisoryPlan.status.agents[0]?.policy_advisories).toEqual([
      "image_requirement_not_applied",
      "preference_mode_not_applied",
      "switching_aggressiveness_not_applied",
    ]);
  });

  it("applies supported config changes when the model-definition artifact is available", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
        registered_model_ids: ["nvidia/a", "nvidia/candidate"],
        default_bindings: {
          primary: "nvidia/candidate",
          fallbacks: [],
          image_primary: null,
          image_fallbacks: [],
        },
        agent_bindings: [
          {
            agent_id: "main",
            model: {
              primary: "nvidia/candidate",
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
      }),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion({
        pool_counts: { active: 1, backup: 1, candidate: 1, quarantine: 0 },
        rows: [
          ...makePromotion().rows,
          {
            offering_id: "off-candidate",
            provider_id: "nvidia",
            model_id: "nvidia/candidate",
            assigned_pool: "candidate",
            allowed_actions: [],
            reason_codes: ["missing_telemetry"],
            best_workload_id: "general",
            best_workload_score: 0.5,
            average_workload_score: 0.4,
            score_count: 1,
            freshness_class: null,
            sample_count: null,
            success_rate: null,
            timeout_rate: null,
          },
        ],
      }),
      routing: makeRouting(),
    });

    const currentConfig: OpenClawConfigDocument = {
      models: {
        providers: {
          nvidia: {
            models: [makeModelDefinition("nvidia/a"), makeModelDefinition("nvidia/candidate")],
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

    const applied = applyRuntimeIntegrationPlan({
      config: currentConfig,
      plan,
      modelDefinitionsArtifact: makeModelDefinitionsArtifact(["nvidia/b"]),
    });

    expect(applied.skipped_integration_actions).toEqual([]);
    expect(((applied.config.models?.providers?.nvidia as { models: Array<{ id: string }> }).models).map((model) => model.id)).toEqual([
      "nvidia/a",
      "nvidia/b",
    ]);
    expect(applied.config.agents?.defaults?.model).toEqual({
      primary: "nvidia/a",
      fallbacks: ["nvidia/b"],
    });
    expect(applied.config.agents?.list?.[0]?.model).toEqual({
      primary: "nvidia/a",
      fallbacks: ["nvidia/b"],
    });
  });

  it("skips registration-dependent config actions when model definitions are unavailable", () => {
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext({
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
      }),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    const applied = applyRuntimeIntegrationPlan({
      config: {
        models: {
          providers: {
            nvidia: {
              models: [makeModelDefinition("nvidia/a")],
            },
          },
        },
        agents: {
          defaults: { model: "nvidia/a" },
          list: [{ id: "main", model: "nvidia/a" }],
        },
      },
      plan,
    });

    expect(applied.applied_integration_actions).toEqual([]);
    expect(applied.skipped_integration_actions.map((action) => action.action_type)).toEqual([
      "update_agent_model_binding",
      "update_default_model_binding",
      "register_model",
    ]);
  });

  it("persists status and audit logs under outputs and audit", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-runtime-integration-"));
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    await withProjectRoot(projectRoot, async () => {
      const statusPath = await writeStatusArtifact(plan.status);
      const integrationLogPath = await appendIntegrationChangeLog(plan);
      const switchLogPath = await appendSwitchChangeLog(plan);

      expect(statusPath).toBe(join(projectRoot, "outputs", "status.latest.json"));
      expect(integrationLogPath).toBe(join(projectRoot, "audit", "integration.changes.jsonl"));
      expect(switchLogPath).toBe(join(projectRoot, "audit", "switch.changes.jsonl"));

      const statusRaw = await readFile(statusPath, "utf8");
      expect(JSON.parse(statusRaw)).toEqual(plan.status);
      expect(await readFile(integrationLogPath, "utf8").catch(() => "")).toBe("");
      expect(await readFile(switchLogPath, "utf8").catch(() => "")).toBe("");
    });
  });

  it("writes operator-facing status without exposing upstream routing or promotion artifacts as status authority", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-runtime-status-boundary-"));
    const plan = buildRuntimeIntegrationPlan({
      generatedAt: "2026-03-12T11:30:00Z",
      runtimeContext: makeRuntimeContext(),
      agentPolicies: makeAgentPolicies(),
      promotion: makePromotion(),
      routing: makeRouting(),
    });

    await withProjectRoot(projectRoot, async () => {
      const statusPath = await writeStatusArtifact(plan.status);
      const status = JSON.parse(await readFile(statusPath, "utf8")) as Record<string, unknown>;

      expect(status).not.toHaveProperty("routing");
      expect(status).not.toHaveProperty("promotion");
      expect(status).not.toHaveProperty("runtime_context");
      expect(status).not.toHaveProperty("agent_policies");
      expect(status).toHaveProperty("defaults");
      expect(status).toHaveProperty("agents");
    });
  });
});
