import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  ArtificialAnalysisEvidenceArtifact,
  NvidiaModelCardEvidenceArtifact,
  SemanticAnalysisEvidenceArtifact,
} from "./types.js";
import type { EvaluationInputSourceArtifact } from "../evaluation/index.js";

async function writeJsonArtifact(path: string, artifact: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
}

export async function writeNvidiaModelCardEvidenceArtifact(
  path: string,
  artifact: NvidiaModelCardEvidenceArtifact,
): Promise<void> {
  await writeJsonArtifact(path, artifact);
}

export async function writeArtificialAnalysisEvidenceArtifact(
  path: string,
  artifact: ArtificialAnalysisEvidenceArtifact,
): Promise<void> {
  await writeJsonArtifact(path, artifact);
}

export async function writeSemanticAnalysisEvidenceArtifact(
  path: string,
  artifact: SemanticAnalysisEvidenceArtifact,
): Promise<void> {
  await writeJsonArtifact(path, artifact);
}

export async function writeEvaluationInputSourceArtifact(
  path: string,
  artifact: EvaluationInputSourceArtifact,
): Promise<void> {
  await writeJsonArtifact(path, artifact);
}
