# Telemetry Input Source Artifact Specification v1

## Purpose

This document defines the preferred real input contract for:

- `npm exec tsx src/cli/index.ts telemetry build --input-file <path>`

The goal is to keep Telemetry-source provenance explicit without widening the
operator command surface or teaching Fusion to guess missing operational
semantics.

## Artifact identity

- artifact type:
  - `fusion.telemetry_input.v1`
- role:
  - explicit source/input artifact
- authority class:
  - machine-facing source contract
- non-responsibility:
  - this is not the canonical Telemetry rollup artifact

## Required artifact-level fields

- `artifact_type`
  - must equal `fusion.telemetry_input.v1`
- `generated_at`
  - source-artifact generation timestamp
- `producer`
  - object describing the source producer
- `records`
  - array of raw Telemetry input rows

## Recommended artifact-level fields

- `registry_generated_at`
  - when the source rows were aligned against a specific Registry snapshot
- `source_artifacts`
  - source artifact references or IDs used to produce the rows
- `notes`
  - human-oriented producer notes
- `probe_suite_id`
  - optional stable identifier for the probe suite or benchmark family
- `run_id`
  - optional source-run identifier

## Producer object

Required:

- `name`
- `kind`

Optional:

- `version`

## Required row fields

Each row must contain:

- `record_id`
- `offering_id`
- `probe_timestamp`
- `success`
- `timeout`

## Conditional / optional row fields

- `latency_ms`
  - required when `success=true`
- `error_class`
- `raw_error`
- `runtime_context_ref`
- `measurement_kind`
- `first_token_latency_ms`
- `total_latency_ms`
- `source_ids`

## Honesty constraints

Fusion must not:

- guess `timeout`
- guess `error_class` from free text unless a declared mapping exists
- infer multiple per-probe rows from aggregate results that do not expose them
- treat operational benchmark output as Evaluation truth

Any producer that emits `fusion.telemetry_input.v1` is asserting that timeout
and success/failure semantics already exist explicitly in the source.

## Compatibility

For fixture and test convenience, `telemetry build` may still accept:

- a raw array of `TelemetryRecordInput` rows
- `{ records: [...] }`
- `{ telemetry: [...] }`

These compatibility forms are not the preferred real-input contract.

## Example

```json
{
  "artifact_type": "fusion.telemetry_input.v1",
  "generated_at": "2026-03-14T12:00:00Z",
  "producer": {
    "name": "fusion-probe-runner",
    "kind": "local_probe_suite",
    "version": "v1"
  },
  "registry_generated_at": "2026-03-14T11:40:00Z",
  "source_artifacts": [
    "artifact://probe-run-123"
  ],
  "probe_suite_id": "general-latency-smoke",
  "run_id": "run-2026-03-14T12:00:00Z",
  "records": [
    {
      "record_id": "probe-a-1",
      "offering_id": "nvidia::nvidia/model-a",
      "probe_timestamp": "2026-03-14T11:58:00Z",
      "latency_ms": 124,
      "success": true,
      "timeout": false,
      "measurement_kind": "single_prompt_latency",
      "source_ids": [
        "artifact://probe-row-1"
      ]
    }
  ]
}
```
