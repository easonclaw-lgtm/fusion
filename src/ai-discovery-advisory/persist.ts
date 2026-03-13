import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { DiscoveryAdvisoryArtifact } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolveOutputPath(...segments: string[]): string {
  return resolve(resolveProjectRoot(), "outputs", ...segments);
}

export async function writeAiDiscoveryAdvisoryArtifact(
  artifact: DiscoveryAdvisoryArtifact,
): Promise<string> {
  const path = resolveOutputPath("ai.discovery_advisories.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return path;
}
