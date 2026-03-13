export type RegistrySourceRecord = {
  source_id: string;
  source_type: "catalog" | "model_card" | "manual" | "inferred";
  provider_id: string;
  provider_name?: string;
  model_id: string;
  model_name?: string;
  aliases?: string[];
  provider_type?: string;
  access_tier?: string;
  offering_name?: string;
  modalities?: string[];
  metadata?: Record<string, unknown>;
};

export type RegistryProvider = {
  id: string;
  name: string;
  provider_type: string | null;
  access_tier: string | null;
  last_seen_at: string;
};

export type RegistryModel = {
  id: string;
  family: string;
  vendor: string;
  display_name: string;
  source_aliases: string[];
  modalities: string[];
  metadata_snapshot: Record<string, unknown>;
};

export type RegistryOffering = {
  offering_id: string;
  provider_id: string;
  model_id: string;
  provider_specific_name: string;
  source_coverage: string[];
  default_enabled: boolean;
};

export type RegistrySourceMapEntry = {
  source_id: string;
  source_type: string;
  provider_id: string;
  model_id: string;
  offering_id: string;
};

export type RegistryArtifact = {
  generated_at: string;
  providers: RegistryProvider[];
  models: RegistryModel[];
  offerings: RegistryOffering[];
  source_map: RegistrySourceMapEntry[];
};

