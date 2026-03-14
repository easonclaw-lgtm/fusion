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

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripHtml(value: string): string {
  return decodeHtmlEntities(
    value
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function parseServerRenderedCatalogHtml(html: string): ProviderNvidiaModelMetadata[] {
  const cardPattern = /<a\b[^>]*data-linkbox-overlay="true"[^>]*href="\/([^"\/?#]+)\/([^"\/?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const records = new Map<string, ProviderNvidiaModelMetadata>();

  for (const match of html.matchAll(cardPattern)) {
    const providerId = decodeHtmlEntities(match[1] ?? "").trim();
    const modelSlug = decodeHtmlEntities(match[2] ?? "").trim();
    const name = stripHtml(match[3] ?? "");
    if (!providerId || !modelSlug) {
      continue;
    }

    const nvidiaId = `${providerId}/${modelSlug}`;
    records.set(nvidiaId, {
      name: name || modelSlug,
      nvidia_id: nvidiaId,
      api_model_id: nvidiaId,
      family: inferFamily(nvidiaId),
      context_window: undefined,
      max_output_tokens: undefined,
      input_type: inferInputType(name || modelSlug),
      availability: true,
      supports_tools: undefined,
      reasoning: undefined,
      parser_quirks: inferParserQuirks(nvidiaId),
      latency_ms: undefined,
      language_support: undefined,
      value_sources: undefined,
      model_card_url: `https://build.nvidia.com/${nvidiaId}`,
      source: "build.nvidia.com/models",
      card_extracted: true,
    });
  }

  return [...records.values()].sort((a, b) => a.nvidia_id.localeCompare(b.nvidia_id));
}

function extractCatalogPageCountFromHtml(html: string): number {
  const match = html.match(/of\s+(\d+)\s+pages/i);
  if (!match?.[1]) {
    return 1;
  }
  const parsed = Number.parseInt(match[1], 10);
  return Number.isInteger(parsed) && parsed > 1 ? parsed : 1;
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

function parseHtmlCatalogPage(html: string): ProviderNvidiaModelMetadata[] {
  const extracted = extractCatalogJsonFromHtml(html);
  const parsedJson = parseNvidiaCatalogJson(extracted);
  if (parsedJson.length > 0) {
    return parsedJson;
  }
  return parseServerRenderedCatalogHtml(html);
}

function mergeCatalogPages(pages: ProviderNvidiaModelMetadata[][]): ProviderNvidiaModelMetadata[] {
  const records = new Map<string, ProviderNvidiaModelMetadata>();
  for (const page of pages) {
    for (const record of page) {
      records.set(record.nvidia_id, record);
    }
  }
  return [...records.values()].sort((a, b) => a.nvidia_id.localeCompare(b.nvidia_id));
}

export async function fetchNvidiaMetadata(params?: {
  url?: string;
  fetchImpl?: typeof fetch;
}): Promise<ProviderNvidiaModelMetadata[]> {
  const fetchImpl = params?.fetchImpl ?? fetch;
  const url = params?.url ?? "https://build.nvidia.com/models";
  const requestHeaders = {
    accept: "application/json,text/html;q=0.9",
  };
  const response = await fetchImpl(url, {
    headers: {
      ...requestHeaders,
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
  const firstPage = parseHtmlCatalogPage(html);
  const requestUrl = new URL(url);
  if (requestUrl.searchParams.has("page")) {
    return firstPage;
  }
  const pageCount = extractCatalogPageCountFromHtml(html);
  if (pageCount <= 1) {
    return firstPage;
  }

  const pages: ProviderNvidiaModelMetadata[][] = [firstPage];
  for (let page = 2; page <= pageCount; page += 1) {
    const pageUrl = new URL(url);
    pageUrl.searchParams.set("page", String(page));
    const pageResponse = await fetchImpl(pageUrl.toString(), {
      headers: {
        ...requestHeaders,
      },
    });
    if (!pageResponse.ok) {
      throw new Error(`Failed to fetch NVIDIA metadata page ${page} from ${pageUrl}: ${pageResponse.status} ${pageResponse.statusText}`);
    }
    const pageContentType = pageResponse.headers.get("content-type") ?? "";
    if (pageContentType.includes("json")) {
      pages.push(parseNvidiaCatalogJson(await pageResponse.json()));
      continue;
    }
    pages.push(parseHtmlCatalogPage(await pageResponse.text()));
  }

  return mergeCatalogPages(pages);
}
