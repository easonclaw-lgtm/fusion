import { fetchNvidiaMetadata } from "./provider_fetch.js";
import type { NvidiaDiscoveryMetadata } from "./types.js";

export async function fetchNvidiaDiscoveryMetadata(params?: {
  url?: string;
  fetchImpl?: typeof fetch;
}): Promise<NvidiaDiscoveryMetadata[]> {
  return fetchNvidiaMetadata({
    url: params?.url,
    fetchImpl: params?.fetchImpl,
  });
}
