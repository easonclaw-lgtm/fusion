# Model Definition Artifact Spec v1

## Purpose

This document defines the canonical local artifact that closes the remaining
Runtime Integration catalog-registration seam in `v0.1.1`.

Its purpose is to replace ad hoc externally supplied OpenClaw model-definition
files with a stable local artifact that Runtime Integration and the Thin CLI can
consume as the authoritative apply-time path.

This is a seam-closure artifact, not a new decision layer.

## Role in the system

This artifact exists between the extracted control artifacts and the narrow
OpenClaw adapter boundary:

- upstream control artifacts decide:
  - which model IDs are legal
  - which model IDs should be registered
  - which model IDs should be bound as primary and fallbacks
- the model-definition artifact provides the concrete OpenClaw-renderable model
  definitions required to apply those registration decisions locally

This artifact does not decide:

- scores
- promotion legality
- routing
- desired bindings

## Artifact path

- `outputs/openclaw.model_definitions.latest.json`

This is a rewrite-only latest snapshot. Historical registration changes belong
in Runtime Integration audit logs rather than in this artifact.

## Producer and consumers

### Producer

- local OpenClaw model-definition builder

In `v0.1.1`, the builder is expected to derive rows from canonical local model
and offering metadata plus the existing OpenClaw renderer contract. It is not a
free-form manual definition bag and should not become a second discovery layer.

### Primary consumers

- Runtime Integration apply helpers
- Thin CLI `integration apply`

### Secondary consumers

- local operator inspection during `v0.1.1`
- future validation/reporting helpers

## Scope

This artifact is intentionally OpenClaw-specific in `v0.1.1`.

It is allowed to carry rendered OpenClaw model definitions directly because the
current seam is an OpenClaw adapter seam, not a cross-runtime abstraction gap.

## Non-goals

This artifact does not:

- introduce multi-runtime model-definition abstraction
- introduce provider plug-in architecture
- replace Registry or Runtime Context
- carry promotion or routing decisions
- act as an append-only audit history

## Schema

```json
{
  "generated_at": "2026-03-12T18:42:24Z",
  "runtime_target": "openclaw",
  "definition_policy_version": "openclaw-model-definitions-v1",
  "rows": [
    {
      "model_id": "nvidia/llama-3.3-70b-instruct",
      "provider_id": "nvidia",
      "offering_ids": ["nvidia::llama-3.3-70b-instruct"],
      "definition": {
        "id": "nvidia/llama-3.3-70b-instruct",
        "name": "Llama 3.3 70B Instruct",
        "api": "openai-completions",
        "input": ["text"],
        "cost": {
          "input": 0,
          "output": 0,
          "cacheRead": 0,
          "cacheWrite": 0
        },
        "contextWindow": 131072,
        "maxTokens": 8192
      }
    }
  ],
  "summary": {
    "model_count": 1,
    "provider_counts": {
      "nvidia": 1
    }
  }
}
```

## Field rules

### Top-level fields

- `generated_at`
  - required ISO-8601 timestamp
- `runtime_target`
  - required
  - currently always `"openclaw"`
- `definition_policy_version`
  - required version stamp for the artifact contract and render behavior
- `rows`
  - always present
  - array, possibly empty
- `summary`
  - always present
  - counts must match the contents of `rows`
  - `summary.model_count` must equal `rows.length`

### Row fields

- `model_id`
  - required canonical provider-scoped model ID
  - globally unique within the artifact
- `provider_id`
  - required canonical provider ID
- `offering_ids`
  - always present
  - non-empty sorted unique array of canonical offering IDs that contributed to
    the row
  - required to preserve inspectable linkage back to canonical evaluated and
    promoted offerings in `v0.1.1`
- `definition`
  - required OpenClaw model-definition object
  - must satisfy the current OpenClaw renderer/validator contract

Repeated `provider_id` values across rows are expected and normal; each row is a
model-scoped definition entry, not a provider-scoped aggregate.

## Determinism rules

For fixed semantic inputs, the artifact must be deterministic.

Current `v0.1.1` expectations:

- `rows` are sorted by `model_id`
- `offering_ids` are sorted and deduplicated
- `summary.provider_counts` is keyed deterministically
- semantically equivalent input order must produce identical artifact output

## Validation rules

The builder should reject:

- duplicate `model_id` rows
- blank `model_id`
- blank `provider_id`
- invalid OpenClaw model definitions
- rows whose `definition.id` does not equal `model_id`
- rows whose `offering_ids` contain duplicates or blank values

## Missing-definition behavior

This artifact is a completion aid for Runtime Integration apply.

If a desired registered model is missing from this artifact:

- planning still remains valid
- binding-only actions may still be applied if already-registered models make
  them executable
- registration-dependent apply actions must be skipped rather than guessed

This keeps the model-definition artifact as an adapter input, not a source of
control authority.

## Relationship to Runtime Integration

Runtime Integration planning remains unchanged:

- it consumes Runtime Context, Agent Policy, Promotion, and Routing
- it decides the desired registered model set and desired bindings

Runtime Integration apply additionally consumes:

- `outputs/openclaw.model_definitions.latest.json`

only to execute catalog registration changes already decided upstream.

During apply, Runtime Integration may still reuse currently configured OpenClaw definitions for model IDs that are already registered in the runtime catalog. That is deliberate reconciliation behavior for existing runtime state, not a second authority for new desired registrations.

## Relationship to Thin CLI

The Thin CLI should treat this artifact as the authoritative local path for
OpenClaw registration apply.

In the first bounded `v0.2` hardening pass:

- `integration apply` expects the canonical artifact shape when
  `--model-definitions` is supplied
- legacy rendered-definition payloads are not accepted
- explicit `--model-definitions` input must hard-require the canonical artifact shape

## Stability expectations

The following fields should be treated as machine-stable in `v0.1.1`:

- `runtime_target`
- `definition_policy_version`
- `rows[].model_id`
- `rows[].provider_id`
- `rows[].offering_ids`
- `rows[].definition`

The following are convenience summary fields and may evolve with lower risk:

- `summary`

## Current limits

Current `v0.1.1` limits:

- OpenClaw is the only supported runtime target
- this artifact carries rendered OpenClaw definitions directly rather than a
  runtime-neutral intermediate form
- the rendering contract is still coupled to the existing OpenClaw model
  definition schema
- this artifact closes the local seam; it does not attempt broader provider or
  multi-runtime abstraction
