# Evaluation Semantic Analysis Evidence Artifact Specification v1

## Purpose

This document defines the source-specific semantic / artificial-analysis
Evaluation evidence artifact.

Artifact type:

- `fusion.evaluation_semantic_analysis_evidence.v1`

## Role

- machine-facing source evidence artifact
- producer input to the Fusion Evaluation producer
- explicit semantic evidence only
- not a canonical Evaluation artifact

## What this source can support honestly

- all six capability dimensions when explicitly supplied
- `confidence` when explicitly supplied
- `compatibility_prior` when explicitly supplied
- optional throughput hints
- provenance for manual, AI-assisted, or rule-based analysis

## What this source cannot support honestly

- silent authority on its own
- fabricated semantics for unsupported rows
- replacement of Registry identity or NVIDIA source provenance

## Required fields

- `artifact_type`
- `generated_at`
- `registry_generated_at`
- `adapter`
- `record_count`
- `records`

Each record must include:

- `offering_id`
- `capability_features`
- `confidence`
- `compatibility_prior`
- `analysis`

The `analysis` block must include:

- `analysis_kind`
- `summary`

Optional analysis provenance includes:

- `source_ids`
- `benchmark_families`
- `uncertainty_flags`
- `advisory_artifact_ids`

## Honesty constraints

- missing capability dimensions must not be guessed
- missing `confidence` must not be guessed
- missing `compatibility_prior` must not be guessed
- AI-assisted analysis must remain explicit evidence, not silent scoring
  authority
- producer-side omission is preferred to fabricated rows when source signal is
  too weak
