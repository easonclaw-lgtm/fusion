import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import JSON5 from "json5";
import { CapabilityProfileSchema, type CapabilityProfile } from "../core/capability_profile.js";
import type { NvidiaDiscoveryMetadata } from "../discovery-nvidia/index.js";
import type {
  ArtificialAnalysisEvidenceArtifact,
  NvidiaModelCardEvidenceArtifact,
  SemanticAnalysisEvidenceInputArtifact,
  SemanticAnalysisEvidenceInputRecord,
  SemanticAnalysisEvidenceArtifact,
} from "../evaluation-evidence/index.js";
import type {
  EvaluationInputRecord,
  EvaluationInputSourceArtifact,
  ScoreArtifact,
} from "../evaluation/index.js";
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
import type { TelemetryArtifact, TelemetryInputSourceArtifact, TelemetryRecordInput } from "../telemetry/index.js";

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

export async function loadScoreArtifact(explicitPath?: string): Promise<{ path: string; artifact: ScoreArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "models.scores.latest.json"]);
  return {
    path,
    artifact: await readJson5File<ScoreArtifact>(path),
  };
}

export async function loadRoutingArtifact(explicitPath?: string): Promise<{ path: string; artifact: RoutingArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "routing.latest.json"]);
  return {
    path,
    artifact: await readJson5File<RoutingArtifact>(path),
  };
}

export async function loadTelemetryArtifact(explicitPath?: string): Promise<{ path: string; artifact: TelemetryArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "telemetry.latest.json"]);
  return {
    path,
    artifact: await readJson5File<TelemetryArtifact>(path),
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

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isWrappedEvaluationInputArtifact(value: unknown): value is EvaluationInputSourceArtifact {
  return Boolean(value)
    && typeof value === "object"
    && (value as { artifact_type?: unknown }).artifact_type === "fusion.evaluation_input.v1";
}

function validateWrappedEvaluationInputArtifact(
  artifact: EvaluationInputSourceArtifact,
  resolvedPath: string,
): EvaluationInputRecord[] {
  if (!isNonEmptyString(artifact.generated_at)) {
    throw new Error(
      `Evaluation input file ${resolvedPath} with artifact_type "fusion.evaluation_input.v1" must include a non-empty generated_at string.`,
    );
  }
  if (!artifact.producer || typeof artifact.producer !== "object") {
    throw new Error(
      `Evaluation input file ${resolvedPath} with artifact_type "fusion.evaluation_input.v1" must include a producer object.`,
    );
  }
  if (!isNonEmptyString(artifact.producer.name)) {
    throw new Error(
      `Evaluation input file ${resolvedPath} with artifact_type "fusion.evaluation_input.v1" must include producer.name.`,
    );
  }
  if (!isNonEmptyString(artifact.producer.kind)) {
    throw new Error(
      `Evaluation input file ${resolvedPath} with artifact_type "fusion.evaluation_input.v1" must include producer.kind.`,
    );
  }
  if (!Array.isArray(artifact.records)) {
    throw new Error(
      `Evaluation input file ${resolvedPath} with artifact_type "fusion.evaluation_input.v1" must include a records array.`,
    );
  }
  return artifact.records;
}

export async function loadEvaluationInputFile(path: string): Promise<EvaluationInputRecord[]> {
  const resolvedPath = resolve(path);
  let parsed: unknown;
  try {
    parsed = await readJson5File<unknown>(resolvedPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse evaluation input file ${resolvedPath}: ${message}`);
  }

  if (Array.isArray(parsed)) {
    return parsed as EvaluationInputRecord[];
  }
  if (parsed && typeof parsed === "object") {
    if (isWrappedEvaluationInputArtifact(parsed)) {
      return validateWrappedEvaluationInputArtifact(parsed, resolvedPath);
    }
    if (Array.isArray((parsed as { records?: unknown[] }).records)) {
      return (parsed as { records: EvaluationInputRecord[] }).records;
    }
    if (Array.isArray((parsed as { evaluations?: unknown[] }).evaluations)) {
      return (parsed as { evaluations: EvaluationInputRecord[] }).evaluations;
    }
  }

  throw new Error(
    `Evaluation input file ${resolvedPath} must contain a fusion.evaluation_input.v1 artifact, an array, { records: [...] }, or { evaluations: [...] } payload.`,
  );
}

export async function loadNvidiaModelCardEvidenceArtifact(
  explicitPath?: string,
): Promise<{ path: string; artifact: NvidiaModelCardEvidenceArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "evaluation.nvidia_model_card_evidence.latest.json"]);
  return {
    path,
    artifact: await readJson5File<NvidiaModelCardEvidenceArtifact>(path),
  };
}

export async function loadArtificialAnalysisEvidenceArtifact(
  explicitPath?: string,
): Promise<{ path: string; artifact: ArtificialAnalysisEvidenceArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "evaluation.artificial_analysis_evidence.latest.json"]);
  return {
    path,
    artifact: await readJson5File<ArtificialAnalysisEvidenceArtifact>(path),
  };
}

export async function loadSemanticAnalysisEvidenceArtifact(
  explicitPath?: string,
): Promise<{ path: string; artifact: SemanticAnalysisEvidenceArtifact }> {
  const path = resolveArtifactPath(explicitPath, ["outputs", "evaluation.semantic_analysis_evidence.latest.json"]);
  return {
    path,
    artifact: await readJson5File<SemanticAnalysisEvidenceArtifact>(path),
  };
}

export async function loadSemanticAnalysisInputFile(
  path: string,
): Promise<SemanticAnalysisEvidenceInputArtifact | { records: SemanticAnalysisEvidenceInputRecord[] } | SemanticAnalysisEvidenceInputRecord[]> {
  const resolvedPath = resolve(path);
  try {
    return await readJson5File<
      SemanticAnalysisEvidenceInputArtifact
      | { records: SemanticAnalysisEvidenceInputRecord[] }
      | SemanticAnalysisEvidenceInputRecord[]
    >(resolvedPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse semantic analysis input file ${resolvedPath}: ${message}`);
  }
}

export async function loadTelemetryInputFile(path: string): Promise<TelemetryRecordInput[]> {
  const resolvedPath = resolve(path);
  let parsed: unknown;
  try {
    parsed = await readJson5File<unknown>(resolvedPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse telemetry input file ${resolvedPath}: ${message}`);
  }

  if (Array.isArray(parsed)) {
    return parsed as TelemetryRecordInput[];
  }
  if (parsed && typeof parsed === "object") {
    if (
      (parsed as { artifact_type?: unknown }).artifact_type === "fusion.telemetry_input.v1"
    ) {
      const artifact = parsed as TelemetryInputSourceArtifact;
      if (!isNonEmptyString(artifact.generated_at)) {
        throw new Error(
          `Telemetry input file ${resolvedPath} with artifact_type "fusion.telemetry_input.v1" must include a non-empty generated_at string.`,
        );
      }
      if (!artifact.producer || typeof artifact.producer !== "object") {
        throw new Error(
          `Telemetry input file ${resolvedPath} with artifact_type "fusion.telemetry_input.v1" must include a producer object.`,
        );
      }
      if (!isNonEmptyString(artifact.producer.name)) {
        throw new Error(
          `Telemetry input file ${resolvedPath} with artifact_type "fusion.telemetry_input.v1" must include producer.name.`,
        );
      }
      if (!isNonEmptyString(artifact.producer.kind)) {
        throw new Error(
          `Telemetry input file ${resolvedPath} with artifact_type "fusion.telemetry_input.v1" must include producer.kind.`,
        );
      }
      if (!Array.isArray(artifact.records)) {
        throw new Error(
          `Telemetry input file ${resolvedPath} with artifact_type "fusion.telemetry_input.v1" must include a records array.`,
        );
      }
      return artifact.records;
    }
    if (Array.isArray((parsed as { records?: unknown[] }).records)) {
      return (parsed as { records: TelemetryRecordInput[] }).records;
    }
    if (Array.isArray((parsed as { telemetry?: unknown[] }).telemetry)) {
      return (parsed as { telemetry: TelemetryRecordInput[] }).telemetry;
    }
  }

  throw new Error(
    `Telemetry input file ${resolvedPath} must contain a fusion.telemetry_input.v1 artifact, an array, { records: [...] }, or { telemetry: [...] } payload.`,
  );
}
