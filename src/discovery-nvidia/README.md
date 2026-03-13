# NVIDIA Discovery Adapter

This module is the first real provider-specific discovery adapter for
`v0.1.1-nv`.

Its job is narrow:

- acquire NVIDIA catalog/source metadata
- map it deterministically into `RegistrySourceRecord[]`
- hand those records to the Registry layer

## Responsibilities

- provide one provider-specific live-fetch path for local/manual validation
- provide one fixture/snapshot-compatible mapping path for deterministic tests
- expose the lightweight adapter version boundary
- keep NVIDIA payload volatility isolated from Registry

## Non-responsibilities

This adapter does not:

- canonicalize provider/model/offering IDs
- compute scores
- compute telemetry
- infer promotion or routing
- become a multi-provider framework
- become a scheduler or hosted service

## Boundary

The canonical handoff from this adapter into the core stack is:

- `RegistrySourceRecord[]`

Registry remains the authority for canonical identity and source coverage.

## Input modes

- live fetch via the current NVIDIA catalog URL
- local snapshot/fixture input for deterministic tests and CLI inspection

## Validation status

What is deterministically tested:

- snapshot/fixture input parsing
- deterministic mapping to `RegistrySourceRecord[]`
- Registry integration from mapped records
- Thin CLI snapshot build path

What is manually live-validated:

- `discovery-nvidia build` without `--input-file`
- fetch from `https://build.nvidia.com/models`
- mapping of the live payload into `RegistrySourceRecord[]`
- build of `outputs/models.registry.latest.json`

Latest manual live validation:

- date: `2026-03-12`
- source: `https://build.nvidia.com/models`
- result: success
- observed registry size: `215` models / `215` offerings

What remains true after live validation:

- live fetch works
- current NVIDIA payload shape still matches the adapter assumptions closely
- Registry handoff still works cleanly

What is still only partially validated semantically:

- modality and input-type fidelity are still heuristic
- some live catalog entries that look image/audio/document-oriented still
  normalize as `text` because the current NVIDIA parser relies on catalog/card
  hints rather than a stronger provider-native modality contract

## Adapter version

Current adapter version:

- `nvidia-discovery-v1`

This is boundary metadata, not control authority.

## Usage

Fetch live metadata:

```ts
const metadata = await fetchNvidiaDiscoveryMetadata();
const records = mapNvidiaMetadataToRegistrySourceRecords(metadata);
```

Build an inspectable mapping result:

```ts
const result = buildNvidiaDiscoveryMappedResult({
  generatedAt: "2026-03-12T20:56:58Z",
  metadata,
  inputMode: "live_fetch",
  sourceUrl: "https://build.nvidia.com/models",
});
```

Then pass the records to Registry:

```ts
const registry = buildRegistryArtifact({
  generatedAt: result.generated_at,
  records: result.records,
});
```

Manual live validation from the Thin CLI:

```bash
npm run thin -- discovery-nvidia build --catalog-url https://build.nvidia.com/models
```

## Testing

Current tests cover:

- deterministic mapping from NVIDIA metadata snapshots to `RegistrySourceRecord[]`
- input-order invariance
- duplicate NVIDIA logical source rejection
- live provider ID / model ID handoff shape
- Registry integration from mapped NVIDIA records
- Thin CLI `discovery-nvidia build` path from snapshot input

Manual validation is intentionally separate from the automated test suite so the
tests remain deterministic and fixture-backed.

See:

- `tests/discovery_nvidia.test.ts`
