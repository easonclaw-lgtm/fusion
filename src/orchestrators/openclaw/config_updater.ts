import { readFile, writeFile } from "node:fs/promises";
import JSON5 from "json5";
import { OpenClawModelDefinition, OpenClawProviderConfig, validateOpenClawProviderConfig } from "./renderer.js";

export type OpenClawConfigDocument = {
  agents?: {
    defaults?: {
      model?: string | { primary?: string; fallbacks?: string[] };
      imageModel?: string | { primary?: string; fallbacks?: string[] };
    };
    list?: Array<{
      id?: string;
      model?: string | { primary?: string; fallbacks?: string[] };
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
  models?: {
    providers?: Record<string, unknown>;
  };
  [key: string]: unknown;
};

export type OpenClawModelPreference = {
  primary: string | null;
  fallbacks: string[];
};

function normalizeModelRef(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function readOpenClawModelPreference(
  value: unknown,
): OpenClawModelPreference {
  if (typeof value === "string") {
    return {
      primary: normalizeModelRef(value),
      fallbacks: [],
    };
  }
  if (!value || typeof value !== "object") {
    return {
      primary: null,
      fallbacks: [],
    };
  }
  const record = value as Record<string, unknown>;
  return {
    primary: normalizeModelRef(record.primary),
    fallbacks: Array.isArray(record.fallbacks)
      ? record.fallbacks
          .map((entry) => normalizeModelRef(entry))
          .filter((entry): entry is string => entry != null)
      : [],
  };
}

function toOpenClawModelPreferenceValue(params: {
  primary?: string | null;
  fallbacks?: string[];
}): string | { primary: string; fallbacks?: string[] } | undefined {
  const primary = normalizeModelRef(params.primary);
  const fallbacks = (params.fallbacks ?? [])
    .map((entry) => normalizeModelRef(entry))
    .filter((entry): entry is string => entry != null);
  if (!primary && fallbacks.length === 0) {
    return undefined;
  }
  if (primary && fallbacks.length === 0) {
    return primary;
  }
  if (!primary) {
    return undefined;
  }
  return {
    primary,
    ...(fallbacks.length > 0 ? { fallbacks } : {}),
  };
}

export async function readOpenClawConfig(configPath: string): Promise<OpenClawConfigDocument> {
  const raw = await readFile(configPath, "utf8");
  const parsed = JSON5.parse(raw) as OpenClawConfigDocument;
  return parsed ?? {};
}

export function updateNvidiaProviderInConfig(
  config: OpenClawConfigDocument,
  providerConfig: OpenClawProviderConfig,
  providerId = "nvidia"
): OpenClawConfigDocument {
  const validatedProvider = validateOpenClawProviderConfig(providerConfig);
  const models = { ...(config.models ?? {}) };
  const providers = { ...(models.providers ?? {}) };
  const existing = typeof providers[providerId] === "object" && providers[providerId] !== null
    ? (providers[providerId] as Record<string, unknown>)
    : {};

  providers[providerId] = {
    ...existing,
    ...validatedProvider,
    models: validatedProvider.models
  };

  return {
    ...config,
    models: {
      ...models,
      providers
    }
  };
}

export function updateNvidiaProviderModelsOnlyInGatewayConfig(
  config: OpenClawConfigDocument,
  providerModels: OpenClawModelDefinition[],
  providerId = "nvidia"
): OpenClawConfigDocument {
  const models = { ...(config.models ?? {}) };
  const providers = { ...(models.providers ?? {}) };
  const existing = typeof providers[providerId] === "object" && providers[providerId] !== null
    ? ({ ...(providers[providerId] as Record<string, unknown>) })
    : {};

  providers[providerId] = {
    ...existing,
    models: providerModels
  };

  return {
    ...config,
    models: {
      ...models,
      providers
    }
  };
}

export function updateNvidiaProviderModelsOnlyInAgentRegistry(
  config: Record<string, unknown>,
  providerModels: OpenClawModelDefinition[],
  providerId = "nvidia"
): Record<string, unknown> {
  const providers = typeof config.providers === "object" && config.providers !== null
    ? ({ ...(config.providers as Record<string, unknown>) })
    : {};
  const existing = typeof providers[providerId] === "object" && providers[providerId] !== null
    ? ({ ...(providers[providerId] as Record<string, unknown>) })
    : {};

  providers[providerId] = {
    ...existing,
    models: providerModels
  };

  return {
    ...config,
    providers
  };
}

export function updateDefaultAgentModelPreference(
  config: OpenClawConfigDocument,
  params: {
    field: "model" | "imageModel";
    primary?: string | null;
    fallbacks?: string[];
  },
): OpenClawConfigDocument {
  const nextValue = toOpenClawModelPreferenceValue(params);
  const agents = { ...(config.agents ?? {}) };
  const defaults = { ...(agents.defaults ?? {}) } as Record<string, unknown>;
  if (nextValue === undefined) {
    delete defaults[params.field];
  } else {
    defaults[params.field] = nextValue;
  }
  return {
    ...config,
    agents: {
      ...agents,
      ...(Object.keys(defaults).length > 0 ? { defaults } : {}),
    },
  };
}

export function updateAgentModelPreference(
  config: OpenClawConfigDocument,
  params: {
    agentId: string;
    primary?: string | null;
    fallbacks?: string[];
  },
): OpenClawConfigDocument {
  const targetId = params.agentId.trim();
  if (!targetId) {
    throw new Error("agentId is required.");
  }
  const nextValue = toOpenClawModelPreferenceValue(params);
  const agents = { ...(config.agents ?? {}) };
  const list = Array.isArray(agents.list) ? [...agents.list] : [];
  const index = list.findIndex(
    (entry) => typeof entry?.id === "string" && entry.id.trim() === targetId,
  );
  if (index < 0) {
    throw new Error(`Agent "${targetId}" was not found in OpenClaw config.`);
  }
  const entry = { ...list[index] } as Record<string, unknown>;
  if (nextValue === undefined) {
    delete entry.model;
  } else {
    entry.model = nextValue;
  }
  list[index] = entry;
  return {
    ...config,
    agents: {
      ...agents,
      list,
    },
  };
}

export function reorderOpenClawProviderModels(
  providerConfig: OpenClawProviderConfig,
  preferredModelId: string
): OpenClawProviderConfig {
  const validatedProvider = validateOpenClawProviderConfig(providerConfig);
  const preferred = validatedProvider.models.find((model) => model.id === preferredModelId);
  if (!preferred) {
    throw new Error(`Model ${preferredModelId} is not present in the configured NVIDIA provider block.`);
  }
  const reorderedModels: OpenClawModelDefinition[] = [
    preferred,
    ...validatedProvider.models.filter((model) => model.id !== preferredModelId)
  ];
  return {
    ...validatedProvider,
    models: reorderedModels
  };
}

export async function writeOpenClawConfig(configPath: string, config: OpenClawConfigDocument): Promise<void> {
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}
