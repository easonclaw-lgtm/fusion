# Evaluation Evidence Producer Specification v1

## Purpose

This document defines the Fusion-owned producer that combines approved
Evaluation evidence artifacts into:

- `fusion.evaluation_input.v1`

## Current approved sources

- `fusion.evaluation_nvidia_model_card_evidence.v1`
- `fusion.evaluation_artificial_analysis_evidence.v1`

## Producer responsibilities

- read canonical Registry
- read approved source-specific evidence artifacts
- align evidence rows by canonical `offering_id`
- emit `fusion.evaluation_input.v1`
- omit unsupported rows rather than fabricate them

## Current row eligibility rules

A row is currently eligible only when:

- the `offering_id` exists in the canonical Registry artifact
- a matching NVIDIA model-card evidence row exists
- a matching Artificial Analysis evidence row exists
- the combined evidence supports at least one workload dimension explicitly
- the Artificial Analysis evidence row exposes numeric benchmark-backed values
  for every workload dimension the producer emits
- the producer can still derive honest row-level `confidence` and
  `compatibility_prior`

Unsupported workload dimensions remain absent and unknown. If none of the above
can be satisfied, the row is omitted.

## Current value ownership

Current producer behavior is intentionally narrow:

- Artificial Analysis evidence owns the explicit comparative benchmark signals
  used for `capability_features`
- NVIDIA model-card evidence provides source provenance plus corroborating
  provider-native compatibility facts
- the producer derives final `confidence` and `compatibility_prior` from
  explicit evidence coverage and corroboration rules
- the producer does not invent or average missing capability semantics when AA
  does not expose them numerically
- the producer may emit partial rows; downstream scoring emits rows only for the
  supported workload dimensions that are actually present

## Output path

The current local producer command writes:

- `outputs/fusion.evaluation_input.latest.json`

That artifact is then consumed by:

- `evaluation build --input-file outputs/fusion.evaluation_input.latest.json`
