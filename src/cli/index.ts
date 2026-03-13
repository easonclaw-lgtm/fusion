import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSON5 from "json5";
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
  writeOpenClawModelDefinitionsArtifact,
} from "../model-definitions/index.js";
import {
  buildNvidiaDiscoveryMappedResult,
  fetchNvidiaDiscoveryMetadata,
  normalizeNvidiaDiscoveryMetadataEntries,
} from "../discovery-nvidia/index.js";
import {
  buildRegistryArtifact,
  writeRegistryArtifact,
} from "../registry/index.js";
import {
  loadAgentPolicyArtifact,
  loadAgentPolicyInputFile,
  loadCapabilityProfilesInputFile,
  loadNvidiaDiscoveryInputFile,
  loadOptionalOpenClawModelDefinitionsArtifact,
  loadPromotionArtifact,
  loadRegistryArtifact,
  loadRoutingArtifact,
  loadRuntimeContextArtifact,
  loadStatusArtifact,
} from "./artifacts.js";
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
  filterSwitchableSessions,
  loadOpenClawAgents,
  loadOpenClawSessions,
} from "../orchestrators/openclaw/sessions.js";
import {
  readOpenClawConfig,
  writeOpenClawConfig,
  type OpenClawConfigDocument,
} from "../orchestrators/openclaw/config_updater.js";
import type { OpenClawModelDefinition } from "../orchestrators/openclaw/renderer.js";

type CliStdIO = {
  stdout(message: string): void;
  stderr(message: string): void;
};

type ThinCliDeps = {
  readOpenClawConfig: typeof readOpenClawConfig;
  writeOpenClawConfig: typeof writeOpenClawConfig;
  loadOpenClawAgents: typeof loadOpenClawAgents;
  loadOpenClawSessions: typeof loadOpenClawSessions;
};

const defaultDeps: ThinCliDeps = {
  readOpenClawConfig,
  writeOpenClawConfig,
  loadOpenClawAgents,
  loadOpenClawSessions,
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
    "  model-definitions build --profiles-file <path> [--registry <path>] [--generated-at <iso>] [--json]",
    "  integration plan [--runtime-context <path>] [--agent-policies <path>] [--promotion <path>] [--routing <path>] [--generated-at <iso>] [--json]",
    "  integration apply [--config-path <path>] [--runtime-context <path>] [--agent-policies <path>] [--promotion <path>] [--routing <path>] [--model-definitions <path>] [--generated-at <iso>] [--json]",
    "  status [--status <path>] [--json]",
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

function parseModelDefinitions(contents: string): Record<string, OpenClawModelDefinition> {
  const parsed = JSON5.parse(contents) as unknown;
  if (Array.isArray(parsed)) {
    return Object.fromEntries(
      parsed
        .filter((entry): entry is OpenClawModelDefinition => Boolean(entry && typeof entry === "object" && "id" in entry))
        .map((entry) => [entry.id, entry] as const),
    );
  }
  if (parsed && typeof parsed === "object") {
    if ("models" in (parsed as Record<string, unknown>) && Array.isArray((parsed as { models?: unknown[] }).models)) {
      return Object.fromEntries(
        ((parsed as { models: unknown[] }).models)
          .filter((entry): entry is OpenClawModelDefinition => Boolean(entry && typeof entry === "object" && "id" in entry))
          .map((entry) => [entry.id, entry] as const),
      );
    }
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => Boolean(value && typeof value === "object" && "id" in (value as Record<string, unknown>)))
        .map(([key, value]) => [key, value as OpenClawModelDefinition] as const),
    );
  }
  throw new Error("Model definitions file must contain an object, array, or { models: [...] } payload.");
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
  let loadedModelDefinitionsArtifact = null;
  let modelDefinitionsById: Record<string, OpenClawModelDefinition> | undefined;
  try {
    loadedModelDefinitionsArtifact = await loadOptionalOpenClawModelDefinitionsArtifact(modelDefinitionsPath);
  } catch (error) {
    if (!modelDefinitionsPath) {
      throw error;
    }
    modelDefinitionsById = parseModelDefinitions(await readFile(resolve(modelDefinitionsPath), "utf8"));
  }
  const applied = applyRuntimeIntegrationPlan({
    config,
    plan,
    modelDefinitionsArtifact: loadedModelDefinitionsArtifact?.artifact,
    modelDefinitionsById,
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
    `  model_definitions: ${loadedModelDefinitionsArtifact?.path ?? (modelDefinitionsPath ? resolve(modelDefinitionsPath) : "none")}`,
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
