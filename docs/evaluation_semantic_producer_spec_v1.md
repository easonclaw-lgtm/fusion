# Evaluation Semantic Producer Specification v1

## Purpose

This document defines the first Fusion-owned producer path for:

- `outputs/evaluation.semantic_analysis_evidence.latest.json`

## Role

- machine-facing producer over approved Evaluation evidence inputs
- upstream of `evaluation-producer build`
- upstream of `fusion.evaluation_input.v1`
- not the canonical Evaluation artifact

## Current input sources

Required:

- canonical Registry artifact
- NVIDIA model-card evidence artifact

Current operator scoping:

- explicit selected `offering_id` values

## Current command path

```bash
npm exec tsx src/cli/index.ts evaluation-semantic-producer build \
  --offering-ids <csv>
```

Optional explicit paths:

- `--registry <path>`
- `--nvidia-evidence <path>`

Optional backend selection:

- `--backend fake|gemini`
- `--api-key-env <env-name>`
- `--model-id <id>`

## Backend responsibility

The backend must either:

- emit a complete explicit semantic row, or
- omit the row with an explicit omission reason

It must not:

- emit partial capability rows
- guess missing `confidence`
- guess missing `compatibility_prior`

## Emitted row requirements

Every emitted row must include:

- all six capability dimensions
- `confidence`
- `compatibility_prior`
- analysis summary
- explicit provenance IDs

## Omission rules

Rows must be omitted when:

- model-card evidence is too weak for honest semantic analysis
- the backend explicitly reports insufficient signal

Builds should fail if zero rows can be emitted honestly.

## Honesty constraints

- AI-assisted output remains explicit evidence only
- canonical Registry identity is not rewritten here
- NVIDIA evidence provenance must remain visible
- unsupported rows must be omitted rather than fabricated
