import type { OpenClawConfigDocument, OpenClawModelPreference } from "../orchestrators/openclaw/config_updater.js";
import {
  updateAgentModelPreference,
  updateDefaultAgentModelPreference,
  updateNvidiaProviderModelsOnlyInGatewayConfig,
} from "../orchestrators/openclaw/config_updater.js";
import type { OpenClawModelDefinition } from "../orchestrators/openclaw/renderer.js";
import { createOpenClawModelDefinitionIndex } from "../model-definitions/index.js";
import type { RuntimeIntegrationAction, RuntimeIntegrationApplyParams, RuntimeIntegrationApplyResult } from "./types.js";

function extractCurrentProviderModels(config: OpenClawConfigDocument): Map<string, OpenClawModelDefinition> {
  const providerModels = (config.models?.providers?.nvidia as { models?: unknown[] } | undefined)?.models;
  if (!Array.isArray(providerModels)) {
    return new Map();
  }

  const entries = providerModels
    .filter((entry): entry is OpenClawModelDefinition => Boolean(entry && typeof entry === "object" && "id" in entry))
    .map((entry) => [entry.id, entry] as const);
  return new Map(entries);
}

function resolveDesiredCatalog(params: {
  config: OpenClawConfigDocument;
  desiredModelIds: string[];
  artifactDefinitionsById?: Map<string, OpenClawModelDefinition>;
  modelDefinitionsById?: Record<string, OpenClawModelDefinition>;
}): OpenClawModelDefinition[] | null {
  const currentModels = extractCurrentProviderModels(params.config);
  const nextModels: OpenClawModelDefinition[] = [];

  for (const modelId of params.desiredModelIds) {
    const current = currentModels.get(modelId);
    const supplied = params.artifactDefinitionsById?.get(modelId) ?? params.modelDefinitionsById?.[modelId];
    const resolved = current ?? supplied ?? null;
    if (!resolved) {
      return null;
    }
    nextModels.push(resolved);
  }

  return nextModels;
}

function applyBindingAction(params: {
  config: OpenClawConfigDocument;
  action: RuntimeIntegrationAction;
  registeredModelIds: Set<string>;
}): OpenClawConfigDocument | null {
  const after = params.action.after as OpenClawModelPreference & {
    image_primary?: string | null;
    image_fallbacks?: string[];
    primary?: string | null;
  };

  const referencedModelIds = [
    after.primary ?? null,
    ...(after.fallbacks ?? []),
  ].filter((modelId): modelId is string => modelId != null);
  if (!referencedModelIds.every((modelId) => params.registeredModelIds.has(modelId))) {
    return null;
  }

  if (params.action.action_type === "update_default_model_binding") {
    let nextConfig = updateDefaultAgentModelPreference(params.config, {
      field: "model",
      primary: after.primary ?? null,
      fallbacks: after.fallbacks ?? [],
    });

    if ("image_primary" in after || "image_fallbacks" in after) {
      nextConfig = updateDefaultAgentModelPreference(nextConfig, {
        field: "imageModel",
        primary: after.image_primary ?? null,
        fallbacks: after.image_fallbacks ?? [],
      });
    }

    return nextConfig;
  }

  return updateAgentModelPreference(params.config, {
    agentId: params.action.target_id,
    primary: after.primary ?? null,
    fallbacks: after.fallbacks ?? [],
  });
}

export function applyRuntimeIntegrationPlan(params: RuntimeIntegrationApplyParams): RuntimeIntegrationApplyResult {
  let nextConfig = params.config;
  const applied: RuntimeIntegrationAction[] = [];
  const skipped: RuntimeIntegrationAction[] = [];
  const artifactDefinitionsById = params.modelDefinitionsArtifact
    ? createOpenClawModelDefinitionIndex(params.modelDefinitionsArtifact)
    : undefined;
  const registrationActions = params.plan.integration_actions.filter(
    (action) => action.action_type === "register_model" || action.action_type === "unregister_model",
  );
  const bindingActions = params.plan.integration_actions.filter(
    (action) => action.action_type === "update_default_model_binding" || action.action_type === "update_agent_model_binding",
  );

  if (registrationActions.length > 0) {
    const desiredModelIds = params.plan.status.registration.desired_model_ids;
    const desiredCatalog = resolveDesiredCatalog({
      config: nextConfig,
      desiredModelIds,
      artifactDefinitionsById,
      modelDefinitionsById: params.modelDefinitionsById,
    });
    if (!desiredCatalog) {
      skipped.push(...registrationActions);
    } else {
      nextConfig = updateNvidiaProviderModelsOnlyInGatewayConfig(nextConfig, desiredCatalog);
      applied.push(...registrationActions);
    }
  }

  const effectiveRegisteredModelIds = new Set(params.plan.status.registration.current_model_ids);
  if (applied.some((action) => action.action_type === "register_model" || action.action_type === "unregister_model")) {
    for (const modelId of params.plan.status.registration.current_model_ids) {
      effectiveRegisteredModelIds.delete(modelId);
    }
    for (const modelId of params.plan.status.registration.desired_model_ids) {
      effectiveRegisteredModelIds.add(modelId);
    }
  }

  for (const action of bindingActions) {
    const updated = applyBindingAction({
      config: nextConfig,
      action,
      registeredModelIds: effectiveRegisteredModelIds,
    });
    if (!updated) {
      skipped.push(action);
      continue;
    }
    nextConfig = updated;
    applied.push(action);
  }

  return {
    config: nextConfig,
    applied_integration_actions: applied.sort((a, b) => a.action_id.localeCompare(b.action_id)),
    skipped_integration_actions: skipped.sort((a, b) => a.action_id.localeCompare(b.action_id)),
    switch_actions: params.plan.switch_actions,
  };
}
