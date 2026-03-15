# Thin CLI Module

The Thin CLI is the execution shell over the extracted control-engine layers.

Its current `v0.2` job is to:

- invoke extracted modules in the correct order
- load and persist canonical artifacts
- display operator-facing summaries
- trigger narrow Runtime Integration apply helpers

## Responsibilities

- build `models.registry.latest.json` from a local NVIDIA discovery adapter path
- build source-specific Evaluation evidence artifacts
- build `fusion.evaluation_input.v1` from explicit evidence artifacts
- build `models.evaluation.latest.json` and `models.scores.latest.json` from explicit evaluation input files
- build `telemetry.history.jsonl` and `telemetry.latest.json` from explicit telemetry input files
- build `promotion.latest.json` from canonical score and telemetry artifacts
- build `routing.latest.json` and `audit/routing.decisions.jsonl` from canonical score, telemetry, and promotion artifacts
- build `runtime_context.latest.json` from observed OpenClaw state
- build `agent_policies.latest.json` from explicit policy input files
- build `openclaw.model_definitions.latest.json` from canonical Registry linkage plus local capability profiles
- build and persist Runtime Integration status from existing artifacts
- apply supported OpenClaw config changes through Runtime Integration helpers
- display `status.latest.json`

## Non-responsibilities

This layer does not:

- reinterpret legality
- infer policy from OpenClaw config
- add OpenClaw-specific decision logic outside Runtime Integration
- add a "build everything" orchestration layer

## Commands

- `runtime-context snapshot`
- `agent-policy build`
- `discovery-nvidia build`
- `ai-discovery-advisory build`
- `evaluation-evidence-nvidia build`
- `evaluation-evidence-aa build`
- `evaluation-evidence-semantic build`
- `evaluation-semantic-producer build`
- `evaluation-producer build`
- `evaluation build`
- `telemetry-producer build`
- `telemetry build`
- `promotion build`
- `routing build`
- `model-definitions build`
- `integration plan`
- `integration apply`
- `status`

## Operator Guide

For the current local refresh / inspect / apply flow and the primary
"what happened?" diagnostics path, see:

- `docs/operator_runbook_and_diagnostics_v1.md`

## Current Limits

- discovery support is currently limited to one local NVIDIA adapter path
- live NVIDIA discovery validation is manual; automated coverage stays snapshot-backed
- live Gemini advisory validation is manual/opt-in; automated coverage stays fake-backend-backed
- `evaluation build` currently requires an explicit evaluation input JSON/JSON5 file
  and prefers the wrapped `fusion.evaluation_input.v1` source artifact shape
- `evaluation-evidence-nvidia build` emits a source-specific NVIDIA model-card
  evidence artifact with per-model page capture and does not produce final
  Evaluation rows
- `evaluation-evidence-aa build` emits a source-specific Artificial Analysis
  evidence artifact from the AA LLM data API plus public model-page factual
  supplements and does not produce final Evaluation rows
- `evaluation-evidence-semantic build` emits a source-specific semantic /
  artificial-analysis evidence artifact and does not produce final Evaluation rows
- `evaluation-semantic-producer build` emits the same semantic-analysis
  evidence artifact from Fusion-owned Registry + NVIDIA evidence analysis over
  explicit selected offerings
- `evaluation-producer build` requires both NVIDIA and Artificial Analysis
  evidence artifacts and emits `outputs/fusion.evaluation_input.latest.json`
- `telemetry build` currently requires an explicit telemetry input JSON/JSON5 file
  and prefers the wrapped `fusion.telemetry_input.v1` source artifact shape
- `telemetry-producer build` emits `outputs/fusion.telemetry_input.latest.json`
  from Fusion-owned live probe observations over selected Registry offerings
- `agent-policy build` currently accepts explicit JSON/JSON5 input files
- `model-definitions build` currently requires an explicit local capability-profile input file
- `integration apply` treats the canonical OpenClaw model-definition artifact as the authoritative apply-time registration input

The current real artifact chain is practical end to end:

1. `discovery-nvidia build`
2. `evaluation-evidence-nvidia build`
3. `evaluation-evidence-aa build`
4. `evaluation-producer build`
5. `evaluation build`
6. `telemetry-producer build`
7. `telemetry build`
8. `promotion build`
9. `routing build`
10. `runtime-context snapshot`
11. `agent-policy build`
12. `model-definitions build`
13. `integration plan`

## `integration apply` model-definition authority

Normal path:

- build `outputs/openclaw.model_definitions.latest.json`
- run `integration apply`
- let Runtime Integration consume the canonical artifact for registration apply

Explicit path:

- `integration apply --model-definitions <path>`
- expected input is the canonical OpenClaw model-definitions artifact shape

Legacy rendered-definition payloads are not accepted by `integration apply`.
If `--model-definitions` points at a non-canonical payload, the CLI fails
deliberately and instructs the operator to provide the canonical artifact shape.

## Testing

Current tests cover:

- usage/help handling
- missing-artifact failure handling
- NVIDIA discovery build from snapshot input
- NVIDIA model-card evidence artifact build from snapshot input
- semantic analysis evidence artifact build from explicit input
- semantic analysis evidence artifact build from the Fusion-owned semantic producer
- Evaluation producer build from approved evidence artifacts
- evaluation and score artifact build from explicit evaluation input
- telemetry history/latest artifact build from explicit telemetry input
- Fusion-owned telemetry source artifact build from live probe observations
- promotion artifact build from score and telemetry artifacts
- routing artifact build plus audit logging from score, telemetry, and promotion artifacts
- AI discovery advisory artifact build from NVIDIA snapshot input
- Gemini advisory env validation and safe no-partial-write failure handling
- runtime-context snapshot orchestration
- agent-policy artifact build from input file
- model-definition artifact build from registry plus profile input
- integration plan/apply flow over temp-dir artifacts
- applied-actions-only audit logging
- status summary rendering

See:

- `tests/thin_cli.test.ts`

## Preferred real input shapes

`evaluation build --input-file <path>` supports:

- preferred: wrapped `fusion.evaluation_input.v1` artifact
- compatibility: raw array payload
- compatibility: `{ records: [...] }`
- compatibility: `{ evaluations: [...] }`

The wrapped artifact is the preferred real-input path because it keeps source
provenance explicit without widening the command surface.

`telemetry build --input-file <path>` supports:

- preferred: wrapped `fusion.telemetry_input.v1` artifact
- compatibility: raw array payload
- compatibility: `{ records: [...] }`
- compatibility: `{ telemetry: [...] }`

The wrapped Telemetry artifact is the preferred real-input path because it
keeps source provenance explicit without teaching Fusion to guess timeout or
failure semantics.

## Telemetry producer flow

The current Fusion-owned Telemetry source path is:

1. `telemetry-producer build`
2. `telemetry build --input-file outputs/fusion.telemetry_input.latest.json`

This keeps live probe observation, Telemetry source persistence, and rollup
generation clearly separated.

## Evaluation evidence flow

The current Fusion-owned Evaluation source path is:

1. `evaluation-evidence-nvidia build`
2. `evaluation-evidence-aa build`
3. `evaluation-producer build`
4. `evaluation build --input-file outputs/fusion.evaluation_input.latest.json`

This keeps source evidence, producer logic, and downstream Evaluation
persistence clearly separated.

`evaluation-evidence-semantic build --input-file <path>` remains available for
explicit manual or fixture input. `evaluation-semantic-producer build` remains
available as a bounded supplemental path, but the current preferred real
producer path is NVIDIA evidence plus Artificial Analysis evidence into the
Fusion Evaluation producer. The producer may now emit partial Evaluation rows
when at least one workload dimension is explicitly supported; unsupported
dimensions remain absent and downstream layers consume sparse score coverage
safely.
