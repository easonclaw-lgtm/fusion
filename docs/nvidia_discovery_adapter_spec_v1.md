# NVIDIA Discovery Adapter Spec v1

## Purpose

This document defines the first real provider-specific discovery adapter for `v0.1.1-nv`.

Its purpose is to validate the boundary:

- NVIDIA source
- to `RegistrySourceRecord[]`
- to `outputs/models.registry.latest.json`

This is a discovery adapter contract, not a framework seed.

## Adapter class

This component is a **discovery adapter**.

It is:

- provider-specific
- replaceable
- local
- in-repo
- versioned separately from core artifact policy versions

It is not:

- a multi-provider discovery framework
- a generic ingestion platform
- a hosted scraping service
- a scheduler or crawler platform

## Source input boundary

The adapter consumes NVIDIA catalog/source payloads only.

In `v0.1.1-nv`, it should support two input modes:

- live fetch from the current NVIDIA source for local/manual validation
- fixture or snapshot input for deterministic tests

The adapter boundary stops at source acquisition and normalization. It should not pull downstream Registry, Evaluation, or Routing concerns into the adapter.

## Output boundary

The adapter outputs:

- `RegistrySourceRecord[]`

This is the only canonical handoff from the NVIDIA discovery adapter into the core control-engine stack.

The Registry layer remains the authority for:

- canonical provider IDs
- canonical model IDs
- canonical offering IDs
- source coverage persistence

## Adapter versioning

The NVIDIA discovery adapter should expose its own adapter version field, tracked separately from core artifact policy versions.

Suggested field:

- `discovery_adapter_version`

Suggested initial value:

- `nvidia-discovery-v1`

This version is boundary metadata. It is not control authority.

## Mapping contract

The adapter maps NVIDIA source data into `RegistrySourceRecord[]`.

Each record must include:

- `source_id`
- `source_type`
- `provider_id`
- `model_id`

### Required fields

The adapter should populate these whenever the NVIDIA source makes them available and they are needed to preserve useful Registry meaning:

- `source_id`
  - stable provenance anchor for the source row or logical source entry
- `source_type`
  - likely `catalog` or `model_card`
- `provider_id`
  - `nvidia`
- `model_id`
  - provider-scoped source model identifier

### Preferred mapped fields

These should be mapped when present and trustworthy:

- `provider_name`
- `model_name`
- `offering_name`
- `modalities`
- `aliases`
- `metadata`

### Inferred fields

The adapter may infer a small set of fields when the inference is explicit, deterministic, and provider-local.

Acceptable `v0.1.1-nv` inference examples:

- `provider_name: "NVIDIA"`
- `source_type` classification when the source origin is explicit in code
- normalization of obvious modality labels into the Registry-expected shape

Inference should remain narrow and obvious. The adapter should not guess broad semantic facts that belong in later evaluation or enrichment layers.

### Ignored fields

The adapter should ignore NVIDIA payload fields that do not help produce a clean `RegistrySourceRecord[]` handoff for Registry.

Examples of likely ignored or deferred fields:

- benchmark/ranking values
- live telemetry
- routing hints
- orchestrator-specific compatibility judgments
- OpenClaw-specific execution settings

Those belong in later layers or separate adapters, not in discovery.

## Determinism and test boundary

The adapter must be deterministic for fixed source input.

Current `v0.1.1-nv` expectations:

- fixture input produces stable `RegistrySourceRecord[]`
- semantically equivalent input order produces identical mapped records
- required field omissions are handled explicitly
- malformed source rows are either rejected or skipped according to documented rules, never silently half-normalized

Tests should primarily target:

- NVIDIA payload or snapshot
- to mapped `RegistrySourceRecord[]`

Then one integration test should validate:

- mapped records
- to `buildRegistryArtifact(...)`
- to `outputs/models.registry.latest.json`

## Validation rules

The adapter should explicitly define behavior for:

- missing source identifiers
- missing model identifiers
- duplicate logical source entries
- malformed payload structures
- unsupported or unknown modality/source shapes

For `v0.1.1-nv`, the default preference should be:

- reject invalid structural input in tests
- fail loudly on malformed live payloads unless a clearly documented skip rule exists

## Local inspectability

The adapter path should be inspectable from the CLI.

`v0.1.1-nv` should expose one local command that can:

- fetch or load NVIDIA source data
- map it into `RegistrySourceRecord[]`
- feed Registry
- persist `outputs/models.registry.latest.json`

This command should aid validation. It should not become a general refresh or automation subsystem.

## Relationship to later AI advisory work

Deterministic discovery mapping remains the adapter authority in `v0.1.1-nv`.

If `v0.1.1-ai` adds advisory review for modality or input-type semantics:
- that review should consume the adapter output or normalized discovery inputs
- it should persist separately from canonical Registry output
- it must not silently replace the adapter’s canonical output in `v0.1.1-ai`

This keeps discovery authoritative and AI advisory.

## Out of scope

Explicitly out of scope for `v0.1.1-nv`:

- multi-provider discovery abstraction
- dynamic discovery plugin system
- scheduler or crawler loop
- hosted service extraction
- benchmark/ranking enrichment inside discovery
- compatibility inference for orchestrator behavior
- generic ingestion framework
- separate repository or package split

## Success criteria

`v0.1.1-nv` discovery adapter work is complete when:

- one real NVIDIA source path produces `RegistrySourceRecord[]`
- the mapped records feed the existing Registry layer cleanly
- the path is deterministic enough to test
- one validation flow replaces synthetic discovery input with NVIDIA-derived records
- the adapter remains clearly isolated from core decision layers
