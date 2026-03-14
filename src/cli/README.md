# Thin CLI Module

The Thin CLI is the execution shell over the extracted control-engine layers.

Its job in v0.1 is to:

- invoke extracted modules in the correct order
- load and persist canonical artifacts
- display operator-facing summaries
- trigger narrow Runtime Integration apply helpers

## Responsibilities

- build `models.registry.latest.json` from a local NVIDIA discovery adapter path
- build `runtime_context.latest.json` from observed OpenClaw state
- build `agent_policies.latest.json` from explicit policy input files
- build `openclaw.model_definitions.latest.json` from canonical Registry linkage plus local capability profiles
- build and persist Runtime Integration status from existing artifacts
- apply supported OpenClaw config changes through Runtime Integration helpers
- display `status.latest.json`

## Non-responsibilities

This layer does not:

- recompute scores
- recompute promotion
- recompute routing
- reinterpret legality
- infer policy from OpenClaw config
- add OpenClaw-specific decision logic outside Runtime Integration

## Commands

- `runtime-context snapshot`
- `agent-policy build`
- `discovery-nvidia build`
- `ai-discovery-advisory build`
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
- `agent-policy build` currently accepts explicit JSON/JSON5 input files
- `model-definitions build` currently requires an explicit local capability-profile input file
- `integration apply` treats the canonical OpenClaw model-definition artifact as the authoritative apply-time registration input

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
