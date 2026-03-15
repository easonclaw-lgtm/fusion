import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { TelemetryInputSourceArtifact } from "../telemetry/index.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

export async function writeTelemetryInputSourceArtifact(
  artifact: TelemetryInputSourceArtifact,
): Promise<string> {
  const path = resolve(resolveProjectRoot(), "outputs", "fusion.telemetry_input.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return path;
}
