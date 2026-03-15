import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAiDiscoveryAdvisoryArtifact,
  createFakeAiDiscoveryAdvisoryBackend,
  createGeminiAiDiscoveryAdvisoryBackend,
  writeAiDiscoveryAdvisoryArtifact,
} from "../ai-discovery-advisory/index.js";
import {
  buildAgentPolicyArtifact,
  writeAgentPolicyArtifact,
  type AgentPolicyDefaultsInput,
  type AgentPolicyInputRecord,
} from "../agent-policy/index.js";
import {
  buildOpenClawModelDefinitionsArtifact,
  type OpenClawModelDefinitionsArtifact,
  writeOpenClawModelDefinitionsArtifact,
} from "../model-definitions/index.js";
import {
  buildNvidiaDiscoveryMappedResult,
  fetchNvidiaDiscoveryMetadata,
  normalizeNvidiaDiscoveryMetadataEntries,
} from "../discovery-nvidia/index.js";
import {
  buildEvaluationArtifact,
  computeWorkloadOfferingScores,
  writeEvaluationArtifact,
  writeScoreArtifact,
} from "../evaluation/index.js";
import {
  buildArtificialAnalysisEvidenceArtifact,
  buildEvaluationInputSourceArtifactFromEvidence,
  fetchArtificialAnalysisApiModels,
  fetchArtificialAnalysisPageEvidenceMap,
  buildNvidiaModelCardEvidenceArtifact,
  fetchNvidiaModelCardPageEvidenceMap,
  buildSemanticAnalysisEvidenceArtifact,
  normalizeSemanticAnalysisEvidenceInput,
  writeArtificialAnalysisEvidenceArtifact,
  writeEvaluationInputSourceArtifact,
  writeNvidiaModelCardEvidenceArtifact,
  writeSemanticAnalysisEvidenceArtifact,
} from "../evaluation-evidence/index.js";
import {
  buildSemanticAnalysisEvidenceInputFromNvidiaEvidence,
  createFakeSemanticAnalysisBackend,
  createGeminiSemanticAnalysisBackend,
} from "../evaluation-semantic-producer/index.js";
import {
  buildRegistryArtifact,
  writeRegistryArtifact,
} from "../registry/index.js";
import {
  loadAgentPolicyArtifact,
  loadAgentPolicyInputFile,
  loadArtificialAnalysisEvidenceArtifact,
  loadCapabilityProfilesInputFile,
  loadEvaluationInputFile,
  loadNvidiaModelCardEvidenceArtifact,
  loadNvidiaDiscoveryInputFile,
  loadOptionalOpenClawModelDefinitionsArtifact,
  loadPromotionArtifact,
  loadRegistryArtifact,
  loadScoreArtifact,
  loadSemanticAnalysisEvidenceArtifact,
  loadSemanticAnalysisInputFile,
  loadTelemetryArtifact,
  loadTelemetryInputFile,
  loadRoutingArtifact,
  loadRuntimeContextArtifact,
  loadStatusArtifact,
} from "./artifacts.js";
import {
  buildPromotionArtifact,
  writePromotionArtifact,
} from "../promotion/index.js";
import {
  appendRoutingDecisionLog,
  buildRoutingArtifact,
  writeRoutingArtifact,
} from "../routing/index.js";
import {
  appendIntegrationActions,
  appendSwitchActions,
  applyRuntimeIntegrationPlan,
  buildRuntimeIntegrationPlan,
  writeStatusArtifact,
} from "../runtime-integration/index.js";
import {
  buildRuntimeContextArtifact,
  writeRuntimeContextArtifact,
} from "../runtime-context/index.js";
import {
  appendTelemetryHistory,
  buildTelemetryArtifact,
  writeTelemetryArtifact,
} from "../telemetry/index.js";
import {
  buildTelemetryInputSourceArtifactFromProbes,
  writeTelemetryInputSourceArtifact,
} from "../telemetry-producer/index.js";
import {
  filterSwitchableSessions,
  loadOpenClawAgents,
  loadOpenClawSessions,
} from "../orchestrators/openclaw/sessions.js";
import {
  readOpenClawConfig,
  writeOpenClawConfig,
  type OpenClawConfigDocument,
} from "../orchestrators/openclaw/config_updater.js";

type CliStdIO = {
  stdout(message: string): void;
  stderr(message: string): void;
};

type ThinCliDeps = {
  readOpenClawConfig: typeof readOpenClawConfig;
  writeOpenClawConfig: typeof writeOpenClawConfig;
  loadOpenClawAgents: typeof loadOpenClawAgents;
  loadOpenClawSessions: typeof loadOpenClawSessions;
  fetchImpl?: typeof fetch;
};

const defaultDeps: ThinCliDeps = {
  readOpenClawConfig,
  writeOpenClawConfig,
  loadOpenClawAgents,
  loadOpenClawSessions,
  fetchImpl: fetch,
};

const defaultIO: CliStdIO = {
  stdout(message: string) {
    process.stdout.write(message);
  },
  stderr(message: string) {
    process.stderr.write(message);
  },
};

function nowIso(): string {
  return new Date().toISOString();
}

function usage(): string {
  return [
    "NVMOD Thin CLI",
    "",
    "Commands:",
    "  runtime-context snapshot --config-path <path> [--cli-path <path>] [--generated-at <iso>] [--json]",
    "  agent-policy build --policy-file <path> [--runtime-context <path>] [--generated-at <iso>] [--json]",
    "  discovery-nvidia build [--input-file <path>] [--catalog-url <url>] [--generated-at <iso>] [--json]",
    "  ai-discovery-advisory build [--input-file <path>] [--catalog-url <url>] [--generated-at <iso>] [--backend fake|gemini] [--max-rows <n>] [--json]",
    "  evaluation-evidence-nvidia build [--input-file <path>] [--catalog-url <url>] [--registry <path>] [--generated-at <iso>] [--json]",
    "  evaluation-evidence-aa build [--api-key-env <name>] [--registry <path>] [--generated-at <iso>] [--json]",
    "  evaluation-evidence-semantic build --input-file <path> [--registry <path>] [--generated-at <iso>] [--json]",
    "  evaluation-semantic-producer build --offering-ids <csv> [--registry <path>] [--nvidia-evidence <path>] [--backend fake|gemini] [--api-key-env <name>] [--model-id <id>] [--generated-at <iso>] [--json]",
    "  evaluation-producer build [--registry <path>] [--nvidia-evidence <path>] [--aa-evidence <path>] [--generated-at <iso>] [--json]",
    "  evaluation build --input-file <path> [--registry <path>] [--generated-at <iso>] [--json]",
    "  telemetry-producer build [--registry <path>] [--offering-ids <csv>] [--timeout-ms <ms>] [--sample-count <n>] [--api-key-env <name>] [--base-url <url>] [--runtime-context-ref <id>] [--generated-at <iso>] [--json]",
    "  telemetry build --input-file <path> [--registry <path>] [--generated-at <iso>] [--json]",
    "  promotion build [--scores <path>] [--telemetry <path>] [--generated-at <iso>] [--json]",
    "  routing build [--scores <path>] [--telemetry <path>] [--promotion <path>] [--generated-at <iso>] [--json]",
    "  model-definitions build --profiles-file <path> [--registry <path>] [--generated-at <iso>] [--json]",
    "  integration plan [--runtime-context <path>] [--agent-policies <path>] [--promotion <path>] [--routing <path>] [--generated-at <iso>] [--json]",
    "  integration apply [--config-path <path>] [--runtime-context <path>] [--agent-policies <path>] [--promotion <path>] [--routing <path>] [--model-definitions <canonical-artifact-path>] [--generated-at <iso>] [--json]",
    "  status [--status <path>] [--json]",
    "",
    "Notes:",
    "  --model-definitions expects the canonical OpenClaw model-definitions artifact shape.",
    "  Legacy rendered definition payloads are not accepted.",
    "",
  ].join("\n");
}

function parseFlags(args: string[]): { positionals: string[]; flags: Map<string, string | true> } {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index]!;
    if (!value.startsWith("--")) {
      positionals.push(value);
      continue;
    }
    const next = args[index + 1];
    if (!next || next.startsWith("--")) {
      flags.set(value, true);
      continue;
    }
    flags.set(value, next);
    index += 1;
  }
  return { positionals, flags };
}

function requireFlag(flags: Map<string, string | true>, name: string): string {
  const value = flags.get(name);
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${name} is required.`);
  }
  return value.trim();
}

function optionalFlag(flags: Map<string, string | true>, name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function hasFlag(flags: Map<string, string | true>, name: string): boolean {
  return flags.get(name) === true;
}

function optionalPositiveIntegerFlag(flags: Map<string, string | true>, name: string): number | undefined {
  const value = optionalFlag(flags, name);
  if (value == null) {
    return undefined;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function optionalCsvFlag(flags: Map<string, string | true>, name: string): string[] | undefined {
  const value = optionalFlag(flags, name);
  if (value == null) {
    return undefined;
  }
  const parts = value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return parts.length > 0 ? parts : undefined;
}

function print(io: CliStdIO, payload: unknown, json: boolean): void {
  if (json) {
    io.stdout(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  if (typeof payload === "string") {
    io.stdout(`${payload}\n`);
    return;
  }
  io.stdout(`${JSON.stringify(payload, null, 2)}\n`);
}

function listAgentIdsFromConfig(config: OpenClawConfigDocument): string[] {
  const list = Array.isArray(config.agents?.list) ? config.agents.list : [];
  return list
    .map((entry: { id?: unknown }) => (typeof entry?.id === "string" ? entry.id.trim() : ""))
    .filter((entry: string) => entry.length > 0)
    .sort((a: string, b: string) => a.localeCompare(b));
}

function normalizePolicyInputRecords(records: AgentPolicyInputRecord[] | undefined): AgentPolicyInputRecord[] {
  return Array.isArray(records) ? records : [];
}

type LoadedIntegrationApplyModelDefinitions = {
  modelDefinitionsArtifact: OpenClawModelDefinitionsArtifact | null;
  sourcePath: string | null;
  sourceMode: "canonical_artifact" | "none";
};

async function loadIntegrationApplyModelDefinitions(
  modelDefinitionsPath: string | undefined,
): Promise<LoadedIntegrationApplyModelDefinitions> {
  if (!modelDefinitionsPath) {
    const loadedArtifact = await loadOptionalOpenClawModelDefinitionsArtifact();
    return {
      modelDefinitionsArtifact: loadedArtifact?.artifact ?? null,
      sourcePath: loadedArtifact?.path ?? null,
      sourceMode: loadedArtifact ? "canonical_artifact" : "none",
    };
  }

  const resolvedPath = resolve(modelDefinitionsPath);
  try {
    const loadedArtifact = await loadOptionalOpenClawModelDefinitionsArtifact(modelDefinitionsPath);
    return {
      modelDefinitionsArtifact: loadedArtifact?.artifact ?? null,
      sourcePath: loadedArtifact?.path ?? resolvedPath,
      sourceMode: "canonical_artifact",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load ${resolvedPath} as the canonical OpenClaw model-definitions artifact. Explicit --model-definitions input now requires the canonical artifact shape; legacy rendered-definition payloads are no longer supported. Parse error: ${message}`,
    );
  }
}

function renderStatusSummary(statusPath: string, status: Awaited<ReturnType<typeof loadStatusArtifact>>["artifact"]): string {
  return [
    "STATUS",
    `  path: ${statusPath}`,
    `  runtime_context_id: ${status.runtime_context_id}`,
    `  registration: ${status.registration.current_model_ids.length} current / ${status.registration.desired_model_ids.length} desired`,
    `  actions: ${status.summary.integration_action_count} integration / ${status.summary.switch_action_count} switch`,
    `  agents: ${status.summary.known_agent_count}`,
    `  sessions: ${status.summary.active_session_count}`,
  ].join("\n");
}

async function runRuntimeContextSnapshot(flags: Map<string, string | true>, deps: ThinCliDeps, io: CliStdIO): Promise<void> {
  const configPath = requireFlag(flags, "--config-path");
  const cliPath = optionalFlag(flags, "--cli-path");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const orchestratorVersion = optionalFlag(flags, "--orchestrator-version");
  const config = await deps.readOpenClawConfig(configPath);
  const configuredAgentIds = listAgentIdsFromConfig(config);
  const liveAgents = await deps.loadOpenClawAgents({ cliPath }).catch(() => []);
  const liveSessions = filterSwitchableSessions(await deps.loadOpenClawSessions({ cliPath }).catch(() => []));
  const observedAgentIds = liveAgents.length > 0
    ? liveAgents.map((entry: { agentId: string }) => entry.agentId).sort((a: string, b: string) => a.localeCompare(b))
    : configuredAgentIds;

  const artifact = buildRuntimeContextArtifact({
    generatedAt,
    orchestratorVersion: orchestratorVersion ?? null,
    configPath,
    config,
    agentIds: observedAgentIds,
    sessions: liveSessions.map((session) => ({
      agent_id: session.agentId,
      session_id: session.sessionId,
      session_key: session.sessionKey,
      current_model: session.model,
      model_provider: session.modelProvider ?? null,
    })),
  });
  const path = await writeRuntimeContextArtifact(artifact);
  print(io, hasFlag(flags, "--json") ? artifact : [
    "RUNTIME CONTEXT SNAPSHOT",
    `  output: ${path}`,
    `  agents: ${artifact.known_agents.length}`,
    `  sessions: ${artifact.active_sessions.length}`,
    `  registered_models: ${artifact.registered_model_ids.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runAgentPolicyBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const policyFile = requireFlag(flags, "--policy-file");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const runtimeContext = await loadRuntimeContextArtifact(optionalFlag(flags, "--runtime-context"));
  const input = await loadAgentPolicyInputFile(policyFile);
  const artifact = buildAgentPolicyArtifact({
    generatedAt,
    runtimeContext: runtimeContext.artifact,
    defaults: input.defaults as AgentPolicyDefaultsInput | undefined,
    records: normalizePolicyInputRecords(input.records as AgentPolicyInputRecord[] | undefined),
  });
  const path = await writeAgentPolicyArtifact(artifact);
  print(io, hasFlag(flags, "--json") ? artifact : [
    "AGENT POLICY BUILD",
    `  input: ${resolve(policyFile)}`,
    `  output: ${path}`,
    `  policies: ${artifact.policies.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runDiscoveryNvidiaBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const inputFile = optionalFlag(flags, "--input-file");
  const catalogUrl = optionalFlag(flags, "--catalog-url");
  const metadata = inputFile
    ? normalizeNvidiaDiscoveryMetadataEntries(await loadNvidiaDiscoveryInputFile(inputFile))
    : await fetchNvidiaDiscoveryMetadata({ url: catalogUrl });
  const mapped = buildNvidiaDiscoveryMappedResult({
    generatedAt,
    metadata,
    inputMode: inputFile ? "snapshot_file" : "live_fetch",
    sourceUrl: inputFile ? resolve(inputFile) : catalogUrl ?? null,
  });
  const registry = buildRegistryArtifact({
    generatedAt: mapped.generated_at,
    records: mapped.records,
  });
  const registryPath = await writeRegistryArtifact(registry);
  print(io, hasFlag(flags, "--json") ? {
    discovery: mapped,
    registry,
    paths: {
      registry: registryPath,
    },
  } : [
    "DISCOVERY NVIDIA BUILD",
    `  input_mode: ${mapped.input_mode}`,
    `  source: ${mapped.source_url ?? "configured_nvidia_catalog_url"}`,
    `  adapter_version: ${mapped.discovery_adapter_version}`,
    `  records: ${mapped.record_count}`,
    `  registry: ${registryPath}`,
    `  providers: ${registry.providers.length}`,
    `  models: ${registry.models.length}`,
    `  offerings: ${registry.offerings.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runAiDiscoveryAdvisoryBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const inputFile = optionalFlag(flags, "--input-file");
  const catalogUrl = optionalFlag(flags, "--catalog-url");
  const backendName = optionalFlag(flags, "--backend") ?? "fake";
  const maxRows = optionalPositiveIntegerFlag(flags, "--max-rows");
  const backend = (() => {
    if (backendName === "fake") {
      return createFakeAiDiscoveryAdvisoryBackend();
    }
    if (backendName === "gemini") {
      return createGeminiAiDiscoveryAdvisoryBackend();
    }
    throw new Error(`Unsupported AI advisory backend "${backendName}". Only "fake" and "gemini" are supported.`);
  })();
  const metadata = inputFile
    ? normalizeNvidiaDiscoveryMetadataEntries(await loadNvidiaDiscoveryInputFile(inputFile))
    : await fetchNvidiaDiscoveryMetadata({ url: catalogUrl });
  const artifact = await buildAiDiscoveryAdvisoryArtifact({
    generatedAt,
    metadata,
    inputMode: inputFile ? "snapshot_file" : "live_fetch",
    sourceUrl: inputFile ? resolve(inputFile) : catalogUrl ?? null,
    backend,
    maxRows,
  });
  const outputPath = await writeAiDiscoveryAdvisoryArtifact(artifact);
  print(io, hasFlag(flags, "--json") ? artifact : [
    "AI DISCOVERY ADVISORY BUILD",
    `  input_mode: ${artifact.input_summary.input_mode}`,
    `  source: ${artifact.input_summary.source_url ?? "configured_nvidia_catalog_url"}`,
    `  backend: ${artifact.advisory_backend.advisory_backend_provider}/${artifact.advisory_backend.advisory_backend_model_id}`,
    `  status: ${artifact.run_status}`,
    `  max_rows: ${maxRows ?? "unlimited"}`,
    `  selected: ${artifact.input_summary.selected_row_count}`,
    `  advised: ${artifact.summary.advised_count}`,
    `  disagreements: ${artifact.summary.disagreement_count}`,
    `  output: ${outputPath}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationEvidenceNvidiaBuild(
  flags: Map<string, string | true>,
  deps: ThinCliDeps,
  io: CliStdIO,
): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const inputFile = optionalFlag(flags, "--input-file");
  const catalogUrl = optionalFlag(flags, "--catalog-url");
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const metadata = inputFile
    ? normalizeNvidiaDiscoveryMetadataEntries(await loadNvidiaDiscoveryInputFile(inputFile))
    : await fetchNvidiaDiscoveryMetadata({ url: catalogUrl, fetchImpl: deps.fetchImpl });
  const pageEvidenceByModelId = await fetchNvidiaModelCardPageEvidenceMap(metadata, deps.fetchImpl ?? fetch);
  const artifact = buildNvidiaModelCardEvidenceArtifact({
    generatedAt,
    registry: registry.artifact,
    metadata,
    inputMode: inputFile ? "snapshot_file" : "live_fetch",
    sourceUrl: inputFile ? resolve(inputFile) : catalogUrl ?? null,
    pageEvidenceByModelId,
  });
  const path = resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd(), "outputs", "evaluation.nvidia_model_card_evidence.latest.json");
  await writeNvidiaModelCardEvidenceArtifact(path, artifact);
  print(io, hasFlag(flags, "--json") ? {
    artifact,
    paths: {
      evidence: path,
    },
  } : [
    "EVALUATION EVIDENCE NVIDIA BUILD",
    `  registry: ${registry.path}`,
    `  input_mode: ${artifact.input_mode}`,
    `  source: ${artifact.source_url ?? "configured_nvidia_catalog_url"}`,
    `  output: ${path}`,
    `  records: ${artifact.record_count}`,
    `  unmapped: ${artifact.unmapped_record_count}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationEvidenceAaBuild(
  flags: Map<string, string | true>,
  deps: ThinCliDeps,
  io: CliStdIO,
): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const apiKeyEnvName = optionalFlag(flags, "--api-key-env") ?? "ARTIFICIAL_ANALYSIS_API_KEY";
  const apiKey = process.env[apiKeyEnvName];
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(`A non-empty ${apiKeyEnvName} value is required for Artificial Analysis evidence.`);
  }

  const apiRecords = await fetchArtificialAnalysisApiModels({
    apiKey,
    fetchImpl: deps.fetchImpl ?? fetch,
  });
  const mappedSlugs = apiRecords
    .filter((record) => {
      const candidates = new Set<string>([
        ...record.host_api_ids,
        record.creator_slug && record.slug ? `${record.creator_slug}/${record.slug}` : "",
      ]);
      return registry.artifact.offerings.some((offering) =>
        candidates.has(offering.model_id) || candidates.has(offering.provider_specific_name),
      );
    })
    .map((record) => record.slug);
  const pageEvidenceBySlug = await fetchArtificialAnalysisPageEvidenceMap(mappedSlugs, deps.fetchImpl ?? fetch);
  const artifact = buildArtificialAnalysisEvidenceArtifact({
    generatedAt,
    registry: registry.artifact,
    apiRecords,
    pageEvidenceBySlug,
  });
  const path = resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd(), "outputs", "evaluation.artificial_analysis_evidence.latest.json");
  await writeArtificialAnalysisEvidenceArtifact(path, artifact);
  print(io, hasFlag(flags, "--json") ? {
    artifact,
    paths: {
      evidence: path,
    },
  } : [
    "EVALUATION EVIDENCE ARTIFICIAL ANALYSIS BUILD",
    `  registry: ${registry.path}`,
    `  api_key_env: ${apiKeyEnvName}`,
    `  output: ${path}`,
    `  records: ${artifact.record_count}`,
    `  unmapped: ${artifact.unmapped_record_count}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationEvidenceSemanticBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const inputFile = requireFlag(flags, "--input-file");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const input = normalizeSemanticAnalysisEvidenceInput(await loadSemanticAnalysisInputFile(inputFile));
  const artifact = buildSemanticAnalysisEvidenceArtifact({
    generatedAt,
    registry: registry.artifact,
    input,
  });
  const path = resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd(), "outputs", "evaluation.semantic_analysis_evidence.latest.json");
  await writeSemanticAnalysisEvidenceArtifact(path, artifact);
  print(io, hasFlag(flags, "--json") ? {
    artifact,
    paths: {
      evidence: path,
    },
  } : [
    "EVALUATION EVIDENCE SEMANTIC BUILD",
    `  registry: ${registry.path}`,
    `  input: ${resolve(inputFile)}`,
    `  output: ${path}`,
    `  records: ${artifact.record_count}`,
    `  producer: ${artifact.adapter.name}/${artifact.adapter.kind}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationSemanticProducerBuild(
  flags: Map<string, string | true>,
  deps: ThinCliDeps,
  io: CliStdIO,
): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const offeringIds = optionalCsvFlag(flags, "--offering-ids");
  if (!offeringIds || offeringIds.length === 0) {
    throw new Error("--offering-ids is required.");
  }
  const backendName = optionalFlag(flags, "--backend") ?? "gemini";
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const nvidiaEvidence = await loadNvidiaModelCardEvidenceArtifact(optionalFlag(flags, "--nvidia-evidence"));
  const modelId = optionalFlag(flags, "--model-id");
  const apiKeyEnv = optionalFlag(flags, "--api-key-env") ?? "GEMINI_API_KEY";
  const backend = (() => {
    if (backendName === "fake") {
      return createFakeSemanticAnalysisBackend();
    }
    if (backendName === "gemini") {
      return createGeminiSemanticAnalysisBackend({
        apiKey: process.env[apiKeyEnv],
        modelId,
        fetchImpl: deps.fetchImpl,
      });
    }
    throw new Error(`Unsupported semantic-analysis backend: ${backendName}`);
  })();
  const result = await buildSemanticAnalysisEvidenceInputFromNvidiaEvidence({
    generatedAt,
    registry: registry.artifact,
    nvidiaEvidencePath: nvidiaEvidence.path,
    nvidiaEvidenceRecords: nvidiaEvidence.artifact.records,
    offeringIds,
    backend,
  });
  const artifact = buildSemanticAnalysisEvidenceArtifact({
    generatedAt,
    registry: registry.artifact,
    input: normalizeSemanticAnalysisEvidenceInput(result.semanticInput),
  });
  const path = resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd(), "outputs", "evaluation.semantic_analysis_evidence.latest.json");
  await writeSemanticAnalysisEvidenceArtifact(path, artifact);
  print(io, hasFlag(flags, "--json") ? {
    artifact,
    selected_offering_count: result.selected_offering_count,
    emitted_record_count: result.emitted_record_count,
    omitted_offering_ids: result.omitted_offering_ids,
    omission_reasons: result.omission_reasons,
    paths: {
      evidence: path,
    },
  } : [
    "EVALUATION SEMANTIC PRODUCER BUILD",
    `  registry: ${registry.path}`,
    `  nvidia_evidence: ${nvidiaEvidence.path}`,
    `  backend: ${backend.backend_provider}/${backend.backend_model_id}`,
    `  output: ${path}`,
    `  selected: ${result.selected_offering_count}`,
    `  emitted: ${result.emitted_record_count}`,
    `  omitted: ${result.omitted_offering_ids.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationProducerBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const nvidiaEvidence = await loadNvidiaModelCardEvidenceArtifact(optionalFlag(flags, "--nvidia-evidence"));
  const aaEvidence = await loadArtificialAnalysisEvidenceArtifact(optionalFlag(flags, "--aa-evidence"));
  const result = buildEvaluationInputSourceArtifactFromEvidence({
    generatedAt,
    registry: registry.artifact,
    nvidiaEvidence: nvidiaEvidence.artifact,
    aaEvidence: aaEvidence.artifact,
    sourceArtifacts: [nvidiaEvidence.path, aaEvidence.path],
  });
  const path = resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd(), "outputs", "fusion.evaluation_input.latest.json");
  await writeEvaluationInputSourceArtifact(path, result.artifact);
  print(io, hasFlag(flags, "--json") ? {
    artifact: result.artifact,
    eligible_record_count: result.eligible_record_count,
    omitted_offering_ids: result.omitted_offering_ids,
    paths: {
      evaluation_input: path,
    },
  } : [
    "EVALUATION PRODUCER BUILD",
    `  registry: ${registry.path}`,
    `  nvidia_evidence: ${nvidiaEvidence.path}`,
    `  aa_evidence: ${aaEvidence.path}`,
    `  output: ${path}`,
    `  eligible: ${result.eligible_record_count}`,
    `  omitted: ${result.omitted_offering_ids.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runEvaluationBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const inputFile = requireFlag(flags, "--input-file");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const records = await loadEvaluationInputFile(inputFile);
  const evaluation = buildEvaluationArtifact({
    generatedAt,
    registry: registry.artifact,
    records,
  });
  const scores = computeWorkloadOfferingScores({
    generatedAt,
    evaluation,
  });
  const evaluationPath = await writeEvaluationArtifact(evaluation);
  const scorePath = await writeScoreArtifact(scores);
  print(io, hasFlag(flags, "--json") ? {
    evaluation,
    scores,
    paths: {
      evaluation: evaluationPath,
      scores: scorePath,
    },
  } : [
    "EVALUATION BUILD",
    `  registry: ${registry.path}`,
    `  input: ${resolve(inputFile)}`,
    `  evaluation: ${evaluationPath}`,
    `  scores: ${scorePath}`,
    `  evaluations: ${evaluation.evaluations.length}`,
    `  score_rows: ${scores.scores.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runTelemetryProducerBuild(
  flags: Map<string, string | true>,
  deps: ThinCliDeps,
  io: CliStdIO,
): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const apiKeyEnvName = optionalFlag(flags, "--api-key-env") ?? "NVIDIA_API_KEY";
  const apiKey = process.env[apiKeyEnvName];
  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new Error(`Telemetry producer requires a non-empty API key in env var ${apiKeyEnvName}.`);
  }
  const artifact = await buildTelemetryInputSourceArtifactFromProbes({
    generatedAt,
    registry: registry.artifact,
    apiKey,
    baseUrl: optionalFlag(flags, "--base-url"),
    timeoutMs: optionalPositiveIntegerFlag(flags, "--timeout-ms"),
    sampleCount: optionalPositiveIntegerFlag(flags, "--sample-count"),
    offeringIds: optionalCsvFlag(flags, "--offering-ids"),
    runtimeContextRef: optionalFlag(flags, "--runtime-context-ref") ?? null,
    fetchImpl: deps.fetchImpl ?? fetch,
  });
  const path = await writeTelemetryInputSourceArtifact(artifact);
  const successCount = artifact.records.filter((record) => record.success).length;
  const timeoutCount = artifact.records.filter((record) => record.timeout).length;
  const failureCount = artifact.records.length - successCount;
  print(io, hasFlag(flags, "--json") ? {
    artifact,
    paths: {
      telemetry_input: path,
    },
  } : [
    "TELEMETRY PRODUCER BUILD",
    `  registry: ${registry.path}`,
    `  api_key_env: ${apiKeyEnvName}`,
    `  output: ${path}`,
    `  records: ${artifact.records.length}`,
    `  success: ${successCount}`,
    `  failures: ${failureCount}`,
    `  timeouts: ${timeoutCount}`,
    `  probe_suite_id: ${artifact.probe_suite_id ?? "none"}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runTelemetryBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const inputFile = requireFlag(flags, "--input-file");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const records = await loadTelemetryInputFile(inputFile);
  const telemetry = buildTelemetryArtifact({
    generatedAt,
    registry: registry.artifact,
    records,
  });
  const telemetryPath = await writeTelemetryArtifact(telemetry);
  const historyPath = await appendTelemetryHistory(records);
  print(io, hasFlag(flags, "--json") ? {
    telemetry,
    record_count: records.length,
    paths: {
      history: historyPath,
      telemetry: telemetryPath,
    },
  } : [
    "TELEMETRY BUILD",
    `  registry: ${registry.path}`,
    `  input: ${resolve(inputFile)}`,
    `  history: ${historyPath}`,
    `  output: ${telemetryPath}`,
    `  records: ${records.length}`,
    `  rollups: ${telemetry.rollups.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runModelDefinitionsBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const profilesFile = requireFlag(flags, "--profiles-file");
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const registry = await loadRegistryArtifact(optionalFlag(flags, "--registry"));
  const profiles = await loadCapabilityProfilesInputFile(profilesFile);
  const artifact = buildOpenClawModelDefinitionsArtifact({
    generatedAt,
    registry: registry.artifact,
    profiles,
  });
  const path = await writeOpenClawModelDefinitionsArtifact(artifact);
  print(io, hasFlag(flags, "--json") ? artifact : [
    "MODEL DEFINITIONS BUILD",
    `  registry: ${registry.path}`,
    `  profiles: ${resolve(profilesFile)}`,
    `  output: ${path}`,
    `  models: ${artifact.rows.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runPromotionBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const scores = await loadScoreArtifact(optionalFlag(flags, "--scores"));
  const telemetry = await loadTelemetryArtifact(optionalFlag(flags, "--telemetry"));
  const artifact = buildPromotionArtifact({
    generatedAt,
    scores: scores.artifact,
    telemetry: telemetry.artifact,
  });
  const path = await writePromotionArtifact(artifact);
  print(io, hasFlag(flags, "--json") ? artifact : [
    "PROMOTION BUILD",
    `  scores: ${scores.path}`,
    `  telemetry: ${telemetry.path}`,
    `  output: ${path}`,
    `  rows: ${artifact.rows.length}`,
    `  active: ${artifact.pool_counts.active}`,
    `  backup: ${artifact.pool_counts.backup}`,
    `  candidate: ${artifact.pool_counts.candidate}`,
    `  quarantine: ${artifact.pool_counts.quarantine}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runRoutingBuild(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const scores = await loadScoreArtifact(optionalFlag(flags, "--scores"));
  const telemetry = await loadTelemetryArtifact(optionalFlag(flags, "--telemetry"));
  const promotion = await loadPromotionArtifact(optionalFlag(flags, "--promotion"));
  const artifact = buildRoutingArtifact({
    generatedAt,
    scores: scores.artifact,
    telemetry: telemetry.artifact,
    promotion: promotion.artifact,
  });
  const path = await writeRoutingArtifact(artifact);
  const auditPath = await appendRoutingDecisionLog(artifact);
  print(io, hasFlag(flags, "--json") ? {
    routing: artifact,
    paths: {
      routing: path,
      audit: auditPath,
    },
  } : [
    "ROUTING BUILD",
    `  scores: ${scores.path}`,
    `  telemetry: ${telemetry.path}`,
    `  promotion: ${promotion.path}`,
    `  output: ${path}`,
    `  audit: ${auditPath}`,
    `  decisions: ${artifact.decisions.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function loadIntegrationInputs(flags: Map<string, string | true>) {
  const runtimeContext = await loadRuntimeContextArtifact(optionalFlag(flags, "--runtime-context"));
  const agentPolicies = await loadAgentPolicyArtifact(optionalFlag(flags, "--agent-policies"));
  const promotion = await loadPromotionArtifact(optionalFlag(flags, "--promotion"));
  const routing = await loadRoutingArtifact(optionalFlag(flags, "--routing"));
  return {
    runtimeContext,
    agentPolicies,
    promotion,
    routing,
  };
}

async function runIntegrationPlan(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const inputs = await loadIntegrationInputs(flags);
  const plan = buildRuntimeIntegrationPlan({
    generatedAt,
    runtimeContext: inputs.runtimeContext.artifact,
    agentPolicies: inputs.agentPolicies.artifact,
    promotion: inputs.promotion.artifact,
    routing: inputs.routing.artifact,
  });
  const statusPath = await writeStatusArtifact(plan.status);
  print(io, hasFlag(flags, "--json") ? plan : [
    "INTEGRATION PLAN",
    `  status: ${statusPath}`,
    `  integration_actions: ${plan.integration_actions.length}`,
    `  switch_actions: ${plan.switch_actions.length}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runIntegrationApply(flags: Map<string, string | true>, deps: ThinCliDeps, io: CliStdIO): Promise<void> {
  const generatedAt = optionalFlag(flags, "--generated-at") ?? nowIso();
  const inputs = await loadIntegrationInputs(flags);
  const plan = buildRuntimeIntegrationPlan({
    generatedAt,
    runtimeContext: inputs.runtimeContext.artifact,
    agentPolicies: inputs.agentPolicies.artifact,
    promotion: inputs.promotion.artifact,
    routing: inputs.routing.artifact,
  });
  const configPath = optionalFlag(flags, "--config-path") ?? inputs.runtimeContext.artifact.config_path;
  if (!configPath) {
    throw new Error("A config path is required. Pass --config-path or ensure runtime_context.latest.json includes config_path.");
  }
  const config = await deps.readOpenClawConfig(configPath);
  const modelDefinitionsPath = optionalFlag(flags, "--model-definitions");
  const loadedModelDefinitions = await loadIntegrationApplyModelDefinitions(modelDefinitionsPath);
  if (
    loadedModelDefinitions.modelDefinitionsArtifact == null
    && plan.integration_actions.some((action) => action.action_type === "register_model" || action.action_type === "unregister_model")
  ) {
    io.stderr(
      "No canonical OpenClaw model-definitions artifact was available for registration apply. Registration-dependent actions may be skipped. Run `model-definitions build` to produce the authoritative apply-time artifact.\n",
    );
  }
  const applied = applyRuntimeIntegrationPlan({
    config,
    plan,
    modelDefinitionsArtifact: loadedModelDefinitions.modelDefinitionsArtifact ?? undefined,
  });
  await deps.writeOpenClawConfig(configPath, applied.config);
  const statusPath = await writeStatusArtifact(plan.status);
  const integrationAuditPath = await appendIntegrationActions(applied.applied_integration_actions);
  const switchAuditPath = await appendSwitchActions(applied.switch_actions);
  print(io, hasFlag(flags, "--json") ? {
    plan,
    applied,
    paths: {
      status: statusPath,
      integration_audit: integrationAuditPath,
      switch_audit: switchAuditPath,
      config: configPath,
    },
  } : [
    "INTEGRATION APPLY",
    `  config: ${configPath}`,
    `  status: ${statusPath}`,
    `  model_definitions: ${loadedModelDefinitions.sourcePath ?? "none"}`,
    `  model_definitions_mode: ${loadedModelDefinitions.sourceMode}`,
    `  applied: ${applied.applied_integration_actions.length}`,
    `  skipped: ${applied.skipped_integration_actions.length}`,
    `  integration_audit: ${integrationAuditPath}`,
    `  switch_audit: ${switchAuditPath}`,
  ].join("\n"), hasFlag(flags, "--json"));
}

async function runStatus(flags: Map<string, string | true>, io: CliStdIO): Promise<void> {
  const { path, artifact } = await loadStatusArtifact(optionalFlag(flags, "--status"));
  print(io, hasFlag(flags, "--json") ? artifact : renderStatusSummary(path, artifact), hasFlag(flags, "--json"));
}

export async function runThinCli(
  argv: string[],
  deps: ThinCliDeps = defaultDeps,
  io: CliStdIO = defaultIO,
): Promise<number> {
  const { positionals, flags } = parseFlags(argv);
  const [command, subcommand] = positionals;

  if (!command || command === "help" || command === "--help") {
    io.stdout(`${usage()}\n`);
    return 0;
  }

  try {
    if (command === "runtime-context" && subcommand === "snapshot") {
      await runRuntimeContextSnapshot(flags, deps, io);
      return 0;
    }
    if (command === "agent-policy" && subcommand === "build") {
      await runAgentPolicyBuild(flags, io);
      return 0;
    }
    if (command === "discovery-nvidia" && subcommand === "build") {
      await runDiscoveryNvidiaBuild(flags, io);
      return 0;
    }
    if (command === "ai-discovery-advisory" && subcommand === "build") {
      await runAiDiscoveryAdvisoryBuild(flags, io);
      return 0;
    }
    if (command === "evaluation-evidence-nvidia" && subcommand === "build") {
      await runEvaluationEvidenceNvidiaBuild(flags, deps, io);
      return 0;
    }
    if (command === "evaluation-evidence-aa" && subcommand === "build") {
      await runEvaluationEvidenceAaBuild(flags, deps, io);
      return 0;
    }
    if (command === "evaluation-evidence-semantic" && subcommand === "build") {
      await runEvaluationEvidenceSemanticBuild(flags, io);
      return 0;
    }
    if (command === "evaluation-semantic-producer" && subcommand === "build") {
      await runEvaluationSemanticProducerBuild(flags, deps, io);
      return 0;
    }
    if (command === "evaluation-producer" && subcommand === "build") {
      await runEvaluationProducerBuild(flags, io);
      return 0;
    }
    if (command === "evaluation" && subcommand === "build") {
      await runEvaluationBuild(flags, io);
      return 0;
    }
    if (command === "telemetry-producer" && subcommand === "build") {
      await runTelemetryProducerBuild(flags, deps, io);
      return 0;
    }
    if (command === "telemetry" && subcommand === "build") {
      await runTelemetryBuild(flags, io);
      return 0;
    }
    if (command === "promotion" && subcommand === "build") {
      await runPromotionBuild(flags, io);
      return 0;
    }
    if (command === "routing" && subcommand === "build") {
      await runRoutingBuild(flags, io);
      return 0;
    }
    if (positionals[0] === "model-definitions" && positionals[1] === "build") {
      await runModelDefinitionsBuild(flags, io);
      return 0;
    }
    if (command === "integration" && subcommand === "plan") {
      await runIntegrationPlan(flags, io);
      return 0;
    }
    if (command === "integration" && subcommand === "apply") {
      await runIntegrationApply(flags, deps, io);
      return 0;
    }
    if (command === "status") {
      await runStatus(flags, io);
      return 0;
    }

    io.stderr(`Unknown command: ${positionals.join(" ")}\n\n${usage()}\n`);
    return 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`${message}\n`);
    return 1;
  }
}

async function main(): Promise<void> {
  const exitCode = await runThinCli(process.argv.slice(2));
  process.exitCode = exitCode;
}

const isDirectRun = process.argv[1] != null && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  void main();
}
