import type { RegistrySourceRecord } from "../registry/index.js";

export const NVIDIA_DISCOVERY_ADAPTER_VERSION = "nvidia-discovery-v1";

export type NvidiaDiscoveryInputMode = "live_fetch" | "snapshot_file";

export type NvidiaDiscoveryMetadata = {
  name: string;
  nvidia_id: string;
  api_model_id?: string;
  family: string;
  context_window?: number;
  max_output_tokens?: number;
  input_type: "text" | "multimodal" | "audio" | "vision";
  availability: boolean;
  supports_tools?: boolean;
  reasoning?: boolean;
  parser_quirks?: string[];
  latency_ms?: number;
  language_support?: {
    language_codes: string[];
    language_count?: number;
    source: "nvidia_card" | "inferred";
  };
  value_sources?: {
    context_window: "explicit" | "fallback";
    max_output_tokens: "explicit" | "fallback";
  };
  model_card_url?: string;
  source?: string;
  card_extracted?: boolean;
};

export type NvidiaDiscoveryMapParams = {
  generatedAt: string;
  metadata: NvidiaDiscoveryMetadata[];
  inputMode: NvidiaDiscoveryInputMode;
  sourceUrl?: string | null;
};

export type NvidiaDiscoveryMappedResult = {
  generated_at: string;
  discovery_adapter_version: typeof NVIDIA_DISCOVERY_ADAPTER_VERSION;
  input_mode: NvidiaDiscoveryInputMode;
  source_url: string | null;
  record_count: number;
  records: RegistrySourceRecord[];
};
