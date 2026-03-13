# AI Discovery Advisory Module

This module implements the first `v0.1.1-ai` advisory path:

- NVIDIA discovery semantic advisory review for `flagged_rows_only`

It produces the separate advisory artifact:

- `outputs/ai.discovery_advisories.latest.json`

That artifact is non-authoritative and exists for inspection, advisory evaluation,
and future backend comparison rather than canonical control authority.

## Responsibilities

- select deterministically flagged NVIDIA discovery rows
- prioritize semantically richer flagged rows ahead of generic weak-metadata rows
- send those rows to one narrow AI advisory backend
- persist a structured, non-authoritative advisory artifact
- make partial and failed advisory work explicit

## Advisory-only boundary

This module may:

- suggest semantic interpretations
- highlight disagreement with deterministic parser output
- recommend review actions

This module may not:

- mutate canonical discovery output
- mutate Registry artifacts
- decide promotion, routing, or runtime mutation
- become a generalized AI platform

## Current backend stance

`v0.1.1-ai` uses one fake/deterministic backend for tests and local contract
validation, and one opt-in Gemini backend for manual local live validation.

The current primary flow is text-only with structured JSON output, and tool use
is disabled by default.

The Gemini path is manual/local only, requires `GEMINI_API_KEY`, and should be
run against a small flagged subset such as `--max-rows 5` or `--max-rows 8`.

## Why this is not a framework

The backend boundary is replaceable, but it is intentionally:

- use-case-scoped
- in-repo
- single-backend
- non-pluggable at runtime

Replaceable is a boundary property, not a reason to build a framework.

## Current limits

- fake backend remains the default
- Gemini is opt-in only and is not used by automated tests
- no tool-calling flow
- advisory rows are selected only from deterministic flagging rules
- canonical control artifacts remain valid with zero advisory output
