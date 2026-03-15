# Evaluation NVIDIA Model-Card Evidence Artifact Specification v1

## Purpose

This document defines the source-specific Evaluation evidence artifact produced
from NVIDIA discovery/model-card metadata.

Artifact type:

- `fusion.evaluation_nvidia_model_card_evidence.v1`

## Role

- machine-facing source evidence artifact
- producer input to the Fusion Evaluation producer
- not a canonical Evaluation artifact
- not final scoring authority

## What this source can support honestly

- provider/model/offering provenance
- explicit provider-native model-card facts such as:
  - context window when explicitly stated
  - max output tokens when explicitly stated
  - supports-tools flag when explicitly present
  - reasoning flag when explicitly present
  - language-support signals when explicitly card-derived
- limited capability-support coverage metadata for:
  - `agentic_tools`
  - `math_reasoning`
  - `multilingual`
  - `long_context`
- per-model page evidence such as:
  - page title
  - meta description
  - extracted page phrases
  - page-level capability hints derived from explicit phrases
  - page fetch provenance

## What this source cannot support honestly

- `general`
- `coding`
- `confidence`
- `compatibility_prior`
- final Evaluation rows by itself

## Required fields

- `artifact_type`
- `generated_at`
- `registry_generated_at`
- `adapter`
- `input_mode`
- `record_count`
- `records`

## Record shape

Each record includes:

- `offering_id`
- `provider_id`
- `model_id`
- `source_id`
- `model_card_url`
- `card_extracted`
- `page_evidence`
- `facts`
- `support`

The `page_evidence` block is source-specific and provenance-heavy. It contains:

- fetch status
- page/canonical URLs
- extracted text snippets
- normalized extracted phrases
- page-derived capability hints
- page-derived context-window hints when present

The `support` block may interpret explicit page phrases into source-supported
coverage, but it must not become final Evaluation truth.

The `support` block must state which Evaluation semantics this source
explicitly supports and which remain unsupported or unstated.

## Current producer rule relationship

This artifact is required by the Fusion Evaluation producer, but it does not
by itself authorize final Evaluation semantics.
