import type { CapabilityProfile } from "../core/capability_profile.js";
import type { OpenClawModelDefinition } from "../orchestrators/openclaw/renderer.js";
import type { RegistryArtifact } from "../registry/index.js";

export const OPENCLAW_MODEL_DEFINITION_POLICY_VERSION = "openclaw-model-definitions-v1";

export type OpenClawModelDefinitionRow = {
  model_id: string;
  provider_id: string;
  offering_ids: string[];
  definition: OpenClawModelDefinition;
};

export type OpenClawModelDefinitionsArtifact = {
  generated_at: string;
  runtime_target: "openclaw";
  definition_policy_version: typeof OPENCLAW_MODEL_DEFINITION_POLICY_VERSION;
  rows: OpenClawModelDefinitionRow[];
  summary: {
    model_count: number;
    provider_counts: Record<string, number>;
  };
};

export type OpenClawModelDefinitionsBuildParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  profiles: CapabilityProfile[];
};
