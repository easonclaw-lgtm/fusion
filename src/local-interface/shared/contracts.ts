import type { DiscoveryAdvisoryArtifact } from "../../ai-discovery-advisory/types.js";
import type { OpenClawModelDefinitionsArtifact } from "../../model-definitions/types.js";
import type { PromotionArtifact } from "../../promotion/types.js";
import type { RegistryArtifact } from "../../registry/types.js";
import type { RoutingArtifact } from "../../routing/types.js";
import type { RuntimeContextArtifact } from "../../runtime-context/types.js";
import type {
  RuntimeIntegrationAction,
  RuntimeSwitchAction,
  StatusArtifact,
} from "../../runtime-integration/types.js";
import type { AgentPolicyArtifact } from "../../agent-policy/types.js";
import type { EvaluationArtifact, ScoreArtifact } from "../../evaluation/types.js";
import type { TelemetryArtifact, TelemetryRecord } from "../../telemetry/types.js";

export type ArtifactRole = "canonical" | "derived/operator-facing" | "advisory-only" | "audit/history";
export type ArtifactAudience = "machine-facing" | "operator-facing" | "operator-facing with structured machine readability";
export type ArtifactFormat = "json" | "jsonl";
export type ArtifactFreshness = "fresh" | "aging" | "stale" | "missing";

export type KnownArtifactDefinition = {
  id: string;
  label: string;
  relativePath: string;
  format: ArtifactFormat;
  role: ArtifactRole;
  audience: ArtifactAudience;
  description: string;
  intendedConsumers: string[];
  nonResponsibilities: string[];
};

export type ArtifactInventoryEntry = KnownArtifactDefinition & {
  absolutePath: string;
  present: boolean;
  modifiedAt: string | null;
  generatedAt: string | null;
  freshness: ArtifactFreshness;
  identity: string | null;
  summary: string | null;
  error: string | null;
  byteSize: number | null;
};

export type ArtifactDetailResponse = {
  artifact: ArtifactInventoryEntry;
  raw: unknown | null;
  recentEntries: unknown[];
  totalEntryCount: number | null;
};

export type OverviewResponse = {
  projectRoot: string;
  generatedAt: string;
  artifactSummary: {
    total: number;
    present: number;
    missing: number;
    byRole: Array<{
      role: ArtifactRole;
      total: number;
      present: number;
    }>;
  };
  currentRuntimeContextId: string | null;
  latestStatus: {
    generatedAt: string;
    runtimeContextId: string;
    integrationActionCount: number;
    switchActionCount: number;
    knownAgentCount: number;
    activeSessionCount: number;
  } | null;
  recentAudits: {
    integrationCount: number;
    switchCount: number;
    latestIntegrationAt: string | null;
    latestSwitchAt: string | null;
  };
  advisory: {
    present: boolean;
    runStatus: string | null;
    disagreementCount: number | null;
  };
  highlightedArtifacts: ArtifactInventoryEntry[];
};

export type BootstrapInputDefinition = {
  id: string;
  label: string;
  description: string;
  required: boolean;
  placeholder: string;
  suggestedValue?: string | null;
};

export type BootstrapActionId =
  | "runtime-context-snapshot"
  | "agent-policy-build"
  | "model-definitions-build"
  | "integration-plan";

export type BootstrapActionStatus = "runnable" | "needs-input" | "blocked";

export type BootstrapActionState = {
  id: BootstrapActionId;
  label: string;
  description: string;
  commandSummary: string;
  requiredInputs: BootstrapInputDefinition[];
  status: BootstrapActionStatus;
  blockedReason: string | null;
  prerequisiteArtifacts: string[];
};

export type BootstrapExecutionLogEntry = {
  actionId: BootstrapActionId;
  label: string;
  projectRoot: string;
  argv: string[];
  startedAt: string;
  finishedAt: string;
  succeeded: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
};

export type BootstrapStateResponse = {
  generatedAt: string;
  projectRoot: string;
  rootValid: boolean;
  rootValidationError: string | null;
  artifactMissingCount: number;
  actions: BootstrapActionState[];
  recentExecutions: BootstrapExecutionLogEntry[];
};

export type BootstrapActionRequest = {
  inputs?: Record<string, string | undefined>;
};

export type BootstrapActionResponse = {
  generatedAt: string;
  action: BootstrapExecutionLogEntry;
  bootstrap: BootstrapStateResponse;
};

export type BootstrapRootSelectionRequest = {
  projectRoot: string;
};

export type BootstrapRootSelectionResponse = {
  generatedAt: string;
  bootstrap: BootstrapStateResponse;
};

export type ArtifactsResponse = {
  generatedAt: string;
  projectRoot: string;
  artifacts: ArtifactInventoryEntry[];
};

export type StatusResponse = {
  generatedAt: string;
  artifact: ArtifactInventoryEntry;
  status: StatusArtifact | null;
};

export type AuditKind = "integration" | "switch";

export type AuditResponse = {
  generatedAt: string;
  kind: AuditKind;
  artifact: ArtifactInventoryEntry;
  recentEntries: RuntimeIntegrationAction[] | RuntimeSwitchAction[];
  totalEntryCount: number;
};

export type AdvisoryResponse = {
  generatedAt: string;
  artifact: ArtifactInventoryEntry;
  advisory: DiscoveryAdvisoryArtifact | null;
};

export type ArtifactRawPayload =
  | RegistryArtifact
  | EvaluationArtifact
  | ScoreArtifact
  | TelemetryArtifact
  | RuntimeContextArtifact
  | AgentPolicyArtifact
  | PromotionArtifact
  | RoutingArtifact
  | OpenClawModelDefinitionsArtifact
  | StatusArtifact
  | DiscoveryAdvisoryArtifact
  | TelemetryRecord[];
