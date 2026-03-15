# Evaluation Artificial Analysis Evidence Artifact Specification v1

## Purpose

This document defines the source-specific Artificial Analysis Evaluation
evidence artifact.

Artifact type:

- `fusion.evaluation_artificial_analysis_evidence.v1`

## Role

- machine-facing source evidence artifact
- producer input to the Fusion Evaluation producer
- explicit comparative-evidence source only
- not a canonical Evaluation artifact

## What this source can support honestly

- explicit benchmark-family coverage signals such as:
  - general / intelligence
  - coding
  - agentic
  - long-context
  - multilingual
  - math when AA exposes explicit math-oriented benchmark data
- public model facts such as:
  - context window
  - modality support
  - provider availability
- pricing / speed evidence for later producer-side compatibility logic
- source provenance from the AA API and public model pages

## What this source cannot support honestly

- direct canonical Evaluation rows
- final `confidence`
- final `compatibility_prior`
- guessed coverage for models that AA does not explicitly score

## Required fields

- `artifact_type`
- `generated_at`
- `registry_generated_at`
- `adapter`
- `source_surfaces`
- `record_count`
- `unmapped_record_count`
- `records`

Each record must include:

- `offering_id`
- `provider_id`
- `model_id`
- `source_id`
- `source_ids`
- `api_evidence`
- `page_evidence`
- `support`

## Honesty constraints

- AA evidence remains source evidence, not canonical Evaluation truth
- unsupported or unmapped rows must be omitted rather than guessed
- missing dimension support must not be fabricated
- source-native metrics must not be silently re-labeled as Fusion
  `confidence` or `compatibility_prior`
