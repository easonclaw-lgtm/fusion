export type ProviderNvidiaModelMetadata = {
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

function inferFamily(nvidiaId: string): string {
  const [owner] = nvidiaId.split("/", 1);
  return owner || "unknown";
}

function normalizeApiModelId(owner: string, displayName: string): string {
  return `${owner}/${displayName.trim().toLowerCase().replace(/\s+/g, "-")}`;
}

function inferInputType(label: string): "text" | "multimodal" | "audio" | "vision" {
  const normalized = label.toLowerCase();
  if (normalized.includes("audio")) {
    return "audio";
  }
  if (normalized.includes("vision")) {
    return "vision";
  }
  if (normalized.includes("image") || normalized.includes("multimodal")) {
    return "multimodal";
  }
  return "text";
}

function inferParserQuirks(nvidiaId: string): string[] {
  const normalized = nvidiaId.toLowerCase();
  const quirks: string[] = [];
  if (normalized.includes("kimi")) {
    quirks.push("kimi-trailing-garbage", "json-string-arguments");
  }
  if (normalized.includes("glm")) {
    quirks.push("glm-xml-wrapper");
  }
  if (normalized.includes("deepseek")) {
    quirks.push("deepseek-extra-fields");
  }
  if (normalized.includes("gemini")) {
    quirks.push("gemini-function-call");
  }
  return quirks;
}

function parseAvailabilityFlag(attributes: unknown): boolean {
  if (!Array.isArray(attributes)) {
    return true;
  }
  const availability = attributes.find(
    (entry) => entry && typeof entry === "object" && (entry as Record<string, unknown>).key === "Availability",
  ) as Record<string, unknown> | undefined;
  if (!availability) {
    return true;
  }
  return availability.value !== false;
}

function parseNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function parseNvidiaCatalogJson(payload: unknown): ProviderNvidiaModelMetadata[] {
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const record = entry as Record<string, unknown>;
    const id = parseString(record.slug) ?? parseString(record.id);
    const name = parseString(record.name) ?? id;
    if (!id || !name) {
      return [];
    }

    return [{
      name,
      nvidia_id: id,
      api_model_id: name.includes(".")
        ? normalizeApiModelId(inferFamily(id), name)
        : id,
      family: inferFamily(id),
      context_window: parseNumber(record.context_window),
      max_output_tokens: parseNumber(record.max_output_tokens),
      input_type: inferInputType(name),
      availability: parseAvailabilityFlag(record.attributes),
      supports_tools: typeof record.supports_tools === "boolean" ? record.supports_tools : undefined,
      reasoning: typeof record.reasoning === "boolean" ? record.reasoning : undefined,
      parser_quirks: inferParserQuirks(id),
      latency_ms: parseNumber(record.latency_ms),
      language_support: undefined,
      value_sources: {
        context_window: typeof record.context_window === "number" ? "explicit" : "fallback",
        max_output_tokens: typeof record.max_output_tokens === "number" ? "explicit" : "fallback",
      },
      model_card_url: `https://build.nvidia.com/${id}/modelcard`,
      source: "build.nvidia.com/models",
    }];
  });
}

function extractCatalogJsonFromHtml(html: string): unknown {
  const match = html.match(/__NEXT_DATA__"\s*type="application\/json">\s*([\s\S]*?)<\/script>/i);
  if (match?.[1]) {
    try {
      return JSON.parse(match[1]);
    } catch {
      return null;
    }
  }
  const scriptMatches = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g));
  for (const scriptMatch of scriptMatches) {
    const script = scriptMatch[1];
    const dataMatch = script.match(/"models"\s*:\s*(\[[\s\S]*?\])/);
    if (!dataMatch?.[1]) {
      continue;
    }
    try {
      return JSON.parse(dataMatch[1]);
    } catch {
      continue;
    }
  }
  return null;
}

export async function fetchNvidiaMetadata(params?: {
  url?: string;
  fetchImpl?: typeof fetch;
}): Promise<ProviderNvidiaModelMetadata[]> {
  const fetchImpl = params?.fetchImpl ?? fetch;
  const url = params?.url ?? "https://build.nvidia.com/models";
  const response = await fetchImpl(url, {
    headers: {
      accept: "application/json,text/html;q=0.9",
    },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch NVIDIA metadata from ${url}: ${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("json")) {
    return parseNvidiaCatalogJson(await response.json());
  }

  const html = await response.text();
  const extracted = extractCatalogJsonFromHtml(html);
  return parseNvidiaCatalogJson(extracted);
}
