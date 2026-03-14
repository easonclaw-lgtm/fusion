import {
  type AgentPolicyArtifact,
  type AgentFallbackPolicy,
  type ResolvedAgentPolicy,
} from "../agent-policy/index.js";
import type { WorkloadId } from "../evaluation/index.js";
import type { PromotionArtifact, PromotionRow } from "../promotion/index.js";
import type { RoutingArtifact, RoutingDecision } from "../routing/index.js";
import type { RuntimeContextArtifact, RuntimeModelBinding } from "../runtime-context/index.js";
import type {
  RuntimeAgentStatus,
  RuntimeDefaultStatus,
  RuntimeIntegrationAction,
  RuntimeIntegrationBuildParams,
  RuntimeIntegrationPlan,
  RuntimeIntegrationPolicyLike,
  RuntimeIntegrationPromotionRow,
  RuntimeIntegrationResolvedBinding,
  RuntimeRegistrationStatus,
  RuntimeSessionStatus,
  RuntimeSwitchAction,
} from "./types.js";

export const RUNTIME_INTEGRATION_POLICY_VERSION = "runtime-integration-v1";

function sortStrings(values: string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function uniqueStrings(values: Array<string | null | undefined>): string[] {
  return sortStrings([...new Set(values.filter((value): value is string => typeof value === "string" && value.trim().length > 0).map((value) => value.trim()))]);
}

function stableUniquePreservingOrder(values: Array<string | null | undefined>): string[] {
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") {
      continue;
    }
    const normalized = value.trim();
    if (!normalized || result.includes(normalized)) {
      continue;
    }
    result.push(normalized);
  }
  return result;
}

function sameBinding(
  left: { primary: string | null; fallbacks: string[] },
  right: { primary: string | null; fallbacks: string[] },
): boolean {
  return left.primary === right.primary && left.fallbacks.length === right.fallbacks.length
    && left.fallbacks.every((value, index) => value === right.fallbacks[index]);
}

function createPromotionOfferingIndex(promotion: PromotionArtifact): Map<string, PromotionRow> {
  const duplicates = promotion.rows
    .map((row) => row.offering_id)
    .filter((offeringId, index, values) => values.indexOf(offeringId) !== index);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate promotion rows are not allowed: ${[...new Set(duplicates)].join(", ")}`);
  }
  return new Map(promotion.rows.map((row) => [row.offering_id, row] as const));
}

function createPromotionModelIndex(promotion: PromotionArtifact): Map<string, PromotionRow> {
  const grouped = new Map<string, PromotionRow[]>();
  for (const row of [...promotion.rows].sort((a, b) => a.offering_id.localeCompare(b.offering_id))) {
    const existing = grouped.get(row.model_id) ?? [];
    existing.push(row);
    grouped.set(row.model_id, existing);
  }

  const duplicates = [...grouped.entries()].filter(([, rows]) => rows.length > 1);
  if (duplicates.length > 0) {
    throw new Error(
      `Duplicate promotion model_id values are not allowed for Runtime Integration: ${duplicates.map(([modelId]) => modelId).join(", ")}`,
    );
  }

  return new Map([...grouped.entries()].map(([modelId, rows]) => [modelId, rows[0]!] as const));
}

function createRoutingIndex(routing: RoutingArtifact): Map<WorkloadId, RoutingDecision> {
  const duplicates = routing.decisions
    .map((decision) => decision.workload_id)
    .filter((workloadId, index, values) => values.indexOf(workloadId) !== index);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate routing decisions are not allowed: ${[...new Set(duplicates)].join(", ")}`);
  }
  return new Map(routing.decisions.map((decision) => [decision.workload_id, decision] as const));
}

function validateArtifactAlignment(params: {
  runtimeContext: RuntimeContextArtifact;
  agentPolicies: AgentPolicyArtifact;
  promotion: PromotionArtifact;
  routing: RoutingArtifact;
  promotionByOffering: Map<string, PromotionRow>;
}): void {
  if (params.agentPolicies.runtime_context_id !== params.runtimeContext.runtime_context_id) {
    throw new Error("Agent Policy runtime_context_id must match Runtime Context runtime_context_id.");
  }

  for (const decision of params.routing.decisions) {
    if (decision.selected_offering_id && !params.promotionByOffering.has(decision.selected_offering_id)) {
      throw new Error(`Routing selected_offering_id "${decision.selected_offering_id}" is missing from the promotion artifact.`);
    }
    for (const offeringId of decision.fallback_chain) {
      if (!params.promotionByOffering.has(offeringId)) {
        throw new Error(`Routing fallback offering_id "${offeringId}" is missing from the promotion artifact.`);
      }
    }
  }
}

function allowedByProvider(row: RuntimeIntegrationPromotionRow, allowedProviders: string[]): boolean {
  return allowedProviders.length === 0 || allowedProviders.includes(row.provider_id);
}

function bindingActionAllowed(row: RuntimeIntegrationPromotionRow): boolean {
  return row.allowed_actions.includes("set") || row.allowed_actions.includes("set-agent");
}

function buildPolicyAdvisories(policy: RuntimeIntegrationPolicyLike): string[] {
  const advisories: string[] = [];
  if (policy.image_requirement !== "allow") {
    advisories.push("image_requirement_not_applied");
  }
  if (policy.preference_mode !== "balanced") {
    advisories.push("preference_mode_not_applied");
  }
  if (policy.switching_aggressiveness !== "balanced") {
    advisories.push("switching_aggressiveness_not_applied");
  }
  return advisories;
}

function createRoutingCandidateRows(params: {
  routingDecision: RoutingDecision | undefined;
  promotionByOffering: Map<string, PromotionRow>;
  allowBackup: boolean;
  allowedProviders: string[];
}): PromotionRow[] {
  if (!params.routingDecision) {
    return [];
  }

  // Runtime Integration may only filter already-routed candidates by bounded
  // legality and declarative policy constraints. Do not add local re-ranking,
  // rescoring, or new selection heuristics here. If this layer ever needs to
  // choose among surviving routed candidates by new preference logic, that is a
  // relocation trigger rather than an in-place extension.
  const candidateOfferingIds = [
    params.routingDecision.selected_offering_id,
    ...params.routingDecision.fallback_chain,
  ].filter((offeringId): offeringId is string => offeringId != null);

  return candidateOfferingIds
    .map((offeringId) => params.promotionByOffering.get(offeringId))
    .filter((row): row is PromotionRow => row != null)
    .filter((row) => bindingActionAllowed(row))
    .filter((row) => params.allowBackup || row.assigned_pool !== "backup")
    .filter((row) => allowedByProvider(row, params.allowedProviders));
}

function createPinnedRows(params: {
  pinnedModelIds: string[];
  promotionByModel: Map<string, PromotionRow>;
  allowBackup: boolean;
  allowedProviders: string[];
}): PromotionRow[] {
  return stableUniquePreservingOrder(params.pinnedModelIds)
    .map((modelId) => params.promotionByModel.get(modelId))
    .filter((row): row is PromotionRow => row != null)
    .filter((row) => bindingActionAllowed(row))
    .filter((row) => params.allowBackup || row.assigned_pool !== "backup")
    .filter((row) => allowedByProvider(row, params.allowedProviders));
}

function resolveDesiredBinding(params: {
  policy: RuntimeIntegrationPolicyLike;
  routingDecision: RoutingDecision | undefined;
  promotionByOffering: Map<string, PromotionRow>;
  promotionByModel: Map<string, PromotionRow>;
}): RuntimeIntegrationResolvedBinding {
  // This remains explicit bounded reconciliation authority for now:
  // 1. consume routed candidate order from Routing
  // 2. filter by current legal/provider/backup constraints
  // 3. apply declared pinned-model overrides
  // 4. shape fallbacks without inventing new ranking semantics
  //
  // It must not evolve into an independent routing surface that re-ranks,
  // re-selects, or executes broader preference semantics locally.
  const advisories = buildPolicyAdvisories(params.policy);
  const routingCandidateRows = createRoutingCandidateRows({
    routingDecision: params.routingDecision,
    promotionByOffering: params.promotionByOffering,
    allowBackup: params.policy.fallback_policy.allow_backup,
    allowedProviders: params.policy.allowed_providers,
  });

  const pinnedPrimaryRows = createPinnedRows({
    pinnedModelIds: params.policy.fallback_policy.pinned_primary ? [params.policy.fallback_policy.pinned_primary] : [],
    promotionByModel: params.promotionByModel,
    allowBackup: true,
    allowedProviders: params.policy.allowed_providers,
  });

  const primaryRow = pinnedPrimaryRows[0] ?? routingCandidateRows[0] ?? null;
  const pinnedFallbackRows = createPinnedRows({
    pinnedModelIds: params.policy.fallback_policy.pinned_fallbacks,
    promotionByModel: params.promotionByModel,
    allowBackup: params.policy.fallback_policy.allow_backup,
    allowedProviders: params.policy.allowed_providers,
  });

  const fallbackRows = stableUniquePreservingOrder([
    ...pinnedFallbackRows.map((row) => row.model_id),
    ...routingCandidateRows.map((row) => row.model_id),
  ])
    .filter((modelId) => modelId !== primaryRow?.model_id)
    .slice(0, params.policy.fallback_policy.max_fallbacks);

  return {
    desired: {
      primary: primaryRow?.model_id ?? null,
      fallbacks: fallbackRows,
    },
    policy_advisories: advisories,
  };
}

function buildDesiredRegistration(promotion: PromotionArtifact): RuntimeRegistrationStatus {
  const desiredModelIds = uniqueStrings(
    promotion.rows
      .filter((row) => row.assigned_pool === "active" || row.assigned_pool === "backup")
      .map((row) => row.model_id),
  );

  return {
    current_model_ids: [],
    desired_model_ids: desiredModelIds,
    to_register: [],
    to_unregister: [],
  };
}

function buildDefaultStatus(params: {
  runtimeContext: RuntimeContextArtifact;
  agentPolicies: AgentPolicyArtifact;
  routingByWorkload: Map<WorkloadId, RoutingDecision>;
  promotionByOffering: Map<string, PromotionRow>;
  promotionByModel: Map<string, PromotionRow>;
}): RuntimeDefaultStatus {
  const resolved = resolveDesiredBinding({
    policy: params.agentPolicies.default_policy,
    routingDecision: params.routingByWorkload.get(params.agentPolicies.default_policy.workload_profile),
    promotionByOffering: params.promotionByOffering,
    promotionByModel: params.promotionByModel,
  });

  const current = params.runtimeContext.default_bindings;
  const desired: RuntimeModelBinding = {
    primary: resolved.desired.primary,
    fallbacks: resolved.desired.fallbacks,
    image_primary: current.image_primary,
    image_fallbacks: current.image_fallbacks,
  };

  return {
    workload_profile: params.agentPolicies.default_policy.workload_profile,
    current,
    desired,
    in_sync: sameBinding(current, desired) && current.image_primary === desired.image_primary
      && current.image_fallbacks.join("\u0000") === desired.image_fallbacks.join("\u0000"),
    policy_advisories: resolved.policy_advisories,
  };
}

function buildAgentStatuses(params: {
  runtimeContext: RuntimeContextArtifact;
  agentPolicies: AgentPolicyArtifact;
  routingByWorkload: Map<WorkloadId, RoutingDecision>;
  promotionByOffering: Map<string, PromotionRow>;
  promotionByModel: Map<string, PromotionRow>;
}): RuntimeAgentStatus[] {
  const bindingIndex = new Map(
    params.runtimeContext.agent_bindings.map((binding) => [binding.agent_id, binding] as const),
  );

  return params.agentPolicies.policies
    .map((policy) => {
      const currentBinding = bindingIndex.get(policy.agent_id);
      const resolved = resolveDesiredBinding({
        policy,
        routingDecision: params.routingByWorkload.get(policy.workload_profile),
        promotionByOffering: params.promotionByOffering,
        promotionByModel: params.promotionByModel,
      });
      const current = {
        primary: currentBinding?.model.primary ?? null,
        fallbacks: currentBinding?.model.fallbacks ?? [],
      };
      return {
        agent_id: policy.agent_id,
        workload_profile: policy.workload_profile,
        allowed_providers: policy.allowed_providers,
        current,
        desired: resolved.desired,
        in_sync: sameBinding(current, resolved.desired),
        policy_advisories: resolved.policy_advisories,
      };
    })
    .sort((a, b) => a.agent_id.localeCompare(b.agent_id));
}

function buildSessionStatuses(params: {
  runtimeContext: RuntimeContextArtifact;
  agentStatuses: RuntimeAgentStatus[];
}): RuntimeSessionStatus[] {
  const desiredPrimaryByAgent = new Map(params.agentStatuses.map((status) => [status.agent_id, status.desired.primary] as const));
  return params.runtimeContext.active_sessions.map((session) => {
    const desiredModel = desiredPrimaryByAgent.get(session.agent_id) ?? null;
    return {
      agent_id: session.agent_id,
      session_id: session.session_id,
      session_key: session.session_key,
      current_model: session.current_model,
      desired_model: desiredModel,
      requires_switch: desiredModel != null && desiredModel !== session.current_model,
    };
  });
}

function buildRegistrationStatus(params: {
  runtimeContext: RuntimeContextArtifact;
  promotion: PromotionArtifact;
}): RuntimeRegistrationStatus {
  const base = buildDesiredRegistration(params.promotion);
  const currentModelIds = sortStrings(params.runtimeContext.registered_model_ids);
  const currentSet = new Set(currentModelIds);
  const desiredSet = new Set(base.desired_model_ids);
  return {
    current_model_ids: currentModelIds,
    desired_model_ids: base.desired_model_ids,
    to_register: base.desired_model_ids.filter((modelId) => !currentSet.has(modelId)),
    to_unregister: currentModelIds.filter((modelId) => !desiredSet.has(modelId)),
  };
}

function buildIntegrationActions(params: {
  generatedAt: string;
  registration: RuntimeRegistrationStatus;
  defaults: RuntimeDefaultStatus;
  agents: RuntimeAgentStatus[];
}): RuntimeIntegrationAction[] {
  const actions: RuntimeIntegrationAction[] = [];

  for (const modelId of params.registration.to_register) {
    actions.push({
      action_id: `${params.generatedAt}:register:${modelId}`,
      action_type: "register_model",
      target_id: modelId,
      before: null,
      after: { model_id: modelId },
      reason_codes: ["promotion_legal_registration_required"],
      created_at: params.generatedAt,
    });
  }

  for (const modelId of params.registration.to_unregister) {
    actions.push({
      action_id: `${params.generatedAt}:unregister:${modelId}`,
      action_type: "unregister_model",
      target_id: modelId,
      before: { model_id: modelId },
      after: null,
      reason_codes: ["promotion_registration_no_longer_legal"],
      created_at: params.generatedAt,
    });
  }

  if (!params.defaults.in_sync) {
    actions.push({
      action_id: `${params.generatedAt}:default:model`,
      action_type: "update_default_model_binding",
      target_id: "default",
      before: params.defaults.current,
      after: params.defaults.desired,
      reason_codes: ["default_binding_drift"],
      created_at: params.generatedAt,
    });
  }

  for (const agent of params.agents) {
    if (!agent.in_sync) {
      actions.push({
        action_id: `${params.generatedAt}:agent:${agent.agent_id}:model`,
        action_type: "update_agent_model_binding",
        target_id: agent.agent_id,
        before: agent.current,
        after: agent.desired,
        reason_codes: ["agent_binding_drift"],
        created_at: params.generatedAt,
      });
    }
  }

  return actions.sort((a, b) => {
    if (a.action_type !== b.action_type) {
      return a.action_type.localeCompare(b.action_type);
    }
    return a.target_id.localeCompare(b.target_id);
  });
}

function buildSwitchActions(params: {
  generatedAt: string;
  sessions: RuntimeSessionStatus[];
}): RuntimeSwitchAction[] {
  return params.sessions
    .filter((session) => session.requires_switch && session.desired_model != null)
    .map((session) => ({
      action_id: `${params.generatedAt}:switch:${session.session_key}`,
      agent_id: session.agent_id,
      session_id: session.session_id,
      session_key: session.session_key,
      from_model_id: session.current_model,
      to_model_id: session.desired_model!,
      reason_codes: ["session_differs_from_desired_primary"] as RuntimeSwitchAction["reason_codes"],
      created_at: params.generatedAt,
    }))
    .sort((a, b) => a.session_key.localeCompare(b.session_key));
}

export function buildRuntimeIntegrationPlan(params: RuntimeIntegrationBuildParams): RuntimeIntegrationPlan {
  const promotionByOffering = createPromotionOfferingIndex(params.promotion);
  const promotionByModel = createPromotionModelIndex(params.promotion);
  const routingByWorkload = createRoutingIndex(params.routing);

  validateArtifactAlignment({
    runtimeContext: params.runtimeContext,
    agentPolicies: params.agentPolicies,
    promotion: params.promotion,
    routing: params.routing,
    promotionByOffering,
  });

  const registration = buildRegistrationStatus({
    runtimeContext: params.runtimeContext,
    promotion: params.promotion,
  });
  const defaults = buildDefaultStatus({
    runtimeContext: params.runtimeContext,
    agentPolicies: params.agentPolicies,
    routingByWorkload,
    promotionByOffering,
    promotionByModel,
  });
  const agents = buildAgentStatuses({
    runtimeContext: params.runtimeContext,
    agentPolicies: params.agentPolicies,
    routingByWorkload,
    promotionByOffering,
    promotionByModel,
  });
  const sessions = buildSessionStatuses({
    runtimeContext: params.runtimeContext,
    agentStatuses: agents,
  }).sort((a, b) => a.session_key.localeCompare(b.session_key));
  const integrationActions = buildIntegrationActions({
    generatedAt: params.generatedAt,
    registration,
    defaults,
    agents,
  });
  const switchActions = buildSwitchActions({
    generatedAt: params.generatedAt,
    sessions,
  });

  return {
    status: {
      generated_at: params.generatedAt,
      runtime_context_id: params.runtimeContext.runtime_context_id,
      orchestrator_type: params.runtimeContext.orchestrator_type,
      integration_policy_version: RUNTIME_INTEGRATION_POLICY_VERSION,
      agent_policy_version: params.agentPolicies.policy_version,
      promotion_generated_at: params.promotion.generated_at,
      routing_generated_at: params.routing.generated_at,
      registration,
      defaults,
      agents,
      sessions,
      summary: {
        known_agent_count: params.runtimeContext.known_agents.length,
        active_session_count: params.runtimeContext.active_sessions.length,
        integration_action_count: integrationActions.length,
        switch_action_count: switchActions.length,
      },
    },
    integration_actions: integrationActions,
    switch_actions: switchActions,
  };
}
