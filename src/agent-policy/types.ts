import type { WorkloadId } from "../evaluation/index.js";
import type { RuntimeContextArtifact } from "../runtime-context/index.js";

export type AgentPreferenceMode = "balanced" | "speed_first" | "quality_first" | "tool_stability_first";

export type AgentImageRequirement = "allow" | "require" | "avoid";

export type AgentSwitchingAggressiveness = "conservative" | "balanced" | "aggressive";

export type AgentFallbackPolicy = {
  allow_backup: boolean;
  max_fallbacks: number;
  pinned_primary: string | null;
  pinned_fallbacks: string[];
};

export type AgentPolicyDefaultsInput = {
  workload_profile?: WorkloadId;
  preference_mode?: AgentPreferenceMode;
  allowed_providers?: string[];
  image_requirement?: AgentImageRequirement;
  fallback_policy?: Partial<AgentFallbackPolicy>;
  switching_aggressiveness?: AgentSwitchingAggressiveness;
};

export type AgentPolicyInputRecord = {
  agent_id: string;
  workload_profile?: WorkloadId;
  preference_mode?: AgentPreferenceMode;
  allowed_providers?: string[];
  image_requirement?: AgentImageRequirement;
  fallback_policy?: Partial<AgentFallbackPolicy>;
  switching_aggressiveness?: AgentSwitchingAggressiveness;
};

export type ResolvedAgentPolicy = {
  agent_policy_id: string;
  agent_id: string;
  workload_profile: WorkloadId;
  preference_mode: AgentPreferenceMode;
  allowed_providers: string[];
  image_requirement: AgentImageRequirement;
  fallback_policy: AgentFallbackPolicy;
  switching_aggressiveness: AgentSwitchingAggressiveness;
  inherited_fields: string[];
  known_to_runtime_context: boolean;
};

export type AgentPolicyArtifact = {
  generated_at: string;
  runtime_context_id: string;
  policy_version: string;
  default_policy: Omit<ResolvedAgentPolicy, "agent_policy_id" | "agent_id" | "inherited_fields" | "known_to_runtime_context">;
  policies: ResolvedAgentPolicy[];
};

export type AgentPolicyBuildParams = {
  generatedAt: string;
  runtimeContext: RuntimeContextArtifact;
  defaults?: AgentPolicyDefaultsInput;
  records: AgentPolicyInputRecord[];
};
