import { createHash } from "node:crypto";
import type { WorkloadId } from "../evaluation/index.js";
import type { RuntimeContextArtifact } from "../runtime-context/index.js";
import type {
  AgentFallbackPolicy,
  AgentPolicyArtifact,
  AgentPolicyBuildParams,
  AgentPolicyDefaultsInput,
  AgentPolicyInputRecord,
  AgentPreferenceMode,
  AgentSwitchingAggressiveness,
  AgentImageRequirement,
  ResolvedAgentPolicy,
} from "./types.js";

export const AGENT_POLICY_VERSION = "agent-policy-v1";

const VALID_WORKLOAD_IDS: WorkloadId[] = [
  "general",
  "coding",
  "agentic_tools",
  "math_reasoning",
  "multilingual",
  "long_context",
];

const VALID_PREFERENCE_MODES: AgentPreferenceMode[] = [
  "balanced",
  "speed_first",
  "quality_first",
  "tool_stability_first",
];

const VALID_IMAGE_REQUIREMENTS: AgentImageRequirement[] = ["allow", "require", "avoid"];

const VALID_SWITCHING_AGGRESSIVENESS: AgentSwitchingAggressiveness[] = [
  "conservative",
  "balanced",
  "aggressive",
];

const DEFAULT_AGENT_POLICY = {
  workload_profile: "general" as WorkloadId,
  preference_mode: "balanced" as AgentPreferenceMode,
  allowed_providers: [] as string[],
  image_requirement: "allow" as AgentImageRequirement,
  fallback_policy: {
    allow_backup: true,
    max_fallbacks: 2,
    pinned_primary: null,
    pinned_fallbacks: [] as string[],
  },
  switching_aggressiveness: "balanced" as AgentSwitchingAggressiveness,
};

function normalizeRequiredString(value: string | null | undefined, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must not be empty.`);
  }
  return value.trim();
}

function validateTimestamp(value: string, fieldName: string): string {
  if (Number.isNaN(Date.parse(value))) {
    throw new Error(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return value;
}

function normalizeEnum<T extends string>(value: T | undefined, allowed: T[], fieldName: string): T | undefined {
  if (value == null) {
    return undefined;
  }
  if (!allowed.includes(value)) {
    throw new Error(`${fieldName} must be one of: ${allowed.join(", ")}.`);
  }
  return value;
}

function normalizeProviders(value: string[] | undefined): string[] | undefined {
  if (value == null) {
    return undefined;
  }
  return [...new Set(
    value
      .map((entry) => normalizeRequiredString(entry, "allowed_providers[]").toLowerCase()),
  )].sort((a, b) => a.localeCompare(b));
}

function normalizePinnedFallbacks(value: string[] | undefined): string[] | undefined {
  if (value == null) {
    return undefined;
  }
  const normalized: string[] = [];
  for (const entry of value) {
    const model = normalizeRequiredString(entry, "fallback_policy.pinned_fallbacks[]");
    if (!normalized.includes(model)) {
      normalized.push(model);
    }
  }
  return normalized;
}

function normalizeFallbackPolicy(value: Partial<AgentFallbackPolicy> | undefined): Partial<AgentFallbackPolicy> | undefined {
  if (value == null) {
    return undefined;
  }
  const allowBackup = value.allow_backup;
  if (allowBackup != null && typeof allowBackup !== "boolean") {
    throw new Error("fallback_policy.allow_backup must be a boolean when provided.");
  }
  const maxFallbacks = value.max_fallbacks;
  if (maxFallbacks != null && (!Number.isInteger(maxFallbacks) || maxFallbacks < 0)) {
    throw new Error("fallback_policy.max_fallbacks must be a non-negative integer when provided.");
  }
  const pinnedPrimary = value.pinned_primary == null ? undefined : normalizeRequiredString(
    value.pinned_primary,
    "fallback_policy.pinned_primary",
  );
  return {
    ...(allowBackup != null ? { allow_backup: allowBackup } : {}),
    ...(maxFallbacks != null ? { max_fallbacks: maxFallbacks } : {}),
    ...(pinnedPrimary !== undefined ? { pinned_primary: pinnedPrimary } : {}),
    ...(value.pinned_fallbacks != null ? { pinned_fallbacks: normalizePinnedFallbacks(value.pinned_fallbacks) } : {}),
  };
}

function normalizeDefaults(input: AgentPolicyDefaultsInput | undefined): AgentPolicyDefaultsInput {
  return {
    ...(normalizeEnum(input?.workload_profile, VALID_WORKLOAD_IDS, "defaults.workload_profile") != null
      ? { workload_profile: input!.workload_profile }
      : {}),
    ...(normalizeEnum(input?.preference_mode, VALID_PREFERENCE_MODES, "defaults.preference_mode") != null
      ? { preference_mode: input!.preference_mode }
      : {}),
    ...(normalizeProviders(input?.allowed_providers) != null
      ? { allowed_providers: normalizeProviders(input?.allowed_providers) }
      : {}),
    ...(normalizeEnum(input?.image_requirement, VALID_IMAGE_REQUIREMENTS, "defaults.image_requirement") != null
      ? { image_requirement: input!.image_requirement }
      : {}),
    ...(normalizeFallbackPolicy(input?.fallback_policy) != null
      ? { fallback_policy: normalizeFallbackPolicy(input?.fallback_policy) }
      : {}),
    ...(normalizeEnum(
      input?.switching_aggressiveness,
      VALID_SWITCHING_AGGRESSIVENESS,
      "defaults.switching_aggressiveness",
    ) != null
      ? { switching_aggressiveness: input!.switching_aggressiveness }
      : {}),
  };
}

function normalizeRecord(record: AgentPolicyInputRecord): AgentPolicyInputRecord {
  return {
    agent_id: normalizeRequiredString(record.agent_id, "agent_id"),
    ...(normalizeEnum(record.workload_profile, VALID_WORKLOAD_IDS, "workload_profile") != null
      ? { workload_profile: record.workload_profile }
      : {}),
    ...(normalizeEnum(record.preference_mode, VALID_PREFERENCE_MODES, "preference_mode") != null
      ? { preference_mode: record.preference_mode }
      : {}),
    ...(normalizeProviders(record.allowed_providers) != null
      ? { allowed_providers: normalizeProviders(record.allowed_providers) }
      : {}),
    ...(normalizeEnum(record.image_requirement, VALID_IMAGE_REQUIREMENTS, "image_requirement") != null
      ? { image_requirement: record.image_requirement }
      : {}),
    ...(normalizeFallbackPolicy(record.fallback_policy) != null
      ? { fallback_policy: normalizeFallbackPolicy(record.fallback_policy) }
      : {}),
    ...(normalizeEnum(
      record.switching_aggressiveness,
      VALID_SWITCHING_AGGRESSIVENESS,
      "switching_aggressiveness",
    ) != null
      ? { switching_aggressiveness: record.switching_aggressiveness }
      : {}),
  };
}

function mergeResolvedPolicy(
  defaults: typeof DEFAULT_AGENT_POLICY,
  defaultsOverride: AgentPolicyDefaultsInput,
  record: AgentPolicyInputRecord | undefined,
): Omit<ResolvedAgentPolicy, "agent_policy_id" | "agent_id" | "inherited_fields" | "known_to_runtime_context"> & {
  inherited_fields: string[];
} {
  const effectiveDefaults = {
    workload_profile: defaultsOverride.workload_profile ?? defaults.workload_profile,
    preference_mode: defaultsOverride.preference_mode ?? defaults.preference_mode,
    allowed_providers: defaultsOverride.allowed_providers ?? defaults.allowed_providers,
    image_requirement: defaultsOverride.image_requirement ?? defaults.image_requirement,
    fallback_policy: {
      allow_backup: defaultsOverride.fallback_policy?.allow_backup ?? defaults.fallback_policy.allow_backup,
      max_fallbacks: defaultsOverride.fallback_policy?.max_fallbacks ?? defaults.fallback_policy.max_fallbacks,
      pinned_primary: defaultsOverride.fallback_policy?.pinned_primary ?? defaults.fallback_policy.pinned_primary,
      pinned_fallbacks: defaultsOverride.fallback_policy?.pinned_fallbacks ?? defaults.fallback_policy.pinned_fallbacks,
    },
    switching_aggressiveness:
      defaultsOverride.switching_aggressiveness ?? defaults.switching_aggressiveness,
  };

  const inheritedFields: string[] = [];

  const workload_profile = record?.workload_profile ?? effectiveDefaults.workload_profile;
  if (record?.workload_profile == null) {
    inheritedFields.push("workload_profile");
  }
  const preference_mode = record?.preference_mode ?? effectiveDefaults.preference_mode;
  if (record?.preference_mode == null) {
    inheritedFields.push("preference_mode");
  }
  const allowed_providers = record?.allowed_providers ?? effectiveDefaults.allowed_providers;
  if (record?.allowed_providers == null) {
    inheritedFields.push("allowed_providers");
  }
  const image_requirement = record?.image_requirement ?? effectiveDefaults.image_requirement;
  if (record?.image_requirement == null) {
    inheritedFields.push("image_requirement");
  }
  const switching_aggressiveness = record?.switching_aggressiveness ?? effectiveDefaults.switching_aggressiveness;
  if (record?.switching_aggressiveness == null) {
    inheritedFields.push("switching_aggressiveness");
  }

  const fallback_policy = {
    allow_backup: record?.fallback_policy?.allow_backup ?? effectiveDefaults.fallback_policy.allow_backup,
    max_fallbacks: record?.fallback_policy?.max_fallbacks ?? effectiveDefaults.fallback_policy.max_fallbacks,
    pinned_primary: record?.fallback_policy?.pinned_primary ?? effectiveDefaults.fallback_policy.pinned_primary,
    pinned_fallbacks: record?.fallback_policy?.pinned_fallbacks ?? effectiveDefaults.fallback_policy.pinned_fallbacks,
  };
  if (record?.fallback_policy == null) {
    inheritedFields.push("fallback_policy");
  }

  return {
    workload_profile,
    preference_mode,
    allowed_providers,
    image_requirement,
    fallback_policy,
    switching_aggressiveness,
    inherited_fields: inheritedFields.sort((a, b) => a.localeCompare(b)),
  };
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableSerialize(entry)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableSerialize(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function buildPolicyId(agentId: string, resolved: Omit<ResolvedAgentPolicy, "agent_policy_id" | "agent_id">): string {
  const serialized = stableSerialize({
    agent_id: agentId,
    ...resolved,
  });
  return createHash("sha256").update(serialized).digest("hex");
}

export function buildAgentPolicyArtifact(params: AgentPolicyBuildParams): AgentPolicyArtifact {
  const generatedAt = validateTimestamp(params.generatedAt, "generatedAt");
  const defaults = normalizeDefaults(params.defaults);
  const normalizedRecords = params.records.map(normalizeRecord);
  const duplicateAgentIds = normalizedRecords
    .map((record) => record.agent_id)
    .filter((agentId, index, values) => values.indexOf(agentId) !== index);
  if (duplicateAgentIds.length > 0) {
    throw new Error(`Duplicate agent_id values are not allowed: ${[...new Set(duplicateAgentIds)].join(", ")}`);
  }

  const recordIndex = new Map(normalizedRecords.map((record) => [record.agent_id, record] as const));
  const resolvedAgentIds = [...new Set([
    ...params.runtimeContext.known_agents,
    ...normalizedRecords.map((record) => record.agent_id),
  ])].sort((a, b) => a.localeCompare(b));

  const defaultPolicyResolved = mergeResolvedPolicy(DEFAULT_AGENT_POLICY, defaults, undefined);

  const policies = resolvedAgentIds.map((agentId) => {
    const resolved = mergeResolvedPolicy(DEFAULT_AGENT_POLICY, defaults, recordIndex.get(agentId));
    return {
      agent_policy_id: buildPolicyId(agentId, {
        ...resolved,
        known_to_runtime_context: params.runtimeContext.known_agents.includes(agentId),
      }),
      agent_id: agentId,
      workload_profile: resolved.workload_profile,
      preference_mode: resolved.preference_mode,
      allowed_providers: resolved.allowed_providers,
      image_requirement: resolved.image_requirement,
      fallback_policy: resolved.fallback_policy,
      switching_aggressiveness: resolved.switching_aggressiveness,
      inherited_fields: resolved.inherited_fields,
      known_to_runtime_context: params.runtimeContext.known_agents.includes(agentId),
    };
  });

  return {
    generated_at: generatedAt,
    runtime_context_id: params.runtimeContext.runtime_context_id,
    policy_version: AGENT_POLICY_VERSION,
    default_policy: {
      workload_profile: defaultPolicyResolved.workload_profile,
      preference_mode: defaultPolicyResolved.preference_mode,
      allowed_providers: defaultPolicyResolved.allowed_providers,
      image_requirement: defaultPolicyResolved.image_requirement,
      fallback_policy: defaultPolicyResolved.fallback_policy,
      switching_aggressiveness: defaultPolicyResolved.switching_aggressiveness,
    },
    policies,
  };
}
