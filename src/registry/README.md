# Registry / Discovery Module

This module is the first extracted layer of the rebuilt NVMOD control engine.

Its job is to turn raw discovery records into a canonical Registry artifact that
downstream layers can trust.

## Responsibility

The Registry layer is responsible for:
- canonical Provider identity
- canonical Model identity
- canonical Offering identity
- alias capture
- modality capture
- source coverage and provenance
- writing `outputs/models.registry.latest.json`

The Registry layer is intentionally narrow. It does **not** do:
- evaluation or scoring
- runtime telemetry
- promotion policy
- routing
- OpenClaw mutation

## Files

- `types.ts`
  - Registry input and output types
- `normalize.ts`
  - deterministic normalization helpers for provider/model/offering IDs
- `build.ts`
  - artifact materialization from raw source records
- `persist.ts`
  - writer for `outputs/models.registry.latest.json`
- `index.ts`
  - public exports

## Core Types

### Input: `RegistrySourceRecord`

Represents one raw discovery observation from a source such as:
- a catalog
- a model card
- a manual seed
- an inferred record

Important fields:
- `source_id`
- `source_type`
- `provider_id`
- `model_id`
- optional names, aliases, modalities, and metadata

### Output: `RegistryArtifact`

The canonical Registry artifact contains:
- `generated_at`
- `providers`
- `models`
- `offerings`
- `source_map`

This is the v0.1 target for `outputs/models.registry.latest.json`.

Downstream layers must consume `outputs/models.registry.latest.json` rather than
raw discovery records directly.

In v0.1, a Model is the canonical provider-scoped model identity, while an
Offering is the concrete provider-scoped registry entry that downstream layers
evaluate and route.

## Canonicalization Rules

Current v0.1 assumptions:
- `provider_id` is normalized to lowercase slug form
- `model_id` is normalized to lowercase slug form
- canonical model ID is stored as `provider/model`
- canonical offering ID is stored as `provider::provider/model`

Examples:
- provider: `NVIDIA` -> `nvidia`
- model: `Llama-3.3 Nemotron Super 49B v1` -> `llama-3.3-nemotron-super-49b-v1`
- canonical model: `nvidia/llama-3.3-nemotron-super-49b-v1`
- canonical offering: `nvidia::nvidia/llama-3.3-nemotron-super-49b-v1`

These choices are meant to keep downstream identity stable and deterministic.

## Provenance Model

Provenance is represented in two places:

- `offerings[].source_coverage`
  - compact list of source IDs that contributed to the offering
- `source_map`
  - row-level mapping from source record to canonical provider/model/offering IDs

This lets later layers trace:
- where an offering came from
- which sources touched it
- how raw source records were reconciled

## How Building Works

`buildRegistryArtifact()` processes many `RegistrySourceRecord`s and:
- merges repeated provider observations
- merges repeated model observations
- merges repeated offering observations
- unions aliases
- unions modalities
- merges metadata snapshots shallowly
- accumulates `source_coverage`
- emits deterministic sorted arrays

Sorting is deliberate so fixture tests stay stable.

### Deterministic merge rule

Merge behavior must not depend on raw input order.

For repeated observations of the same canonical offering, records are processed in
a deterministic order based on:
1. canonical offering ID
2. source type priority
3. `source_id`

Current v0.1 source type priority:
- `inferred`
- `catalog`
- `model_card`
- `manual`

Later records in that deterministic order win for conflicting shallow metadata and
string-preference fields such as `provider_name`, `model_name`, and
`offering_name`.

## Invalid input handling

The builder currently rejects:
- blank `source_id`
- blank `provider_id`
- blank `model_id`
- duplicate `source_id`

Duplicate `source_id` is treated as an error because it would weaken provenance.

Empty `records` input is allowed and produces an empty artifact with deterministic
empty arrays.

## How To Use

Basic usage:

```ts
import {
  buildRegistryArtifact,
  writeRegistryArtifact,
  type RegistrySourceRecord,
} from "./index.js";

const records: RegistrySourceRecord[] = [
  {
    source_id: "catalog:nvidia",
    source_type: "catalog",
    provider_id: "nvidia",
    provider_name: "NVIDIA",
    model_id: "deepseek-r1",
    model_name: "DeepSeek R1",
    aliases: ["deepseek_r1"],
    modalities: ["text"],
    metadata: { context_window: 128000 },
  },
];

const artifact = buildRegistryArtifact({
  generatedAt: new Date().toISOString(),
  records,
});

await writeRegistryArtifact(artifact);
```

By default the writer targets:
- `outputs/models.registry.latest.json`

Project root resolution uses:
- `process.env.NVMOD_PROJECT_ROOT`
- otherwise `process.cwd()`

## Current Limits

This module is intentionally minimal for the first pass.

Known limits:
- metadata merging is shallow
- no schema validation beyond TypeScript shape
- no source confidence weighting yet
- no cross-provider model unification beyond canonical IDs
- no artifact version field yet

These are acceptable for the first extracted layer and can be tightened by later passes.

## Testing

Current tests cover:
- deterministic provider/model/offering ID normalization
- empty input behavior
- input-order-invariant artifact generation
- alias deduplication and modality union behavior
- shallow metadata conflict resolution
- deterministic provider field merging
- source-type-priority merge behavior
- minimal valid record handling
- duplicate `source_id` rejection
- invalid required field rejection
- source_map completeness and canonical alignment
- deterministic sorting across all artifact arrays
- cross-provider separation for logically similar models
- artifact persistence path and output directory creation

See:
- `tests/registry.test.ts`
