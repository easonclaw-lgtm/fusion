# Evaluation Semantic Producer Module

This module owns the Fusion-side producer that turns approved source evidence
into:

- `outputs/evaluation.semantic_analysis_evidence.latest.json`

It sits upstream of:

- `evaluation-producer build`
- `fusion.evaluation_input.v1`
- `evaluation build`

## Responsibilities

- consume canonical Registry identity plus NVIDIA model-card evidence
- run a narrow semantic-analysis backend over selected offerings
- emit explicit semantic-analysis evidence rows only when the backend supports
  them honestly
- omit unsupported rows rather than fabricate semantics

## Non-responsibilities

- canonical Evaluation persistence
- score computation
- telemetry generation
- promotion or routing
- generalized benchmarking or orchestration

## Current producer shape

- operator must select explicit `offering_id` values
- current backends:
  - `gemini`
  - `fake` for tests
- output remains the existing semantic evidence artifact type:
  - `fusion.evaluation_semantic_analysis_evidence.v1`

## Honesty constraints

- do not emit a row if model-card evidence is too weak
- do not fabricate missing capability dimensions
- do not fabricate `confidence`
- do not fabricate `compatibility_prior`
- AI-assisted output remains explicit evidence, not scoring authority
