# Model Definitions Module

This module closes the remaining local Runtime Integration catalog-registration
seam for `v0.1.1`.

It produces the canonical local artifact:

- `outputs/openclaw.model_definitions.latest.json`

This artifact is the authoritative apply-time registration input for OpenClaw Runtime Integration.

## Responsibilities

- build deterministic OpenClaw model-definition rows from:
  - canonical Registry offering metadata
  - local `CapabilityProfile` inputs
  - the existing OpenClaw renderer contract
- persist a rewrite-only latest artifact for local inspection and Runtime
  Integration apply
- validate artifact shape and machine-stable invariants before persistence and
  consumption

## Non-responsibilities

This module does not:

- decide promotion legality
- decide routing
- infer desired bindings
- become a multi-runtime abstraction layer
- replace Registry or Evaluation

## Input boundary

The builder consumes explicit local inputs:

- `RegistryArtifact`
- `CapabilityProfile[]`

Rows are produced only for profile model IDs that can be linked back to
canonical Registry offerings. Profiles without Registry linkage are ignored in
`v0.1.1` rather than guessed into the artifact.

## Artifact contract

Each row contains:

- `model_id`
- `provider_id`
- non-empty `offering_ids`
- `definition`

Where:

- `model_id` is unique within the artifact
- `definition.id` must equal `model_id`
- `offering_ids` are sorted and deduplicated

## Usage

Build the artifact with:

```ts
const artifact = buildOpenClawModelDefinitionsArtifact({
  generatedAt: "2026-03-12T18:45:00Z",
  registry,
  profiles,
});
```

Persist it with:

```ts
await writeOpenClawModelDefinitionsArtifact(artifact);
```

Create an apply-time lookup index with:

```ts
const definitionsById = createOpenClawModelDefinitionIndex(artifact);
```

The normal operator flow is:

- `model-definitions build`
- `integration apply`

not direct rendered-definition injection.

## Testing

Current tests cover:

- empty artifact behavior
- order invariance
- duplicate profile model ID rejection
- invalid artifact row rejection
- sorted/deduplicated offering linkage
- persistence path and contents
- Thin CLI build/apply flow through the canonical artifact

See:

- `tests/model_definitions.test.ts`
