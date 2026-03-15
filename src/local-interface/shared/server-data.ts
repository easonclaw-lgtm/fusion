import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import JSON5 from "json5";
import type {
  AdvisoryResponse,
  ArtifactDetailResponse,
  ArtifactFreshness,
  ArtifactInventoryEntry,
  ArtifactRawPayload,
  ArtifactsResponse,
  AuditKind,
  AuditResponse,
  OverviewResponse,
  StatusResponse,
} from "./contracts.js";
import { KNOWN_ARTIFACTS, getArtifactDefinition } from "./artifact-definitions.js";
import type { StatusArtifact, RuntimeIntegrationAction, RuntimeSwitchAction } from "../../runtime-integration/types.js";
import type { DiscoveryAdvisoryArtifact } from "../../ai-discovery-advisory/types.js";
import type { PromotionArtifact } from "../../promotion/types.js";
import type { RoutingArtifact } from "../../routing/types.js";
import type { OpenClawModelDefinitionsArtifact } from "../../model-definitions/types.js";

const FRESH_MS = 60 * 60 * 1000;
const AGING_MS = 24 * 60 * 60 * 1000;
const DETAIL_JSONL_LIMIT = 25;
const OVERVIEW_HIGHLIGHT_IDS = ["runtime-context", "status", "promotion", "routing", "model-definitions"] as const;

export function resolveProjectRoot(projectRoot?: string): string {
  return resolve(projectRoot ?? process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolveArtifactPath(relativePath: string, projectRoot?: string): string {
  return resolve(resolveProjectRoot(projectRoot), relativePath);
}

function classifyFreshness(referenceTime: string | null, modifiedAt: string | null): ArtifactFreshness {
  const candidate = referenceTime ?? modifiedAt;
  if (!candidate) {
    return "missing";
  }
  const age = Date.now() - Date.parse(candidate);
  if (!Number.isFinite(age)) {
    return "aging";
  }
  if (age <= FRESH_MS) {
    return "fresh";
  }
  if (age <= AGING_MS) {
    return "aging";
  }
  return "stale";
}

function extractGeneratedAt(payload: unknown): string | null {
  if (payload && typeof payload === "object" && typeof (payload as { generated_at?: unknown }).generated_at === "string") {
    return (payload as { generated_at: string }).generated_at;
  }
  return null;
}

function extractIdentity(id: string, payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const record = payload as Record<string, unknown>;
  switch (id) {
    case "runtime-context":
      return typeof record.runtime_context_id === "string" ? record.runtime_context_id : null;
    case "status":
      return typeof record.runtime_context_id === "string" ? record.runtime_context_id : null;
    case "ai-advisory":
      return typeof record.advisory_run_id === "string" ? record.advisory_run_id : null;
    default:
      return null;
  }
}

function summarizeJsonArtifact(id: string, payload: ArtifactRawPayload | unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

    const record = payload as Record<string, unknown>;
  switch (id) {
    case "registry":
      return `${Array.isArray(record.providers) ? record.providers.length : 0} providers, ${Array.isArray(record.models) ? record.models.length : 0} models, ${Array.isArray(record.offerings) ? record.offerings.length : 0} offerings`;
    case "evaluation": {
      const evaluations = Array.isArray(record.evaluations) ? record.evaluations as Array<{ workload_coverage?: { supported_workload_ids?: unknown[] } }> : [];
      const supportedWorkloadCount = evaluations.reduce((sum, row) => {
        const supported = Array.isArray(row.workload_coverage?.supported_workload_ids)
          ? row.workload_coverage?.supported_workload_ids.length ?? 0
          : 0;
        return sum + supported;
      }, 0);
      return `${evaluations.length} evaluation rows, ${supportedWorkloadCount} supported workload entries`;
    }
    case "scores":
      return `${Array.isArray(record.scores) ? record.scores.length : 0} workload scores`;
    case "telemetry":
      return `${Array.isArray(record.rollups) ? record.rollups.length : 0} telemetry rollups`;
    case "runtime-context":
      return `${Array.isArray(record.registered_model_ids) ? record.registered_model_ids.length : 0} registered models, ${Array.isArray(record.agent_bindings) ? record.agent_bindings.length : 0} agents, ${Array.isArray(record.active_sessions) ? record.active_sessions.length : 0} sessions`;
    case "agent-policies":
      return `${Array.isArray(record.policies) ? record.policies.length : 0} agent records`;
    case "promotion": {
      const poolCounts = record.pool_counts as Record<string, number> | undefined;
      const rows = Array.isArray(record.rows) ? record.rows as Array<{ workload_coverage?: { unknown_workload_ids?: unknown[] } }> : [];
      const partialCoverageCount = rows.filter((row) =>
        Array.isArray(row.workload_coverage?.unknown_workload_ids) && (row.workload_coverage?.unknown_workload_ids.length ?? 0) > 0
      ).length;
      return `${poolCounts?.active ?? 0} active, ${poolCounts?.backup ?? 0} backup, ${poolCounts?.candidate ?? 0} candidate, ${partialCoverageCount} partial`;
    }
    case "routing": {
      const decisions = Array.isArray(record.decisions) ? record.decisions as Array<{ selected_offering_id?: string | null }> : [];
      const noSelectionCount = decisions.filter((decision) => decision.selected_offering_id == null).length;
      return `${decisions.length} routing decisions, ${noSelectionCount} no-selection`;
    }
    case "model-definitions": {
      const summary = record.summary as { model_count?: number } | undefined;
      return `${summary?.model_count ?? 0} model definitions`;
    }
    case "status": {
      const summary = record.summary as { integration_action_count?: number; switch_action_count?: number } | undefined;
      return `${summary?.integration_action_count ?? 0} integration actions, ${summary?.switch_action_count ?? 0} switch actions`;
    }
    case "ai-advisory": {
      const summary = record.summary as { disagreement_count?: number; advised_count?: number } | undefined;
      return `${summary?.advised_count ?? 0} advised rows, ${summary?.disagreement_count ?? 0} disagreements`;
    }
    default:
      return null;
  }
}

function summarizeJsonlArtifact(lineCount: number, lastEntry: unknown): string {
  const createdAt =
    lastEntry && typeof lastEntry === "object" && typeof (lastEntry as { created_at?: unknown }).created_at === "string"
      ? (lastEntry as { created_at: string }).created_at
      : null;
  return createdAt ? `${lineCount} records, latest ${createdAt}` : `${lineCount} records`;
}

async function inspectArtifact(id: string, projectRoot?: string): Promise<ArtifactInventoryEntry> {
  const definition = getArtifactDefinition(id);
  if (!definition) {
    throw new Error(`Unknown local-interface artifact id: ${id}`);
  }

  const absolutePath = resolveArtifactPath(definition.relativePath, projectRoot);
  try {
    const fileStat = await stat(absolutePath);
    const modifiedAt = fileStat.mtime.toISOString();

    if (definition.format === "json") {
      try {
        const raw = await readFile(absolutePath, "utf8");
        const payload = JSON5.parse(raw) as ArtifactRawPayload;
        const generatedAt = extractGeneratedAt(payload);
        return {
          ...definition,
          absolutePath,
          present: true,
          modifiedAt,
          generatedAt,
          freshness: classifyFreshness(generatedAt, modifiedAt),
          identity: extractIdentity(id, payload),
          summary: summarizeJsonArtifact(id, payload),
          error: null,
          byteSize: fileStat.size,
        };
      } catch (error) {
        return {
          ...definition,
          absolutePath,
          present: true,
          modifiedAt,
          generatedAt: null,
          freshness: classifyFreshness(null, modifiedAt),
          identity: null,
          summary: null,
          error: error instanceof Error ? error.message : String(error),
          byteSize: fileStat.size,
        };
      }
    }

    const raw = await readFile(absolutePath, "utf8");
    const lines = raw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const parsed = lines.map((line) => JSON5.parse(line) as unknown);
    const lastEntry = parsed.at(-1) ?? null;
    const generatedAt =
      lastEntry && typeof lastEntry === "object" && typeof (lastEntry as { created_at?: unknown }).created_at === "string"
        ? (lastEntry as { created_at: string }).created_at
        : modifiedAt;

    return {
      ...definition,
      absolutePath,
      present: true,
      modifiedAt,
      generatedAt,
      freshness: classifyFreshness(generatedAt, modifiedAt),
      identity: null,
      summary: summarizeJsonlArtifact(lines.length, lastEntry),
      error: null,
      byteSize: fileStat.size,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      return {
        ...definition,
        absolutePath,
        present: false,
        modifiedAt: null,
        generatedAt: null,
        freshness: "missing",
        identity: null,
        summary: null,
        error: error instanceof Error ? error.message : String(error),
        byteSize: null,
      };
    }

    return {
      ...definition,
      absolutePath,
      present: false,
      modifiedAt: null,
      generatedAt: null,
      freshness: "missing",
      identity: null,
      summary: null,
      error: null,
      byteSize: null,
    };
  }
}

export async function readArtifactsInventory(projectRoot?: string): Promise<ArtifactInventoryEntry[]> {
  return Promise.all(KNOWN_ARTIFACTS.map((artifact) => inspectArtifact(artifact.id, projectRoot)));
}

export async function readArtifactDetail(id: string, projectRoot?: string): Promise<ArtifactDetailResponse> {
  const artifact = await inspectArtifact(id, projectRoot);
  if (!artifact.present || artifact.error) {
    return {
      artifact,
      raw: null,
      recentEntries: [],
      totalEntryCount: null,
    };
  }

  if (artifact.format === "json") {
    const raw = JSON5.parse(await readFile(artifact.absolutePath, "utf8")) as ArtifactRawPayload;
    return {
      artifact,
      raw,
      recentEntries: [],
      totalEntryCount: null,
    };
  }

  const lines = (await readFile(artifact.absolutePath, "utf8"))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON5.parse(line) as unknown);

  return {
    artifact,
    raw: null,
    recentEntries: lines.slice(-DETAIL_JSONL_LIMIT).reverse(),
    totalEntryCount: lines.length,
  };
}

export async function readArtifactsResponse(projectRoot?: string): Promise<ArtifactsResponse> {
  return {
    generatedAt: new Date().toISOString(),
    projectRoot: resolveProjectRoot(projectRoot),
    artifacts: await readArtifactsInventory(projectRoot),
  };
}

export async function readStatusResponse(projectRoot?: string): Promise<StatusResponse> {
  const detail = await readArtifactDetail("status", projectRoot);
  return {
    generatedAt: new Date().toISOString(),
    artifact: detail.artifact,
    status: (detail.raw as StatusArtifact | null) ?? null,
  };
}

export async function readAuditResponse(kind: AuditKind, projectRoot?: string): Promise<AuditResponse> {
  const artifactId = kind === "integration" ? "integration-audit" : "switch-audit";
  const detail = await readArtifactDetail(artifactId, projectRoot);
  return {
    generatedAt: new Date().toISOString(),
    kind,
    artifact: detail.artifact,
    recentEntries: (detail.recentEntries as RuntimeIntegrationAction[] | RuntimeSwitchAction[]) ?? [],
    totalEntryCount: detail.totalEntryCount ?? 0,
  };
}

export async function readAdvisoryResponse(projectRoot?: string): Promise<AdvisoryResponse> {
  const detail = await readArtifactDetail("ai-advisory", projectRoot);
  return {
    generatedAt: new Date().toISOString(),
    artifact: detail.artifact,
    advisory: (detail.raw as DiscoveryAdvisoryArtifact | null) ?? null,
  };
}

export async function readOverviewResponse(projectRoot?: string): Promise<OverviewResponse> {
  const generatedAt = new Date().toISOString();
  const artifacts = await readArtifactsInventory(projectRoot);
  const statusResponse = await readStatusResponse(projectRoot);
  const integrationAudit = await readAuditResponse("integration", projectRoot);
  const switchAudit = await readAuditResponse("switch", projectRoot);
  const advisoryResponse = await readAdvisoryResponse(projectRoot);
  const runtimeContextArtifact = artifacts.find((artifact) => artifact.id === "runtime-context") ?? null;

  const byRole = (["canonical", "derived/operator-facing", "advisory-only", "audit/history"] as const).map((role) => {
    const matching = artifacts.filter((artifact) => artifact.role === role);
    return {
      role,
      total: matching.length,
      present: matching.filter((artifact) => artifact.present).length,
    };
  });

  return {
    projectRoot: resolveProjectRoot(projectRoot),
    generatedAt,
    artifactSummary: {
      total: artifacts.length,
      present: artifacts.filter((artifact) => artifact.present).length,
      missing: artifacts.filter((artifact) => !artifact.present).length,
      byRole,
    },
    currentRuntimeContextId: statusResponse.status?.runtime_context_id ?? runtimeContextArtifact?.identity ?? null,
    latestStatus: statusResponse.status
      ? {
          generatedAt: statusResponse.status.generated_at,
          runtimeContextId: statusResponse.status.runtime_context_id,
          integrationActionCount: statusResponse.status.summary.integration_action_count,
          switchActionCount: statusResponse.status.summary.switch_action_count,
          knownAgentCount: statusResponse.status.summary.known_agent_count,
          activeSessionCount: statusResponse.status.summary.active_session_count,
        }
      : null,
    recentAudits: {
      integrationCount: integrationAudit.totalEntryCount,
      switchCount: switchAudit.totalEntryCount,
      latestIntegrationAt:
        integrationAudit.recentEntries[0] && typeof integrationAudit.recentEntries[0] === "object"
          ? ((integrationAudit.recentEntries[0] as { created_at?: string }).created_at ?? null)
          : null,
      latestSwitchAt:
        switchAudit.recentEntries[0] && typeof switchAudit.recentEntries[0] === "object"
          ? ((switchAudit.recentEntries[0] as { created_at?: string }).created_at ?? null)
          : null,
      },
    advisory: {
      present: advisoryResponse.artifact.present,
      runStatus: advisoryResponse.advisory?.run_status ?? null,
      disagreementCount: advisoryResponse.advisory?.summary.disagreement_count ?? null,
    },
    highlightedArtifacts: artifacts.filter((artifact) =>
      OVERVIEW_HIGHLIGHT_IDS.includes(artifact.id as (typeof OVERVIEW_HIGHLIGHT_IDS)[number]),
    ),
  };
}

export function summarizePromotionDrilldown(promotion: PromotionArtifact | null): string[] {
  if (!promotion) {
    return [];
  }
  return [
    `active: ${promotion.pool_counts.active}`,
    `backup: ${promotion.pool_counts.backup}`,
    `candidate: ${promotion.pool_counts.candidate}`,
    `quarantine: ${promotion.pool_counts.quarantine}`,
  ];
}

export function summarizeRoutingDrilldown(routing: RoutingArtifact | null): string[] {
  if (!routing) {
    return [];
  }
  return routing.decisions.slice(0, 6).map((decision) => {
    const target = decision.selected_model_id ?? "none";
    return `${decision.workload_id}: ${target} (${decision.fallback_chain.length} fallbacks)`;
  });
}

export function summarizeModelDefinitionsDrilldown(modelDefinitions: OpenClawModelDefinitionsArtifact | null): string[] {
  if (!modelDefinitions) {
    return [];
  }
  return modelDefinitions.rows.slice(0, 6).map((row) => `${row.model_id} (${row.provider_id})`);
}
