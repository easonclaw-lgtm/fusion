import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import JSON5 from "json5";
import { runThinCli } from "../cli/index.js";
import type {
  BootstrapActionId,
  BootstrapActionRequest,
  BootstrapActionResponse,
  BootstrapActionState,
  BootstrapExecutionLogEntry,
  BootstrapInputDefinition,
  BootstrapRootSelectionResponse,
  BootstrapStateResponse,
} from "./shared/contracts.js";
import { readArtifactsInventory, resolveProjectRoot } from "./shared/server-data.js";

const EXECUTION_LOG_LIMIT = 12;

type BootstrapActionDefinition = {
  id: BootstrapActionId;
  label: string;
  description: string;
  commandSummary: string;
  requiredInputs: BootstrapInputDefinition[];
  prerequisiteArtifacts: string[];
  blockedReason(artifactPresence: Map<string, boolean>): string | null;
  buildArgv(params: { projectRoot: string; inputs: Record<string, string | undefined> }): string[];
};

type SuggestedBootstrapInputs = Partial<Record<string, string>>;

let selectedProjectRoot = resolveProjectRoot();
let recentExecutions: BootstrapExecutionLogEntry[] = [];
let actionInFlight = false;

const bootstrapActions: BootstrapActionDefinition[] = [
  {
    id: "runtime-context-snapshot",
    label: "Runtime Context Snapshot",
    description: "Capture the current observed OpenClaw runtime snapshot into outputs/runtime_context.latest.json.",
    commandSummary: "runtime-context snapshot --config-path <path>",
    requiredInputs: [
      {
        id: "configPath",
        label: "Config path",
        description: "Path to the local OpenClaw config to snapshot against.",
        required: true,
        placeholder: "/absolute/or/root-relative/openclaw.json",
      },
      {
        id: "cliPath",
        label: "CLI path",
        description: "Optional explicit OpenClaw CLI path if auto-discovery is not desired.",
        required: false,
        placeholder: "/absolute/path/to/openclaw",
      },
    ],
    prerequisiteArtifacts: [],
    blockedReason() {
      return null;
    },
    buildArgv({ projectRoot, inputs }) {
      const argv = ["runtime-context", "snapshot", "--config-path", resolveInputPath(projectRoot, inputs.configPath)];
      if (inputs.cliPath && inputs.cliPath.trim().length > 0) {
        argv.push("--cli-path", resolveInputPath(projectRoot, inputs.cliPath));
      }
      return argv;
    },
  },
  {
    id: "agent-policy-build",
    label: "Agent Policy Build",
    description: "Build canonical agent policies from explicit policy input and the current runtime context artifact.",
    commandSummary: "agent-policy build --policy-file <path>",
    requiredInputs: [
      {
        id: "policyFile",
        label: "Policy file",
        description: "Path to the explicit policy input JSON or JSON5 file.",
        required: true,
        placeholder: "/absolute/or/root-relative/policy-input.json5",
      },
    ],
    prerequisiteArtifacts: ["runtime-context"],
    blockedReason(artifactPresence) {
      return artifactPresence.get("runtime-context") ? null : "Blocked until outputs/runtime_context.latest.json exists.";
    },
    buildArgv({ projectRoot, inputs }) {
      return ["agent-policy", "build", "--policy-file", resolveInputPath(projectRoot, inputs.policyFile)];
    },
  },
  {
    id: "model-definitions-build",
    label: "Model Definitions Build",
    description: "Build canonical OpenClaw model definitions from Registry plus explicit capability profiles.",
    commandSummary: "model-definitions build --profiles-file <path>",
    requiredInputs: [
      {
        id: "profilesFile",
        label: "Profiles file",
        description: "Path to the explicit capability-profiles input JSON or JSON5 file.",
        required: true,
        placeholder: "/absolute/or/root-relative/capability-profiles.json5",
      },
    ],
    prerequisiteArtifacts: ["registry"],
    blockedReason(artifactPresence) {
      return artifactPresence.get("registry") ? null : "Blocked until outputs/models.registry.latest.json exists.";
    },
    buildArgv({ projectRoot, inputs }) {
      return ["model-definitions", "build", "--profiles-file", resolveInputPath(projectRoot, inputs.profilesFile)];
    },
  },
  {
    id: "integration-plan",
    label: "Integration Plan",
    description: "Build outputs/status.latest.json from the current canonical upstream artifacts.",
    commandSummary: "integration plan",
    requiredInputs: [],
    prerequisiteArtifacts: ["runtime-context", "agent-policies", "promotion", "routing"],
    blockedReason(artifactPresence) {
      const missing = ["runtime-context", "agent-policies", "promotion", "routing"].filter((id) => !artifactPresence.get(id));
      return missing.length > 0
        ? `Blocked until the required artifacts exist: ${missing.join(", ")}.`
        : null;
    },
    buildArgv() {
      return ["integration", "plan"];
    },
  },
];

function resolveInputPath(projectRoot: string, value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error("Missing required bootstrap input.");
  }
  return isAbsolute(trimmed) ? resolve(trimmed) : resolve(projectRoot, trimmed);
}

async function validateProjectRoot(projectRoot: string): Promise<{ valid: boolean; error: string | null }> {
  try {
    const fileStat = await stat(projectRoot);
    if (!fileStat.isDirectory()) {
      return { valid: false, error: "Selected project root exists but is not a directory." };
    }
    return { valid: true, error: null };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function artifactPresenceMap(artifactIds: string[], inventory: Awaited<ReturnType<typeof readArtifactsInventory>>) {
  const presence = new Map<string, boolean>();
  for (const artifactId of artifactIds) {
    presence.set(artifactId, inventory.some((artifact) => artifact.id === artifactId && artifact.present));
  }
  return presence;
}

async function existingFile(path: string | null | undefined): Promise<string | null> {
  if (!path) {
    return null;
  }
  const validation = await validateProjectRoot(resolve(path)).catch(() => ({ valid: false, error: null }));
  if (validation.valid) {
    return null;
  }
  try {
    const fileStat = await stat(resolve(path));
    return fileStat.isFile() ? resolve(path) : null;
  } catch {
    return null;
  }
}

async function firstExistingPath(paths: string[]): Promise<string | null> {
  for (const path of paths) {
    const existing = await existingFile(path);
    if (existing) {
      return existing;
    }
  }
  return null;
}

async function readRuntimeContextConfigPath(projectRoot: string): Promise<string | null> {
  try {
    const raw = await readFile(join(projectRoot, "outputs", "runtime_context.latest.json"), "utf8");
    const payload = JSON5.parse(raw) as { config_path?: unknown };
    if (typeof payload.config_path !== "string" || payload.config_path.trim().length === 0) {
      return null;
    }
    return await existingFile(payload.config_path);
  } catch {
    return null;
  }
}

async function buildSuggestedInputs(projectRoot: string): Promise<Record<BootstrapActionId, SuggestedBootstrapInputs>> {
  const configPath = await readRuntimeContextConfigPath(projectRoot)
    ?? await firstExistingPath([join(projectRoot, "openclaw.json")]);
  const policyFile = await firstExistingPath([
    join(projectRoot, "inputs", "agent-policy.sample.json5"),
    join(projectRoot, "inputs", "agent-policy.json5"),
    join(projectRoot, "inputs", "agent-policy.sample.json"),
    join(projectRoot, "inputs", "agent-policy.json"),
  ]);
  const profilesFile = await firstExistingPath([
    join(projectRoot, "inputs", "capability-profiles.sample.json5"),
    join(projectRoot, "inputs", "capability-profiles.json5"),
    join(projectRoot, "inputs", "capability-profiles.sample.json"),
    join(projectRoot, "inputs", "capability-profiles.json"),
  ]);

  return {
    "runtime-context-snapshot": configPath ? { configPath } : {},
    "agent-policy-build": policyFile ? { policyFile } : {},
    "model-definitions-build": profilesFile ? { profilesFile } : {},
    "integration-plan": {},
  };
}

async function buildBootstrapActions(projectRoot: string): Promise<BootstrapActionState[]> {
  const inventory = await readArtifactsInventory(projectRoot);
  const relevantArtifactIds = [...new Set(bootstrapActions.flatMap((action) => action.prerequisiteArtifacts))];
  const presence = artifactPresenceMap(relevantArtifactIds, inventory);
  const suggestedInputs = await buildSuggestedInputs(projectRoot);

  return bootstrapActions.map((action) => {
    const blockedReason = action.blockedReason(presence);
    return {
      id: action.id,
      label: action.label,
      description: action.description,
      commandSummary: action.commandSummary,
      requiredInputs: action.requiredInputs.map((input) => ({
        ...input,
        suggestedValue: suggestedInputs[action.id]?.[input.id] ?? null,
      })),
      status: blockedReason ? "blocked" : action.requiredInputs.length > 0 ? "needs-input" : "runnable",
      blockedReason,
      prerequisiteArtifacts: action.prerequisiteArtifacts,
    };
  });
}

export async function getBootstrapState(): Promise<BootstrapStateResponse> {
  const projectRoot = selectedProjectRoot;
  const rootValidation = await validateProjectRoot(projectRoot);
  const inventory = rootValidation.valid ? await readArtifactsInventory(projectRoot) : [];

  return {
    generatedAt: new Date().toISOString(),
    projectRoot,
    rootValid: rootValidation.valid,
    rootValidationError: rootValidation.error,
    artifactMissingCount: inventory.filter((artifact) => !artifact.present).length,
    actions: rootValidation.valid ? await buildBootstrapActions(projectRoot) : bootstrapActions.map((action) => ({
      id: action.id,
      label: action.label,
      description: action.description,
      commandSummary: action.commandSummary,
      requiredInputs: action.requiredInputs.map((input) => ({
        ...input,
        suggestedValue: null,
      })),
      status: "blocked" as const,
      blockedReason: "Blocked until a valid existing project root is selected.",
      prerequisiteArtifacts: action.prerequisiteArtifacts,
    })),
    recentExecutions,
  };
}

export function getSelectedProjectRoot(): string {
  return selectedProjectRoot;
}

export function resetBootstrapStateForTests(projectRoot?: string): void {
  selectedProjectRoot = resolveProjectRoot(projectRoot);
  recentExecutions = [];
  actionInFlight = false;
}

export async function setBootstrapProjectRoot(inputRoot: string): Promise<BootstrapRootSelectionResponse> {
  const nextRoot = resolve(inputRoot);
  const validation = await validateProjectRoot(nextRoot);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Selected project root is invalid.");
  }
  selectedProjectRoot = nextRoot;
  return {
    generatedAt: new Date().toISOString(),
    bootstrap: await getBootstrapState(),
  };
}

function validateRequiredInputs(definition: BootstrapActionDefinition, inputs: Record<string, string | undefined>): string | null {
  const missing = definition.requiredInputs
    .filter((input) => input.required)
    .filter((input) => {
      const value = inputs[input.id];
      return typeof value !== "string" || value.trim().length === 0;
    })
    .map((input) => input.label);
  return missing.length > 0 ? `Missing required input: ${missing.join(", ")}.` : null;
}

export async function runBootstrapAction(actionId: string, request: BootstrapActionRequest): Promise<BootstrapActionResponse> {
  const definition = bootstrapActions.find((action) => action.id === actionId);
  if (!definition) {
    throw new Error(`Unsupported bootstrap action "${actionId}".`);
  }
  if (actionInFlight) {
    throw new Error("Another bootstrap action is already running. Wait for it to finish before starting a new one.");
  }

  const stateBeforeRun = await getBootstrapState();
  if (!stateBeforeRun.rootValid) {
    throw new Error(stateBeforeRun.rootValidationError ?? "Selected project root is invalid.");
  }

  const actionState = stateBeforeRun.actions.find((action) => action.id === definition.id);
  if (actionState?.blockedReason) {
    throw new Error(actionState.blockedReason);
  }

  const inputs = request.inputs ?? {};
  const missingInputError = validateRequiredInputs(definition, inputs);
  if (missingInputError) {
    throw new Error(missingInputError);
  }

  const projectRoot = selectedProjectRoot;
  const argv = definition.buildArgv({ projectRoot, inputs });
  const startedAt = new Date().toISOString();
  let stdout = "";
  let stderr = "";
  let exitCode = 1;

  actionInFlight = true;
  const previousProjectRoot = process.env.NVMOD_PROJECT_ROOT;
  process.env.NVMOD_PROJECT_ROOT = projectRoot;
  try {
    exitCode = await runThinCli(argv, undefined, {
      stdout(message: string) {
        stdout += message;
      },
      stderr(message: string) {
        stderr += message;
      },
    });
  } finally {
    actionInFlight = false;
    if (previousProjectRoot === undefined) {
      delete process.env.NVMOD_PROJECT_ROOT;
    } else {
      process.env.NVMOD_PROJECT_ROOT = previousProjectRoot;
    }
  }

  const finishedAt = new Date().toISOString();
  const logEntry: BootstrapExecutionLogEntry = {
    actionId: definition.id,
    label: definition.label,
    projectRoot,
    argv,
    startedAt,
    finishedAt,
    succeeded: exitCode === 0,
    exitCode,
    stdout: stdout.trim(),
    stderr: stderr.trim(),
  };

  recentExecutions = [logEntry, ...recentExecutions].slice(0, EXECUTION_LOG_LIMIT);

  return {
    generatedAt: new Date().toISOString(),
    action: logEntry,
    bootstrap: await getBootstrapState(),
  };
}
