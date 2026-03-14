# AI Discovery Advisory Artifact Spec v1

## Purpose

This document defines the first advisory artifact for `v0.1.1-ai`.

Its purpose is to establish the first safe, inspectable, structured AI usage
path inside the local control-engine system.

This artifact is:

- advisory-only
- local-only
- non-authoritative
- separate from canonical control artifacts

This artifact is not:

- a new decision layer
- a framework seed
- a mutation path for canonical artifacts
- an authority for scoring, promotion, routing, or runtime execution

## First use case

The first `v0.1.1-ai` use case is:

- NVIDIA discovery semantic advisory review

The first advisory scope is intentionally narrow:

- modality review
- input-type review
- task-family hint
- disagreement review against deterministic parser output

The advisory should run only on deterministically selected flagged rows.

## Advisory-only boundary

AI may:

- suggest
- classify
- summarize
- explain
- recommend review actions

AI may not:

- mutate `outputs/models.registry.latest.json`
- mutate any other canonical control artifact
- decide promotion eligibility
- decide routing
- decide runtime mutation
- execute OpenClaw changes

Absence of AI output must remain a valid system state.

## Artifact paths

Primary artifact:

- `outputs/ai.discovery_advisories.latest.json`

Optional append-only audit artifact:

- `audit/ai.suggestions.jsonl`

The append-only audit path is optional in `v0.1.1-ai`. The latest snapshot
artifact is the primary contract.

## Role classification

- audience:
  - operator-facing with structured machine readability
- authority class:
  - advisory-only
- contract stance:
  - valid to inspect or post-process read-only
  - not part of the canonical control-artifact chain

## Input selection policy

`v0.1.1-ai` uses one explicit input selection policy:

- `flagged_rows_only`

This policy exists to:

- reduce rate-limit pressure
- keep runs inspectable
- focus AI on ambiguous rows
- avoid full-catalog-by-default behavior

### Flagged row examples

Rows may be flagged when deterministic logic detects one or more of:

- keyword/parser suspicion
- weak or missing descriptive metadata
- a likely image/audio/document model classified as `text`
- conflicting name and metadata hints
- weak or missing model-card extraction

Examples of suspicion signals:

- model names containing `vision`, `vl`, `ocr`, `tts`, `asr`, `whisper`,
  `diffusion`, `flux`, `speech`, or `embed-vl`
- missing or null card-derived semantic hints
- deterministic modality or input-type output that conflicts with obvious name
  hints

## AI advisory backend boundary

The backend concept for `v0.1.1-ai` is:

- `AI advisory backend`

This is a narrow, replaceable, use-case-scoped backend boundary.

It is:

- replaceable
- in-repo
- limited to advisory generation
- versioned separately from core artifact policy versions

It is not:

- a generalized AI platform
- a multi-backend framework
- a plugin runtime

Current `v0.1.1-ai` stance:

- one backend/model only
- one advisory use case only
- no framework machinery

Backend identity/version metadata must be recorded separately from:

- `advisory_policy_version`

The backend is an execution backend, not control authority.

## Runtime mode and tool policy

The default runtime mode for `v0.1.1-ai` is:

- text-only generation
- strict structured JSON output

Tool use is conceptually representable, but:

- disabled by default
- not part of the primary `v0.1.1-ai` flow

The primary advisory flow must not include:

- tool traces
- tool-dependent behavior
- retrieval-dependent behavior

## Advisory artifact schema

### Top-level shape

```json
{
  "generated_at": "2026-03-12T23:30:00Z",
  "advisory_run_id": "ai-discovery:2026-03-12T23:30:00Z",
  "advisory_policy_version": "ai-discovery-advisory-v1",
  "advisory_type": "nvidia_discovery_semantic_review",
  "run_status": "partial",
  "runtime_mode": "local_text_json",
  "input_summary": {},
  "advisory_backend": {},
  "rows": [],
  "summary": {}
}
```

### Top-level fields

- `generated_at`
  - ISO timestamp for artifact generation
- `advisory_run_id`
  - stable run identifier for this advisory execution
- `advisory_policy_version`
  - version of the advisory contract/prompt/policy logic
- `advisory_type`
  - fixed first value:
    - `nvidia_discovery_semantic_review`
- `run_status`
  - run-level completion state
- `runtime_mode`
  - fixed first value:
    - `local_text_json`
- `input_summary`
  - counts and input selection metadata
- `advisory_backend`
  - backend identity/version metadata
- `rows`
  - per-subject advisory rows
- `summary`
  - useful aggregate counts

## Run-level status

Allowed `run_status` values:

- `completed`
  - every selected row reached `advised`
- `partial`
  - at least one selected row reached `advised`, but one or more rows were
    skipped or failed
- `failed`
  - the advisory run failed before producing useful row output
- `skipped`
  - no advisory work was performed because AI was disabled, no backend was
    configured, or no rows were selected

## Input summary schema

```json
{
  "input_mode": "live_fetch",
  "source_url": "https://build.nvidia.com/models",
  "selection_policy": "flagged_rows_only",
  "requested_row_count": 217,
  "selected_row_count": 12,
  "advised_row_count": 8,
  "skipped_row_count": 3,
  "failed_row_count": 1
}
```

### Input summary fields

- `input_mode`
  - `live_fetch` or `snapshot_file`
- `source_url`
  - source URL when known, else `null`
- `selection_policy`
  - fixed first value:
    - `flagged_rows_only`
- `requested_row_count`
  - row count seen before flagging
- `selected_row_count`
  - row count sent for advisory review
- `advised_row_count`
  - rows with `row_status = advised`
- `skipped_row_count`
  - rows with skipped states
- `failed_row_count`
  - rows with failed states

## Advisory backend metadata schema

```json
{
  "advisory_backend_provider": "google",
  "advisory_backend_model_id": "gemini-2.5-flash",
  "advisory_backend_version": "gemini-discovery-v1",
  "tool_calling_enabled": false
}
```

### Advisory backend fields

- `advisory_backend_provider`
- `advisory_backend_model_id`
- `advisory_backend_version`
- `tool_calling_enabled`

These fields are boundary metadata, not control authority.

## Row schema

### Per-row shape

```json
{
  "advisory_id": "ai-discovery:row-001",
  "subject_type": "nvidia_discovery_model",
  "source_id": "catalog:openai/whisper-large-v3",
  "provider_id": "nvidia",
  "model_id": "openai/whisper-large-v3",
  "row_status": "advised",
  "current_state": {},
  "ai_assessment": {},
  "confidence": 0.78,
  "confidence_label": "medium",
  "uncertainty_flags": [],
  "disagreement_fields": [
    "recommended_input_type",
    "recommended_modalities"
  ],
  "recommended_action": "human_review",
  "backend_error": null
}
```

### Row fields

- `advisory_id`
  - stable per-row advisory identifier
- `subject_type`
  - fixed first value:
    - `nvidia_discovery_model`
- `source_id`
  - deterministic discovery row identifier
- `provider_id`
  - expected first value:
    - `nvidia`
- `model_id`
  - canonical Registry-bound model identifier
- `row_status`
  - row execution/result status
- `current_state`
  - structured deterministic state reviewed by AI
- `ai_assessment`
  - structured advisory output
- `confidence`
  - backend self-assessed confidence, nullable
- `confidence_label`
  - human-readable confidence bucket
- `uncertainty_flags`
  - explicit ambiguity indicators
- `disagreement_fields`
  - fields where AI assessment differs from deterministic parser output
- `recommended_action`
  - bounded next-step suggestion
- `backend_error`
  - nullable backend error summary for failed rows

## Row-level states

Allowed `row_status` values:

- `advised`
- `skipped_rate_limited`
- `skipped_invalid_input`
- `failed_backend_error`

### Meaning

- `advised`
  - structured advisory output is present
- `skipped_rate_limited`
  - row was selected but not processed because the backend was rate-limited
- `skipped_invalid_input`
  - row was selected but advisory input was invalid or incomplete for the
    backend contract
- `failed_backend_error`
  - backend execution failed for the row

## Current state schema

The deterministic state passed into AI should stay bounded and inspectable.

```json
{
  "model_name": "whisper-large-v3",
  "api_model_id": "openai/whisper-large-v3",
  "deterministic_input_type": "text",
  "deterministic_modalities": ["text"],
  "parser_quirks": [],
  "card_extracted": false,
  "source_hints": ["name_contains_whisper"],
  "selection_reasons": ["keyword_parser_suspicion"]
}
```

### Current state fields

- `model_name`
- `api_model_id`
- `deterministic_input_type`
  - `text`, `multimodal`, `audio`, `vision`, or `null`
- `deterministic_modalities`
  - normalized parser output list
- `parser_quirks`
  - current parser-quirk hints if any
- `card_extracted`
  - whether meaningful card extraction occurred
- `source_hints`
  - bounded hint strings derived from deterministic parsing
- `selection_reasons`
  - deterministic reasons why this row was selected

## AI assessment schema

```json
{
  "recommended_input_type": "audio",
  "recommended_modalities": ["audio"],
  "task_family_hint": "speech_to_text",
  "explanation": "Model name and source hints suggest speech recognition rather than text generation."
}
```

### AI assessment fields

- `recommended_input_type`
  - `text`, `multimodal`, `audio`, `vision`, or `null`
- `recommended_modalities`
  - normalized modality list or `null`
- `task_family_hint`
  - bounded task-family vocabulary value
- `explanation`
  - short advisory explanation, nullable

## Confidence semantics

### Numeric confidence

- `confidence` is backend self-assessed advisory confidence
- it is not a calibrated truth probability
- it is not a replacement for deterministic evidence
- it may be `null` when no meaningful confidence can be provided

### Confidence label

Allowed `confidence_label` values:

- `low`
- `medium`
- `high`
- `unknown`

Confidence labels are human-readable buckets, not control authority.

### Uncertainty flags

`uncertainty_flags` are required whenever ambiguity, weak evidence, or backend
limitations are present.

Example uncertainty flags:

- `weak_name_signal`
- `missing_card_metadata`
- `conflicting_hints`
- `low_backend_confidence`
- `rate_limited_context`
- `sparse_input`

## Disagreement fields

`disagreement_fields` must list only fields where AI differs from deterministic
parser output.

Allowed initial disagreement targets:

- `recommended_input_type`
- `recommended_modalities`
- `task_family_hint`

If there is no disagreement, this array should be empty.

## Recommended action set

Allowed `recommended_action` values:

- `keep_parser_output`
- `human_review`
- `add_parser_rule_candidate`
- `insufficient_signal`

### Meaning

- `keep_parser_output`
  - AI sees no actionable disagreement
- `human_review`
  - disagreement exists and should be reviewed manually
- `add_parser_rule_candidate`
  - repeated/clear disagreement suggests a deterministic parser rule candidate
- `insufficient_signal`
  - available evidence is too weak for a useful recommendation

## Task-family hint vocabulary

To avoid taxonomy sprawl, `v0.1.1-ai` uses a bounded vocabulary.

Allowed `task_family_hint` values:

- `text_generation`
- `image_generation`
- `speech_to_text`
- `text_to_speech`
- `ocr_document`
- `embedding`
- `multimodal_understanding`
- `unknown`

This field is advisory only and must not become a routing or scoring authority.

## Failure and fallback behavior

### System validity

The canonical system remains valid with:

- zero AI output
- no advisory artifact
- a `skipped` run
- a `partial` run
- a `failed` run

### Required fallback rule

AI failure must degrade to:

- no advisory

It must not degrade to:

- system incomplete
- blocked control-engine execution

### Partial run acceptance

Partial AI output is acceptable in `v0.1.1-ai`.

This is required because the first backend may be:

- rate-limited
- temporarily unavailable
- partially successful across rows

## Summary block

The top-level `summary` block should provide compact run counts.

```json
{
  "row_count": 12,
  "advised_count": 8,
  "skipped_count": 3,
  "failed_count": 1,
  "disagreement_count": 5,
  "high_confidence_disagreement_count": 2
}
```

### Summary fields

- `row_count`
  - total row count in the artifact
- `advised_count`
  - rows with `row_status = advised`
- `skipped_count`
  - rows with skipped states
- `failed_count`
  - rows with failed states
- `disagreement_count`
  - rows with one or more disagreement fields
- `high_confidence_disagreement_count`
  - rows with disagreement and `confidence_label = high`

## Guardrails

1. Never let AI write canonical artifacts directly.
2. Never let AI mutate OpenClaw runtime state directly.
3. Keep advisory outputs separate from canonical control artifacts.
4. Keep deterministic fallback valid with zero AI output.
5. Keep the backend boundary narrow and replaceable.
6. Do not turn this artifact into a framework seed.

## Out of scope

Explicitly out of scope for `v0.1.1-ai`:

- AI mutation of canonical discovery output
- AI authority for scoring, promotion, routing, or runtime mutation
- tool-using primary advisory flow
- multi-backend orchestration
- generalized AI plugin framework
- hosted AI service extraction
- full-catalog-by-default advisory execution

## Implementation readiness

This spec is intended to be implementation-ready for the first `v0.1.1-ai`
pass.

The next step after this spec is:

- implement one narrow NVIDIA discovery advisory module against this artifact
  contract
- keep all AI behavior optional, local, and non-authoritative
