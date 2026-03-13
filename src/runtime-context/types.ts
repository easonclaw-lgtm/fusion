import type { OpenClawConfigDocument } from "../orchestrators/openclaw/config_updater.js";

export type RuntimeModelBinding = {
  primary: string | null;
  fallbacks: string[];
  image_primary: string | null;
  image_fallbacks: string[];
};

export type RuntimeContextSession = {
  agent_id: string;
  session_id: string;
  session_key: string;
  current_model: string;
  model_provider: string | null;
};

export type RuntimeContextAgentBinding = {
  agent_id: string;
  model: {
    primary: string | null;
    fallbacks: string[];
  };
  image_model: {
    primary: string | null;
    fallbacks: string[];
  };
  active_sessions: RuntimeContextSession[];
};

export type RuntimeContextCapabilities = {
  provider_catalog_registration: boolean;
  default_model_preferences: boolean;
  agent_model_override: boolean;
  default_image_model: boolean;
  agent_image_override: boolean;
  live_session_switch: boolean;
};

export type RuntimeContextArtifact = {
  generated_at: string;
  observed_at: string;
  runtime_context_id: string;
  orchestrator_type: "openclaw";
  orchestrator_version: string | null;
  config_path: string | null;
  config_fingerprint: string;
  known_agents: string[];
  registered_model_ids: string[];
  default_bindings: RuntimeModelBinding;
  agent_bindings: RuntimeContextAgentBinding[];
  active_sessions: RuntimeContextSession[];
  capabilities: RuntimeContextCapabilities;
};

export type RuntimeContextObservedSessionInput = {
  agent_id: string;
  session_id: string;
  session_key: string;
  current_model: string;
  model_provider?: string | null;
};

export type RuntimeContextBuildParams = {
  generatedAt: string;
  observedAt?: string;
  orchestratorVersion?: string | null;
  configPath?: string | null;
  config: OpenClawConfigDocument;
  agentIds: string[];
  sessions?: RuntimeContextObservedSessionInput[];
};
