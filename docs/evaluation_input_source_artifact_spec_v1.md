# Evaluation Input Source Artifact Specification v1

## Purpose

This document defines the preferred real input contract for:

- `npm exec tsx src/cli/index.ts evaluation build --input-file <path>`

The goal is to keep Evaluation-source provenance explicit without widening the
operator command surface or teaching Fusion to infer missing semantics.

This artifact may be produced by:

- external producers
- local Fusion-owned evidence producers

The current Fusion-owned producer path combines approved source-specific
evidence artifacts and emits this contract without changing the downstream
`evaluation build` command.

## Artifact identity

- artifact type:
  - `fusion.evaluation_input.v1`
- role:
  - explicit source/input artifact
- authority class:
  - machine-facing source contract
- non-responsibility:
  - this is not the canonical Evaluation artifact

## Required artifact-level fields

- `artifact_type`
  - must equal `fusion.evaluation_input.v1`
- `generated_at`
  - source-artifact generation timestamp
- `producer`
  - object describing the source producer
- `records`
  - array of Evaluation input rows

## Recommended artifact-level fields

- `registry_generated_at`
  - when the source rows were aligned against a specific Registry snapshot
- `source_artifacts`
  - source artifact references or IDs used to produce the rows
- `notes`
  - human-oriented producer notes

## Producer object

Required:

- `name`
- `kind`

Optional:

- `version`

## Required row fields

Each row must contain:

- `offering_id`
- `capability_features`
  - one or more supported workload dimensions
  - unsupported dimensions remain absent/unknown
- `confidence`
- `compatibility_prior`

## Optional row fields

- `provider_throughput_profile`
  - `rpm_ceiling`
  - `tpm_ceiling`
  - `concurrency_ceiling`
  - `burst_score`
- `evidence`
  - `source_ids`
  - `benchmark_families`

## Honesty constraints

Fusion must not:

- infer missing capability dimensions
- invent `confidence`
- invent `compatibility_prior`
- treat benchmark latency output as Evaluation input
- treat absent dimensions as zero-quality dimensions

Any producer that emits `fusion.evaluation_input.v1` is asserting that these
semantics already exist explicitly in the source.

## Compatibility

For fixture and test convenience, `evaluation build` may still accept:

- a raw array of `EvaluationInputRecord` rows
- `{ records: [...] }`
- `{ evaluations: [...] }`

These compatibility forms are not the preferred real-input contract.

## Example

```json
{
  "artifact_type": "fusion.evaluation_input.v1",
  "generated_at": "2026-03-14T10:00:00Z",
  "producer": {
    "name": "real-source-export",
    "kind": "external_profile_export",
    "version": "v1"
  },
  "registry_generated_at": "2026-03-14T09:40:00Z",
  "source_artifacts": [
    "artifact://source-a"
  ],
  "notes": [
    "Rows aligned against the current canonical Registry."
  ],
  "records": [
    {
      "offering_id": "nvidia::provider/model",
      "capability_features": {
        "general": 82,
        "coding": 76,
        "agentic_tools": 68,
        "math_reasoning": 71,
        "multilingual": 55,
        "long_context": 88
      },
      "confidence": 84,
      "compatibility_prior": 90,
      "provider_throughput_profile": {
        "rpm_ceiling": 120,
        "tpm_ceiling": 600000
      },
      "evidence": {
        "source_ids": [
          "artifact://source-row-123"
        ]
      }
    }
  ]
}
```
