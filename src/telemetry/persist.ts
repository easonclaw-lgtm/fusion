import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { normalizeTelemetryRecord, sortTelemetryRecords } from "./build.js";
import type { TelemetryArtifact, TelemetryRecord, TelemetryRecordInput } from "./types.js";

function resolveProjectRoot(): string {
  return resolve(process.env.NVMOD_PROJECT_ROOT ?? process.cwd());
}

function resolveOutputPath(...segments: string[]): string {
  return resolve(resolveProjectRoot(), "outputs", ...segments);
}

export async function writeTelemetryArtifact(artifact: TelemetryArtifact): Promise<string> {
  const path = resolveOutputPath("telemetry.latest.json");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return path;
}

export async function appendTelemetryHistory(records: TelemetryRecordInput[]): Promise<string> {
  const path = resolveOutputPath("telemetry.history.jsonl");
  await mkdir(dirname(path), { recursive: true });
  const normalizedRecords = sortTelemetryRecords(records.map(normalizeTelemetryRecord));
  const payload = normalizedRecords.map((record) => JSON.stringify(record)).join("\n");
  if (payload) {
    await appendFile(path, `${payload}\n`, "utf8");
  }
  return path;
}

export async function readTelemetryHistory(path = resolveOutputPath("telemetry.history.jsonl")): Promise<TelemetryRecord[]> {
  try {
    const contents = await readFile(path, "utf8");
    const records = contents
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => normalizeTelemetryRecord(JSON.parse(line) as TelemetryRecordInput));
    return sortTelemetryRecords(records);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}
