import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import JSON5 from "json5";
import { CapabilityProfileSchema, type CapabilityProfile } from "../core/capability_profile.js";
import type { NvidiaDiscoveryMetadata } from "../discovery-nvidia/index.js";
import type { AgentPolicyArtifact } from "../agent-policy/index.js";
import {
  normalizeOpenClawModelDefinitionsArtifact,
  type OpenClawModelDefinitionsArtifact,
} from "../model-definitions/index.js";
import type { PromotionArtifact } from "../promotion/index.js";
import type { RegistryArtifact } from "../registry/index.js";
import type { RoutingArtifact } from "../routing/index.js";
import type { RuntimeContextArtifact } from "../runtime-context/index.js";
import type { StatusArtifact } from "../runtime-integration/index.js";

export type AgentPolicyInputFile = {
  defaults?: {
    workload_profile?: string;
    preference_mode?: string;
    allowed_providers?: string[];
    image_requirement?: string;
    fallback_policy?: {
      allow_backup?: boolean;
      max_fallbacks?: number;
      pinned_primary?: string | null;
      pinned_fallbacks?: string[];
    };
    switching_aggressiveness?: string;
  };
  records?: Array<{
    agent_id: string;
    workload_profile?: string;
    preference_mode?: string;
    allowed_providers?: string[];
    image_requirement?: string;
    fallback_policy?: {
      allow_backup?: boolean;
      max_fallbacks?: number;
      pinned_primary?: string | null;
      pinned_fallbacks?: string[];
    };
    switching_aggressiveness?: string;
  }>;
};

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

export function resolveProjectPath(...segments: string[]): string {
  return resolve(resolveProjectRoot(), ...segments);
}

function resolveArtifactPath(explicitPath: string | undefined, fallbackSegments: string[]): string {
  if (explicitPath) {
    return resolve(explicitPath);
  }
  return resolveProjectPath(...fallbackSegments);
}

async function readJson5File<T>(path: string): Promise<T> {
  const raw = await readFile(path, "utf8");
  return JSON5.parse(raw) as T;
}

export async function loadRuntimeContextArtifact(explicitPath?: string): Promise<{ path: string; artifact: RuntimeContextArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "runtime_context.latest.json"]);
  return {
    path,
    artifact: await readJson5File<RuntimeContextArtifact>(path),
  };
}

export async function loadAgentPolicyArtifact(explicitPath?: string): Promise<{ path: string; artifact: AgentPolicyArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "agent_policies.latest.json"]);
  return {
    path,
    artifact: await readJson5File<AgentPolicyArtifact>(path),
  };
}

export async function loadPromotionArtifact(explicitPath?: string): Promise<{ path: string; artifact: PromotionArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "promotion.latest.json"]);
  return {
    path,
    artifact: await readJson5File<PromotionArtifact>(path),
  };
}

export async function loadRegistryArtifact(explicitPath?: string): Promise<{ path: string; artifact: RegistryArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "models.registry.latest.json"]);
  return {
    path,
    artifact: await readJson5File<RegistryArtifact>(path),
  };
}

export async function loadRoutingArtifact(explicitPath?: string): Promise<{ path: string; artifact: RoutingArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "routing.latest.json"]);
  return {
    path,
    artifact: await readJson5File<RoutingArtifact>(path),
  };
}

export async function loadStatusArtifact(explicitPath?: string): Promise<{ path: string; artifact: StatusArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "status.latest.json"]);
  return {
    path,
    artifact: await readJson5File<StatusArtifact>(path),
  };
}

export async function loadOptionalOpenClawModelDefinitionsArtifact(
  explicitPath?: string,
): Promise<{ path: string; artifact: OpenClawModelDefinitionsArtifact } | null> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "openclaw.model_definitions.latest.json"]);
  try {
    const artifact = await readJson5File<OpenClawModelDefinitionsArtifact>(path);
    return {
      path,
      artifact: normalizeOpenClawModelDefinitionsArtifact(artifact),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT" && !explicitPath) {
      return null;
    }
    throw error;
  }
}

export async function loadCapabilityProfilesInputFile(path: string): Promise<CapabilityProfile[]> {
  const resolvedPath = resolve(path);
  const parsed = await readJson5File<unknown>(resolvedPath);
  const records = (() => {
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === "object") {
      if (Array.isArray((parsed as { models?: unknown[] }).models)) {
        return (parsed as { models: unknown[] }).models;
      }
      if (Array.isArray((parsed as { profiles?: unknown[] }).profiles)) {
        return (parsed as { profiles: unknown[] }).profiles;
      }
    }
    throw new Error(`Capability profile file ${resolvedPath} must contain an array, { models: [...] }, or { profiles: [...] } payload.`);
  })();

  return records.map((record, index) => {
    try {
      return CapabilityProfileSchema.parse(record);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Capability profile file ${resolvedPath} contains an invalid record at index ${index}: ${message}`);
    }
  });
}

export async function loadAgentPolicyInputFile(path: string): Promise<AgentPolicyInputFile> {
  const resolvedPath = resolve(path);
  try {
    return await readJson5File<AgentPolicyInputFile>(resolvedPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse agent policy input file ${resolvedPath}: ${message}`);
  }
}

export async function loadNvidiaDiscoveryInputFile(path: string): Promise<NvidiaDiscoveryMetadata[] | { inventory: NvidiaDiscoveryMetadata[] } | { metadata: NvidiaDiscoveryMetadata[] }> {
  const resolvedPath = resolve(path);
  try {
    return await readJson5File<NvidiaDiscoveryMetadata[] | { inventory: NvidiaDiscoveryMetadata[] } | { metadata: NvidiaDiscoveryMetadata[] }>(resolvedPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse NVIDIA discovery input file ${resolvedPath}: ${message}`);
  }
}
