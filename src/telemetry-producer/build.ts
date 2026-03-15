import type { RegistryArtifact } from "../registry/index.js";
import type { TelemetryInputSourceArtifact, TelemetryRecordInput } from "../telemetry/index.js";
import {
  TELEMETRY_PRODUCER_VERSION,
  TELEMETRY_PROBE_SUITE_ID,
  type TelemetryProducerMeasurementKind,
} from "./types.js";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_SAMPLE_COUNT = 1;
const DEFAULT_PROMPT = "Return exactly the text OK.";
const DEFAULT_MAX_TOKENS = 16;

type ProbeOffering = RegistryArtifact["offerings"][number];

type ProbeErrorClass =
  | "timeout"
  | "auth"
  | "rate_limit"
  | "not_found"
  | "client_http"
  | "server_http"
  | "network"
  | "invalid_response";

type FetchLike = typeof fetch;

export type BuildTelemetryProducerArtifactParams = {
  generatedAt: string;
  registry: RegistryArtifact;
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  sampleCount?: number;
  offeringIds?: string[];
  runtimeContextRef?: string | null;
  fetchImpl?: FetchLike;
};

function normalizeBaseUrl(value: string | undefined): string {
  const trimmed = (value ?? DEFAULT_BASE_URL).trim();
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

function classifyHttpError(status: number): ProbeErrorClass {
  if (status === 401 || status === 403) {
    return "auth";
  }
  if (status === 404) {
    return "not_found";
  }
  if (status === 429) {
    return "rate_limit";
  }
  if (status >= 500) {
    return "server_http";
  }
  return "client_http";
}

function clampPositiveInteger(value: number | undefined, fallback: number, fieldName: string): number {
  if (value == null) {
    return fallback;
  }
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer.`);
  }
  return value;
}

function resolveProbeOfferings(registry: RegistryArtifact, offeringIds: string[] | undefined): ProbeOffering[] {
  const nvidiaOfferings = registry.offerings.filter((offering) => offering.provider_id === "nvidia");
  if (!offeringIds || offeringIds.length === 0) {
    return [...nvidiaOfferings].sort((a, b) => a.offering_id.localeCompare(b.offering_id));
  }
  const byId = new Map(nvidiaOfferings.map((offering) => [offering.offering_id, offering] as const));
  return [...new Set(offeringIds.map((value) => value.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map((offeringId) => {
      const offering = byId.get(offeringId);
      if (!offering) {
        throw new Error(`Unknown or unsupported offering_id for telemetry producer: ${offeringId}`);
      }
      return offering;
    });
}

function buildChatCompletionsUrl(baseUrl: string): string {
  return `${baseUrl}/chat/completions`;
}

function buildRequestBody(offering: ProbeOffering): Record<string, unknown> {
  return {
    model: offering.provider_specific_name,
    messages: [
      {
        role: "user",
        content: DEFAULT_PROMPT,
      },
    ],
    max_tokens: DEFAULT_MAX_TOKENS,
    temperature: 0,
  };
}

async function readResponseBody(response: Response): Promise<string | null> {
  try {
    const text = await response.text();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

async function probeOffering(params: {
  offering: ProbeOffering;
  sampleIndex: number;
  runId: string;
  timeoutMs: number;
  apiKey: string;
  baseUrl: string;
  runtimeContextRef: string | null;
  fetchImpl: FetchLike;
  measurementKind: TelemetryProducerMeasurementKind;
}): Promise<TelemetryRecordInput> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs);
  const probeTimestamp = new Date().toISOString();
  const start = Date.now();
  const sourceId = `fusion-telemetry-probe:${params.runId}:${params.offering.offering_id}:${params.sampleIndex}`;

  try {
    const response = await params.fetchImpl(buildChatCompletionsUrl(params.baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildRequestBody(params.offering)),
      signal: controller.signal,
    });
    const elapsed = Date.now() - start;
    const bodyText = await readResponseBody(response);

    if (!response.ok) {
      return {
        record_id: `${sourceId}:failure`,
        offering_id: params.offering.offering_id,
        probe_timestamp: probeTimestamp,
        success: false,
        timeout: false,
        latency_ms: elapsed,
        total_latency_ms: elapsed,
        measurement_kind: params.measurementKind,
        error_class: classifyHttpError(response.status),
        raw_error: bodyText ?? `${response.status} ${response.statusText}`,
        runtime_context_ref: params.runtimeContextRef,
        source_ids: [sourceId],
      };
    }

    try {
      if (bodyText != null) {
        JSON.parse(bodyText);
      }
    } catch (error) {
      return {
        record_id: `${sourceId}:invalid-response`,
        offering_id: params.offering.offering_id,
        probe_timestamp: probeTimestamp,
        success: false,
        timeout: false,
        latency_ms: elapsed,
        total_latency_ms: elapsed,
        measurement_kind: params.measurementKind,
        error_class: "invalid_response",
        raw_error: error instanceof Error ? error.message : String(error),
        runtime_context_ref: params.runtimeContextRef,
        source_ids: [sourceId],
      };
    }

    return {
      record_id: `${sourceId}:success`,
      offering_id: params.offering.offering_id,
      probe_timestamp: probeTimestamp,
      success: true,
      timeout: false,
      latency_ms: elapsed,
      total_latency_ms: elapsed,
      measurement_kind: params.measurementKind,
      runtime_context_ref: params.runtimeContextRef,
      source_ids: [sourceId],
    };
  } catch (error) {
    const elapsed = Date.now() - start;
    const name = error instanceof Error ? error.name : "";
    const message = error instanceof Error ? error.message : String(error);
    if (name === "AbortError") {
      return {
        record_id: `${sourceId}:timeout`,
        offering_id: params.offering.offering_id,
        probe_timestamp: probeTimestamp,
        success: false,
        timeout: true,
        latency_ms: elapsed,
        total_latency_ms: elapsed,
        measurement_kind: params.measurementKind,
        error_class: "timeout",
        raw_error: message,
        runtime_context_ref: params.runtimeContextRef,
        source_ids: [sourceId],
      };
    }
    return {
      record_id: `${sourceId}:network`,
      offering_id: params.offering.offering_id,
      probe_timestamp: probeTimestamp,
      success: false,
      timeout: false,
      latency_ms: elapsed,
      total_latency_ms: elapsed,
      measurement_kind: params.measurementKind,
      error_class: "network",
      raw_error: message,
      runtime_context_ref: params.runtimeContextRef,
      source_ids: [sourceId],
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function buildTelemetryInputSourceArtifactFromProbes(
  params: BuildTelemetryProducerArtifactParams,
): Promise<TelemetryInputSourceArtifact> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error("A non-empty API key is required for telemetry producer probes.");
  }

  const timeoutMs = clampPositiveInteger(params.timeoutMs, DEFAULT_TIMEOUT_MS, "timeoutMs");
  const sampleCount = clampPositiveInteger(params.sampleCount, DEFAULT_SAMPLE_COUNT, "sampleCount");
  const baseUrl = normalizeBaseUrl(params.baseUrl);
  const fetchImpl = params.fetchImpl ?? fetch;
  const offerings = resolveProbeOfferings(params.registry, params.offeringIds);
  const runId = `fusion-telemetry:${params.generatedAt}`;
  const measurementKind: TelemetryProducerMeasurementKind = "single_prompt_chat_completion";
  const records: TelemetryRecordInput[] = [];

  for (const offering of offerings) {
    for (let sampleIndex = 1; sampleIndex <= sampleCount; sampleIndex += 1) {
      records.push(await probeOffering({
        offering,
        sampleIndex,
        runId,
        timeoutMs,
        apiKey,
        baseUrl,
        runtimeContextRef: params.runtimeContextRef ?? null,
        fetchImpl,
        measurementKind,
      }));
    }
  }

  return {
    artifact_type: "fusion.telemetry_input.v1",
    generated_at: params.generatedAt,
    producer: {
      name: "fusion",
      kind: "telemetry_probe_runner",
      version: TELEMETRY_PRODUCER_VERSION,
    },
    registry_generated_at: params.registry.generated_at,
    source_artifacts: [],
    notes: [
      "Rows are generated from Fusion-owned live chat-completions probes.",
      "Timeout and error_class values are recorded only from explicit probe outcomes and declared HTTP/error mappings.",
    ],
    probe_suite_id: TELEMETRY_PROBE_SUITE_ID,
    run_id: runId,
    records,
  };
}
