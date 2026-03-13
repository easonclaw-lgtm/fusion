import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { EvaluationArtifact, ScoreArtifact } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolveOutputPath(...segments: string[]): string {
  return resolve(resolveProjectRoot(), "outputs", ...segments);
}

async function writeJson(path: string, payload: unknown): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return path;
}

export async function writeEvaluationArtifact(artifact: EvaluationArtifact): Promise<string> {
  return writeJson(resolveOutputPath("models.evaluation.latest.json"), artifact);
}

export async function writeScoreArtifact(artifact: ScoreArtifact): Promise<string> {
  return writeJson(resolveOutputPath("models.scores.latest.json"), artifact);
}

