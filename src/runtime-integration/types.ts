import type { WorkloadId } from "../evaluation/index.js";
import type { AgentPolicyArtifact, ResolvedAgentPolicy } from "../agent-policy/index.js";
import type { PromotionAllowedAction, PromotionArtifact } from "../promotion/index.js";
import type { RoutingArtifact } from "../routing/index.js";
import type { RuntimeContextArtifact, RuntimeModelBinding } from "../runtime-context/index.js";
import type { OpenClawModelDefinitionsArtifact } from "../model-definitions/index.js";
import type { OpenClawConfigDocument } from "../orchestrators/openclaw/config_updater.js";
import type { OpenClawModelDefinition } from "../orchestrators/openclaw/renderer.js";

export type RuntimeIntegrationActionType =
  | "register_model"
  | "unregister_model"
  | "update_default_model_binding"
  | "update_agent_model_binding";

export type RuntimeSwitchActionReasonCode = "session_differs_from_desired_primary";

export type RuntimeIntegrationActionReasonCode =
  | "promotion_legal_registration_required"
  | "promotion_registration_no_longer_legal"
  | "default_binding_drift"
  | "agent_binding_drift";

export type RuntimeIntegrationAction = {
  action_id: string;
  action_type: RuntimeIntegrationActionType;
  target_id: string;
  before: unknown;
  after: unknown;
  reason_codes: RuntimeIntegrationActionReasonCode[];
  created_at: string;
};

export type RuntimeSwitchAction = {
  action_id: string;
  agent_id: string;
  session_id: string;
  session_key: string;
  from_model_id: string;
  to_model_id: string;
  reason_codes: RuntimeSwitchActionReasonCode[];
  created_at: string;
};

export type RuntimeRegistrationStatus = {
  current_model_ids: string[];
  desired_model_ids: string[];
  to_register: string[];
  to_unregister: string[];
};

export type RuntimeDefaultStatus = {
  workload_profile: WorkloadId;
  current: RuntimeModelBinding;
  desired: RuntimeModelBinding;
  in_sync: boolean;
  policy_advisories: string[];
};

export type RuntimeAgentStatus = {
  agent_id: string;
  workload_profile: WorkloadId;
  allowed_providers: string[];
  current: {
    primary: string | null;
    fallbacks: string[];
  };
  desired: {
    primary: string | null;
    fallbacks: string[];
  };
  in_sync: boolean;
  policy_advisories: string[];
};

export type RuntimeSessionStatus = {
  agent_id: string;
  session_id: string;
  session_key: string;
  current_model: string;
  desired_model: string | null;
  requires_switch: boolean;
};

export type StatusArtifact = {
  generated_at: string;
  runtime_context_id: string;
  orchestrator_type: "openclaw";
  integration_policy_version: string;
  agent_policy_version: string;
  promotion_generated_at: string;
  routing_generated_at: string;
  registration: RuntimeRegistrationStatus;
  defaults: RuntimeDefaultStatus;
  agents: RuntimeAgentStatus[];
  sessions: RuntimeSessionStatus[];
  summary: {
    known_agent_count: number;
    active_session_count: number;
    integration_action_count: number;
    switch_action_count: number;
  };
};

export type RuntimeIntegrationPlan = {
  status: StatusArtifact;
  integration_actions: RuntimeIntegrationAction[];
  switch_actions: RuntimeSwitchAction[];
};

export type RuntimeIntegrationBuildParams = {
  generatedAt: string;
  runtimeContext: RuntimeContextArtifact;
  agentPolicies: AgentPolicyArtifact;
  promotion: PromotionArtifact;
  routing: RoutingArtifact;
};

export type RuntimeIntegrationApplyParams = {
  config: OpenClawConfigDocument;
  plan: RuntimeIntegrationPlan;
  modelDefinitionsArtifact?: OpenClawModelDefinitionsArtifact;
  modelDefinitionsById?: Record<string, OpenClawModelDefinition>;
};

export type RuntimeIntegrationApplyResult = {
  config: OpenClawConfigDocument;
  applied_integration_actions: RuntimeIntegrationAction[];
  skipped_integration_actions: RuntimeIntegrationAction[];
  switch_actions: RuntimeSwitchAction[];
};

export type RuntimeIntegrationResolvedBinding = {
  desired: {
    primary: string | null;
    fallbacks: string[];
  };
  policy_advisories: string[];
};

export type RuntimeIntegrationPolicyLike = Pick<
  ResolvedAgentPolicy,
  "workload_profile" | "preference_mode" | "allowed_providers" | "image_requirement" | "fallback_policy" | "switching_aggressiveness"
>;

export type RuntimeIntegrationPromotionRow = PromotionArtifact["rows"][number];

export type RuntimeIntegrationRouteDecision = RoutingArtifact["decisions"][number];

export type RuntimeIntegrationBindingActionRequirement = Extract<PromotionAllowedAction, "set" | "set-agent">;
