import type { TelemetryFreshnessClass } from "./types.js";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export function toEpochMs(value: string, fieldName: string): number {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    throw new Error(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return timestamp;
}

export function classifyTelemetryFreshness(params: {
  generatedAt: string;
  lastSuccessfulProbeAt: string | null;
}): TelemetryFreshnessClass {
  if (!params.lastSuccessfulProbeAt) {
    return "expired";
  }

  const generatedAtMs = toEpochMs(params.generatedAt, "generatedAt");
  const lastSuccessfulProbeMs = toEpochMs(params.lastSuccessfulProbeAt, "lastSuccessfulProbeAt");
  const ageMs = generatedAtMs - lastSuccessfulProbeMs;

  if (ageMs < 0) {
    throw new Error("lastSuccessfulProbeAt must not be later than generatedAt.");
  }
  if (ageMs <= 15 * MINUTE_MS) {
    return "fresh";
  }
  if (ageMs <= HOUR_MS) {
    return "warm";
  }
  if (ageMs <= 6 * HOUR_MS) {
    return "stale";
  }
  return "expired";
}
