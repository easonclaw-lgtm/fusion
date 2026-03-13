import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { RoutingArtifact } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolvePath(baseDir: string, ...segments: string[]): string {
  return resolve(resolveProjectRoot(), baseDir, ...segments);
}

export async function writeRoutingArtifact(artifact: RoutingArtifact): Promise<string> {
  const path = resolvePath("outputs", "routing.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return path;
}

export async function appendRoutingDecisionLog(artifact: RoutingArtifact): Promise<string> {
  const path = resolvePath("audit", "routing.decisions.jsonl");
  await mkdir(dirname(path), { recursive: true });
  const payload = artifact.decisions.map((decision) => JSON.stringify(decision)).join("\n");
  if (payload) {
    await appendFile(path, `${payload}\n`, "utf8");
  }
  return path;
}
