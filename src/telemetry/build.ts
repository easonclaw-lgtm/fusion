import type { RegistryArtifact } from "../registry/index.js";
import { classifyTelemetryFreshness, toEpochMs } from "./freshness.js";
import type {
  TelemetryArtifact,
  TelemetryBuildParams,
  TelemetryRecord,
  TelemetryRecordInput,
  TelemetryRollup,
} from "./types.js";

export const TELEMETRY_ROLLUP_POLICY_VERSION = "telemetry-rollup-v1";

function round(value: number): number {
  return Number(value.toFixed(6));
}

function normalizeLatency(value: number | null | undefined, fieldName: string): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be null or a non-negative finite number.`);
  }
  return round(value);
}

export function normalizeTelemetryRecord(record: TelemetryRecordInput): TelemetryRecord {
  const recordId = record.record_id.trim();
  if (!recordId) {
    throw new Error("record_id must not be empty.");
  }

  const offeringId = record.offering_id.trim();
  if (!offeringId) {
    throw new Error("offering_id must not be empty.");
  }

  const probeTimestamp = record.probe_timestamp.trim();
  if (!probeTimestamp) {
    throw new Error("probe_timestamp must not be empty.");
  }
  toEpochMs(probeTimestamp, "probe_timestamp");

  if (typeof record.success !== "boolean") {
    throw new Error("success must be a boolean.");
  }
  if (typeof record.timeout !== "boolean") {
    throw new Error("timeout must be a boolean.");
  }
  if (record.success && record.timeout) {
    throw new Error("timeout probes must not be marked as successful.");
  }

  const latencyMs = normalizeLatency(record.latency_ms, "latency_ms");
  if (record.success && latencyMs == null) {
    throw new Error("successful probes must include latency_ms.");
  }

  const errorClass = record.error_class?.trim() || null;
  const runtimeContextRef = record.runtime_context_ref?.trim() || null;

  return {
    record_id: recordId,
    offering_id: offeringId,
    probe_timestamp: probeTimestamp,
    latency_ms: latencyMs,
    success: record.success,
    timeout: record.timeout,
    error_class: errorClass,
    runtime_context_ref: runtimeContextRef,
  };
}

export function sortTelemetryRecords(records: TelemetryRecord[]): TelemetryRecord[] {
  return [...records].sort((a, b) => {
    if (a.offering_id !== b.offering_id) {
      return a.offering_id.localeCompare(b.offering_id);
    }
    const timeDelta = toEpochMs(a.probe_timestamp, "probe_timestamp") - toEpochMs(b.probe_timestamp, "probe_timestamp");
    if (timeDelta !== 0) {
      return timeDelta;
    }
    return a.record_id.localeCompare(b.record_id);
  });
}

function assertKnownOfferingIds(records: TelemetryRecord[], registry: RegistryArtifact): void {
  const offeringIndex = new Map(registry.offerings.map((offering) => [offering.offering_id, offering] as const));
  for (const record of records) {
    if (!offeringIndex.has(record.offering_id)) {
      throw new Error(`Unknown offering_id "${record.offering_id}" for telemetry input.`);
    }
  }
}

function percentile(sortedValues: number[], fraction: number): number | null {
  if (sortedValues.length === 0) {
    return null;
  }
  const index = Math.max(0, Math.ceil(sortedValues.length * fraction) - 1);
  return round(sortedValues[index] ?? sortedValues[sortedValues.length - 1]);
}

function buildRollup(params: {
  generatedAt: string;
  offering: RegistryArtifact["offerings"][number];
  records: TelemetryRecord[];
}): TelemetryRollup {
  const successfulRecords = params.records.filter((record) => record.success);
  const latencies = successfulRecords
    .map((record) => record.latency_ms)
    .filter((latency): latency is number => latency != null)
    .sort((a, b) => a - b);
  const lastProbeAt = [...params.records]
    .sort((a, b) => toEpochMs(b.probe_timestamp, "probe_timestamp") - toEpochMs(a.probe_timestamp, "probe_timestamp"))[0]
    ?.probe_timestamp ?? null;
  const lastSuccessfulProbeAt = [...successfulRecords]
    .sort((a, b) => toEpochMs(b.probe_timestamp, "probe_timestamp") - toEpochMs(a.probe_timestamp, "probe_timestamp"))[0]
    ?.probe_timestamp ?? null;
  const timeoutCount = params.records.filter((record) => record.timeout).length;
  const sampleCount = params.records.length;

  return {
    offering_id: params.offering.offering_id,
    provider_id: params.offering.provider_id,
    model_id: params.offering.model_id,
    sample_count: sampleCount,
    successful_sample_count: successfulRecords.length,
    failure_count: sampleCount - successfulRecords.length,
    timeout_count: timeoutCount,
    success_rate: round(successfulRecords.length / sampleCount),
    timeout_rate: round(timeoutCount / sampleCount),
    p50_latency_ms: percentile(latencies, 0.5),
    p95_latency_ms: percentile(latencies, 0.95),
    last_probe_at: lastProbeAt,
    last_successful_probe_at: lastSuccessfulProbeAt,
    freshness_class: classifyTelemetryFreshness({
      generatedAt: params.generatedAt,
      lastSuccessfulProbeAt,
    }),
    recent_error_classes: [...new Set(
      params.records.map((record) => record.error_class).filter((errorClass): errorClass is string => Boolean(errorClass)),
    )].sort((a, b) => a.localeCompare(b)),
  };
}

export function buildTelemetryArtifact(params: TelemetryBuildParams): TelemetryArtifact {
  const normalizedRecords = params.records.map(normalizeTelemetryRecord);
  const duplicateRecordIds = normalizedRecords
    .map((record) => record.record_id)
    .filter((recordId, index, values) => values.indexOf(recordId) !== index);
  if (duplicateRecordIds.length > 0) {
    throw new Error(`Duplicate record_id values are not allowed: ${[...new Set(duplicateRecordIds)].join(", ")}`);
  }

  assertKnownOfferingIds(normalizedRecords, params.registry);

  const recordsByOffering = new Map<string, TelemetryRecord[]>();
  for (const record of sortTelemetryRecords(normalizedRecords)) {
    const existing = recordsByOffering.get(record.offering_id) ?? [];
    existing.push(record);
    recordsByOffering.set(record.offering_id, existing);
  }

  const offeringIndex = new Map(
    params.registry.offerings.map((offering) => [offering.offering_id, offering] as const),
  );
  const rollups = [...recordsByOffering.entries()]
    .map(([offeringId, records]) => {
      const offering = offeringIndex.get(offeringId);
      if (!offering) {
        throw new Error(`Unknown offering_id "${offeringId}" for telemetry input.`);
      }
      return buildRollup({
        generatedAt: params.generatedAt,
        offering,
        records,
      });
    })
    .sort((a, b) => a.offering_id.localeCompare(b.offering_id));

  return {
    generated_at: params.generatedAt,
    registry_generated_at: params.registry.generated_at,
    rollup_policy_version: TELEMETRY_ROLLUP_POLICY_VERSION,
    rollups,
  };
}
