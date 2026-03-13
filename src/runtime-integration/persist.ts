import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { RuntimeIntegrationAction, RuntimeIntegrationPlan, RuntimeSwitchAction, StatusArtifact } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolvePath(baseDir: string, ...segments: string[]): string {
  return resolve(resolveProjectRoot(), baseDir, ...segments);
}

export async function writeStatusArtifact(artifact: StatusArtifact): Promise<string> {
  const path = resolvePath("outputs", "status.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return path;
}

export async function appendIntegrationActions(actions: RuntimeIntegrationAction[]): Promise<string> {
  const path = resolvePath("audit", "integration.changes.jsonl");
  await mkdir(dirname(path), { recursive: true });
  const payload = actions.map((action) => JSON.stringify(action)).join("\n");
  if (payload) {
    await appendFile(path, `${payload}\n`, "utf8");
  }
  return path;
}

export async function appendSwitchActions(actions: RuntimeSwitchAction[]): Promise<string> {
  const path = resolvePath("audit", "switch.changes.jsonl");
  await mkdir(dirname(path), { recursive: true });
  const payload = actions.map((action) => JSON.stringify(action)).join("\n");
  if (payload) {
    await appendFile(path, `${payload}\n`, "utf8");
  }
  return path;
}

export async function appendIntegrationChangeLog(plan: RuntimeIntegrationPlan): Promise<string> {
  return appendIntegrationActions(plan.integration_actions);
}

export async function appendSwitchChangeLog(plan: RuntimeIntegrationPlan): Promise<string> {
  return appendSwitchActions(plan.switch_actions);
}
