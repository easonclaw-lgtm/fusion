import { createHash } from "node:crypto";
import { readOpenClawModelPreference, type OpenClawConfigDocument } from "../orchestrators/openclaw/config_updater.js";
import type {
  RuntimeContextAgentBinding,
  RuntimeContextArtifact,
  RuntimeContextBuildParams,
  RuntimeContextCapabilities,
  RuntimeContextObservedSessionInput,
  RuntimeContextSession,
} from "./types.js";

function normalizeString(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function normalizeRequiredString(value: string | null | undefined, fieldName: string): string {
  const normalized = normalizeString(value);
  if (!normalized) {
    throw new Error(`${fieldName} must not be empty.`);
  }
  return normalized;
}

function validateIsoTimestamp(value: string, fieldName: string): string {
  if (Number.isNaN(Date.parse(value))) {
    throw new Error(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return value;
}

function normalizeSessions(sessions: RuntimeContextObservedSessionInput[]): RuntimeContextSession[] {
  const normalized = sessions.map((session) => ({
    agent_id: normalizeRequiredString(session.agent_id, "sessions.agent_id"),
    session_id: normalizeRequiredString(session.session_id, "sessions.session_id"),
    session_key: normalizeRequiredString(session.session_key, "sessions.session_key"),
    current_model: normalizeRequiredString(session.current_model, "sessions.current_model"),
    model_provider: normalizeString(session.model_provider),
  }));

  const duplicateSessionIds = normalized
    .map((session) => session.session_id)
    .filter((sessionId, index, values) => values.indexOf(sessionId) !== index);
  if (duplicateSessionIds.length > 0) {
    throw new Error(`Duplicate session_id values are not allowed: ${[...new Set(duplicateSessionIds)].join(", ")}`);
  }

  return normalized.sort((a, b) => {
    if (a.agent_id !== b.agent_id) {
      return a.agent_id.localeCompare(b.agent_id);
    }
    if (a.session_key !== b.session_key) {
      return a.session_key.localeCompare(b.session_key);
    }
    return a.session_id.localeCompare(b.session_id);
  });
}

function normalizeAgentIds(agentIds: string[]): string[] {
  const normalized = agentIds.map((agentId) => normalizeRequiredString(agentId, "agentIds")).sort((a, b) => a.localeCompare(b));
  const duplicateAgentIds = normalized.filter((agentId, index, values) => values.indexOf(agentId) !== index);
  if (duplicateAgentIds.length > 0) {
    throw new Error(`Duplicate agentIds are not allowed: ${[...new Set(duplicateAgentIds)].join(", ")}`);
  }
  return normalized;
}

function extractDefaultBindings(config: OpenClawConfigDocument) {
  const defaultsModel = readOpenClawModelPreference(config.agents?.defaults?.model);
  const defaultsImageModel = readOpenClawModelPreference(config.agents?.defaults?.imageModel);
  return {
    primary: defaultsModel.primary,
    fallbacks: defaultsModel.fallbacks,
    image_primary: defaultsImageModel.primary,
    image_fallbacks: defaultsImageModel.fallbacks,
  };
}

function extractRegisteredModelIds(config: OpenClawConfigDocument): string[] {
  const providerModels = (config as {
    models?: {
      providers?: {
        nvidia?: {
          models?: unknown[];
        };
      };
    };
  }).models?.providers?.nvidia?.models;
  if (!Array.isArray(providerModels)) {
    return [];
  }

  const modelIds = providerModels
    .map((entry) =>
      entry && typeof entry === "object" && "id" in entry ? normalizeString((entry as { id?: string | null }).id) : null,
    )
    .filter((modelId): modelId is string => modelId != null);

  return [...new Set(modelIds)].sort((a, b) => a.localeCompare(b));
}

function extractAgentBindings(params: {
  config: OpenClawConfigDocument;
  knownAgents: string[];
  sessions: RuntimeContextSession[];
}): RuntimeContextAgentBinding[] {
  const defaults = extractDefaultBindings(params.config);
  const list = Array.isArray(params.config.agents?.list)
    ? params.config.agents?.list as Array<{ id?: string; model?: unknown }>
    : [];
  const agentEntryIndex = new Map(
    list
      .filter((entry: { id?: string; model?: unknown }) => typeof entry?.id === "string" && entry.id.trim().length > 0)
      .map((entry) => [entry.id!.trim(), entry] as const),
  );

  return params.knownAgents.map((agentId) => {
    const entry = agentEntryIndex.get(agentId);
    const modelPreference = readOpenClawModelPreference(entry?.model);
    const agentSessions = params.sessions.filter((session) => session.agent_id === agentId);
    return {
      agent_id: agentId,
      model: {
        primary: modelPreference.primary ?? defaults.primary,
        fallbacks: modelPreference.primary != null || modelPreference.fallbacks.length > 0
          ? modelPreference.fallbacks
          : defaults.fallbacks,
      },
      image_model: {
        primary: defaults.image_primary,
        fallbacks: defaults.image_fallbacks,
      },
      active_sessions: agentSessions,
    };
  });
}

function detectCapabilities(): RuntimeContextCapabilities {
  return {
    provider_catalog_registration: true,
    default_model_preferences: true,
    agent_model_override: true,
    default_image_model: true,
    agent_image_override: false,
    live_session_switch: true,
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

function buildFingerprint(params: {
  orchestratorType: "openclaw";
  orchestratorVersion: string | null;
  configPath: string | null;
  knownAgents: string[];
  registeredModelIds: string[];
  defaultBindings: RuntimeContextArtifact["default_bindings"];
  agentBindings: RuntimeContextArtifact["agent_bindings"];
  activeSessions: RuntimeContextArtifact["active_sessions"];
  capabilities: RuntimeContextCapabilities;
}): string {
  const fingerprintSource = stableSerialize({
    orchestrator_type: params.orchestratorType,
    orchestrator_version: params.orchestratorVersion,
    config_path: params.configPath,
    known_agents: params.knownAgents,
    registered_model_ids: params.registeredModelIds,
    default_bindings: params.defaultBindings,
    agent_bindings: params.agentBindings,
    active_sessions: params.activeSessions,
    capabilities: params.capabilities,
  });
  return createHash("sha256").update(fingerprintSource).digest("hex");
}

export function buildRuntimeContextArtifact(params: RuntimeContextBuildParams): RuntimeContextArtifact {
  const generatedAt = validateIsoTimestamp(params.generatedAt, "generatedAt");
  const observedAt = validateIsoTimestamp(params.observedAt ?? params.generatedAt, "observedAt");
  const orchestratorVersion = normalizeString(params.orchestratorVersion);
  const configPath = normalizeString(params.configPath);
  const knownAgents = normalizeAgentIds(params.agentIds);
  const activeSessions = normalizeSessions(params.sessions ?? []);
  const sessionsAgentIds = activeSessions.map((session) => session.agent_id);
  const allKnownAgents = [...new Set([...knownAgents, ...sessionsAgentIds])].sort((a, b) => a.localeCompare(b));
  const registeredModelIds = extractRegisteredModelIds(params.config);
  const defaultBindings = extractDefaultBindings(params.config);
  const agentBindings = extractAgentBindings({
    config: params.config,
    knownAgents: allKnownAgents,
    sessions: activeSessions,
  });
  const capabilities = detectCapabilities();
  const configFingerprint = buildFingerprint({
    orchestratorType: "openclaw",
    orchestratorVersion,
    configPath,
    knownAgents: allKnownAgents,
    registeredModelIds,
    defaultBindings,
    agentBindings,
    activeSessions,
    capabilities,
  });

  return {
    generated_at: generatedAt,
    observed_at: observedAt,
    runtime_context_id: `openclaw:${configFingerprint}`,
    orchestrator_type: "openclaw",
    orchestrator_version: orchestratorVersion,
    config_path: configPath,
    config_fingerprint: configFingerprint,
    known_agents: allKnownAgents,
    registered_model_ids: registeredModelIds,
    default_bindings: defaultBindings,
    agent_bindings: agentBindings,
    active_sessions: activeSessions,
    capabilities,
  };
}
