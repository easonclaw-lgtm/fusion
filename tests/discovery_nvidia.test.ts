import { describe, expect, it } from "vitest";
import {
  buildNvidiaDiscoveryMappedResult,
  fetchNvidiaDiscoveryMetadata,
  mapNvidiaMetadataToRegistrySourceRecords,
  normalizeNvidiaDiscoveryMetadataEntries,
  type NvidiaDiscoveryMetadata,
} from "../src/discovery-nvidia/index.js";
import { buildRegistryArtifact } from "../src/registry/index.js";

function makeNvidiaMetadataSnapshot(): NvidiaDiscoveryMetadata[] {
  return [
    {
      name: "NVIDIA B",
      nvidia_id: "nvidia/b",
      api_model_id: "nvidia/b",
      family: "nvidia",
      context_window: 131072,
      max_output_tokens: 8192,
      input_type: "text",
      availability: true,
      supports_tools: true,
      reasoning: false,
      parser_quirks: [],
      latency_ms: 0,
    },
    {
      name: "NVIDIA A",
      nvidia_id: "nvidia/a",
      api_model_id: "nvidia/a",
      family: "nvidia",
      context_window: 131072,
      max_output_tokens: 8192,
      input_type: "multimodal",
      availability: true,
      supports_tools: true,
      reasoning: false,
      parser_quirks: ["xml_wrapper"],
      latency_ms: 42,
      language_support: {
        language_codes: ["en", "ja"],
        language_count: 2,
        source: "nvidia_card",
      },
      value_sources: {
        context_window: "explicit",
        max_output_tokens: "fallback",
      },
      model_card_url: "https://example.com/models/nvidia-a",
      source: "catalog",
      card_extracted: true,
    },
  ];
}

describe("discovery-nvidia", () => {
  it("maps a normalized NVIDIA metadata snapshot deterministically into RegistrySourceRecord rows", () => {
    const records = mapNvidiaMetadataToRegistrySourceRecords(makeNvidiaMetadataSnapshot());
    expect(records).toEqual([
      {
        source_id: "catalog:nvidia/a",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        model_id: "nvidia/a",
        model_name: "NVIDIA A",
        aliases: ["nvidia/a"],
        offering_name: "nvidia/a",
        modalities: ["image", "text"],
        metadata: {
          discovery_adapter_version: "nvidia-discovery-v1",
          api_model_id: "nvidia/a",
          family: "nvidia",
          context_window: 131072,
          max_output_tokens: 8192,
          input_type: "multimodal",
          availability: true,
          supports_tools: true,
          reasoning: false,
          parser_quirks: ["xml_wrapper"],
          latency_ms: 42,
          language_support: {
            language_codes: ["en", "ja"],
            language_count: 2,
            source: "nvidia_card",
          },
          value_sources: {
            context_window: "explicit",
            max_output_tokens: "fallback",
          },
          model_card_url: "https://example.com/models/nvidia-a",
          source: "catalog",
          card_extracted: true,
        },
      },
      {
        source_id: "catalog:nvidia/b",
        source_type: "catalog",
        provider_id: "nvidia",
        provider_name: "NVIDIA",
        model_id: "nvidia/b",
        model_name: "NVIDIA B",
        aliases: ["nvidia/b"],
        offering_name: "nvidia/b",
        modalities: ["text"],
        metadata: {
          discovery_adapter_version: "nvidia-discovery-v1",
          api_model_id: "nvidia/b",
          family: "nvidia",
          context_window: 131072,
          max_output_tokens: 8192,
          input_type: "text",
          availability: true,
          supports_tools: true,
          reasoning: false,
          parser_quirks: [],
          latency_ms: 0,
          language_support: null,
          value_sources: null,
          model_card_url: null,
          source: null,
          card_extracted: null,
        },
      },
    ]);
  });

  it("builds the same mapped result regardless of NVIDIA snapshot record order", () => {
    const forward = buildNvidiaDiscoveryMappedResult({
      generatedAt: "2026-03-12T21:30:00Z",
      metadata: makeNvidiaMetadataSnapshot(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-discovery.json",
    });
    const reversed = buildNvidiaDiscoveryMappedResult({
      generatedAt: "2026-03-12T21:30:00Z",
      metadata: [...makeNvidiaMetadataSnapshot()].reverse(),
      inputMode: "snapshot_file",
      sourceUrl: "/tmp/nvidia-discovery.json",
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects duplicate NVIDIA logical source entries", () => {
    expect(() => normalizeNvidiaDiscoveryMetadataEntries([
      makeNvidiaMetadataSnapshot()[0]!,
      {
        ...makeNvidiaMetadataSnapshot()[0]!,
        name: "Duplicate NVIDIA B",
      },
    ])).toThrow('Duplicate NVIDIA logical source entries are not allowed: nvidia/b');
  });

  it("keeps the Registry handoff clean without doubling provider prefixes", () => {
    const records = mapNvidiaMetadataToRegistrySourceRecords(makeNvidiaMetadataSnapshot());
    const registry = buildRegistryArtifact({
      generatedAt: "2026-03-12T21:35:00Z",
      records,
    });

    expect(registry.models.map((model) => model.id)).toEqual(["nvidia/a", "nvidia/b"]);
    expect(registry.offerings.map((offering) => offering.offering_id)).toEqual(["nvidia::nvidia/a", "nvidia::nvidia/b"]);
    expect(registry.source_map).toEqual([
      {
        source_id: "catalog:nvidia/a",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/a",
        offering_id: "nvidia::nvidia/a",
      },
      {
        source_id: "catalog:nvidia/b",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "nvidia/b",
        offering_id: "nvidia::nvidia/b",
      },
    ]);
  });

  it("rejects malformed snapshot records with invalid required fields", () => {
    expect(() => normalizeNvidiaDiscoveryMetadataEntries([
      {
        ...makeNvidiaMetadataSnapshot()[0]!,
        nvidia_id: "",
      },
    ])).toThrow("metadata[0].nvidia_id must be a non-empty string.");
  });

  it("parses the current server-rendered NVIDIA catalog card HTML when embedded JSON is absent", async () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <body>
          <a href="/models">Models</a>
          <div class="nv-card-root">
            <a data-linkbox-overlay="true" href="/nvidia/nemotron-3-nano-30b-a3b">
              <span>nemotron-3-nano-30b-a3b</span>
            </a>
          </div>
          <div class="nv-card-root">
            <a data-linkbox-overlay="true" href="/deepseek-ai/deepseek-v3_2">
              <span>deepseek-v3.2</span>
            </a>
          </div>
        </body>
      </html>
    `;

    const metadata = await fetchNvidiaDiscoveryMetadata({
      fetchImpl: async () =>
        new Response(html, {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
          },
        }),
    });

    expect(metadata).toEqual([
      expect.objectContaining({
        name: "deepseek-v3.2",
        nvidia_id: "deepseek-ai/deepseek-v3_2",
        api_model_id: "deepseek-ai/deepseek-v3_2",
        family: "deepseek-ai",
        input_type: "text",
        availability: true,
        model_card_url: "https://build.nvidia.com/deepseek-ai/deepseek-v3_2",
        source: "build.nvidia.com/models",
        card_extracted: true,
      }),
      expect.objectContaining({
        name: "nemotron-3-nano-30b-a3b",
        nvidia_id: "nvidia/nemotron-3-nano-30b-a3b",
        api_model_id: "nvidia/nemotron-3-nano-30b-a3b",
        family: "nvidia",
        input_type: "text",
        availability: true,
        model_card_url: "https://build.nvidia.com/nvidia/nemotron-3-nano-30b-a3b",
        source: "build.nvidia.com/models",
        card_extracted: true,
      }),
    ]);
  });

  it("walks paginated server-rendered catalog pages when the default live catalog is paged", async () => {
    const page1 = `
      <html>
        <body>
          <a data-linkbox-overlay="true" href="/nvidia/nemotron-3-nano-30b-a3b">
            <span>nemotron-3-nano-30b-a3b</span>
          </a>
          <span>of 2 pages</span>
        </body>
      </html>
    `;
    const page2 = `
      <html>
        <body>
          <a data-linkbox-overlay="true" href="/deepseek-ai/deepseek-v3_2">
            <span>deepseek-v3.2</span>
          </a>
        </body>
      </html>
    `;

    const requestedUrls: string[] = [];
    const metadata = await fetchNvidiaDiscoveryMetadata({
      url: "https://build.nvidia.com/models",
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === "https://build.nvidia.com/models") {
          return new Response(page1, {
            status: 200,
            headers: {
              "content-type": "text/html; charset=utf-8",
            },
          });
        }
        if (url === "https://build.nvidia.com/models?page=2") {
          return new Response(page2, {
            status: 200,
            headers: {
              "content-type": "text/html; charset=utf-8",
            },
          });
        }
        return new Response("not found", { status: 404, statusText: "Not Found" });
      },
    });

    expect(requestedUrls).toEqual([
      "https://build.nvidia.com/models",
      "https://build.nvidia.com/models?page=2",
    ]);
    expect(metadata.map((entry) => entry.nvidia_id)).toEqual([
      "deepseek-ai/deepseek-v3_2",
      "nvidia/nemotron-3-nano-30b-a3b",
    ]);
  });
});
