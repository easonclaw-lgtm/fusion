import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { normalizeOpenClawModelDefinitionsArtifact } from "./build.js";
import type { OpenClawModelDefinitionsArtifact } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolveOutputPath(...segments: string[]): string {
  return resolve(resolveProjectRoot(), "outputs", ...segments);
}

export async function writeOpenClawModelDefinitionsArtifact(
  artifact: OpenClawModelDefinitionsArtifact,
): Promise<string> {
  const normalized = normalizeOpenClawModelDefinitionsArtifact(artifact);
  const path = resolveOutputPath("openclaw.model_definitions.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  return path;
}
