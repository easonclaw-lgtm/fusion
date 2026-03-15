import type { TelemetryInputSourceArtifact } from "../telemetry/index.js";

export const TELEMETRY_PRODUCER_VERSION = "fusion-telemetry-producer-v1";
export const TELEMETRY_PROBE_SUITE_ID = "fusion.single_prompt_chat_completion.v1";

export type TelemetryProducerMeasurementKind = "single_prompt_chat_completion";

export type TelemetryProducerArtifact = TelemetryInputSourceArtifact;
