# AI Usage Decision Matrix for v0.1 / v0.1.1

## Purpose
This document evaluates where AI may be useful *inside* the local system without changing the core build strategy.

`v0.1` and `v0.1.1` remain local, contract-driven systems built from deterministic layers:
- Registry / Discovery
- Evaluation / Scoring
- Runtime Telemetry
- Promotion Policy
- Routing Engine
- OpenClaw Runtime Integration
- Thin CLI

The goal of this document is **not** to make AI the system authority. The goal is to identify where AI can add leverage while preserving deterministic contracts, testability, and operator trust.

## Decision Principle
Use the following default rule:

- **Code-first** for any function that must be deterministic, reproducible, auditable, or safe.
- **AI-assisted** for messy, text-heavy, fuzzy, cross-source, or explanatory functions.
- **AI-reviewed** when AI can propose a result, but a human or explicit approval step should be required before persistence or execution.
- **Avoid AI in v0.1 / v0.1.1** when the failure cost is high and the deterministic implementation is clear.

## Evaluation Dimensions

| Dimension | Meaning |
|---|---|
| Business Value | How much the function matters to user value or operator productivity |
| Determinism Requirement | How important exact repeatability and auditability are |
| Input Ambiguity | How messy, incomplete, or text-heavy the inputs are |
| Failure Cost | How harmful a wrong answer is |
| AI Leverage | How much AI can improve over normal rules/programming |
| AI Reliability | How likely AI is to produce a trustworthy answer in this use case |
| Code Effort | Relative implementation difficulty with normal programming |
| Code Reliability | How strong and predictable a code-first implementation would be |
| Recommended Mode | Code-only, AI-assisted, AI-reviewed, or Avoid AI |

## System-Level Recommendation

### Strong v0.1 / v0.1.1 guidance
- Keep **scoring, promotion, routing, artifacts, and runtime execution code-driven**.
- Use AI primarily for:
  - source reconciliation
  - metadata extraction
  - failure classification
  - summaries and explanations
  - advisory diagnostics
- Do **not** let AI directly mutate local runtime state.
- Do **not** let AI become the authority for live routing or switching.

## Candidate Functions by Layer

| Layer | Candidate Function | Business Value | Determinism Requirement | Input Ambiguity | Failure Cost | AI Leverage | AI Reliability | Code Effort | Code Reliability | Recommended Mode | Notes |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| Registry / Discovery | Cross-source model alias matching | High | Medium | High | Medium | High | Medium | Medium | Medium | AI-assisted | Use exact/rules-first match, then AI suggestions for unresolved aliases |
| Registry / Discovery | Model-card fact extraction | High | Medium | High | Medium | High | Medium | Medium | High | AI-assisted | Good for extracting benchmark labels, context limits, provider notes from semi-structured text |
| Registry / Discovery | Duplicate offering detection | Medium | Medium | Medium | Medium | Medium | Medium | Low | High | AI-assisted | Keep deterministic fingerprints first; AI handles fuzzy naming collisions |
| Registry / Discovery | NVIDIA modality/input-type advisory review | Medium | Medium | High | Medium | High | Medium | Low | Medium | AI-assisted | Good first `v0.1.1-ai` use case because it is advisory and inspectable |
| Evaluation / Scoring | Benchmark-family mapping for unknown labels | Medium | High | Medium | Medium | Medium | Medium | Medium | High | AI-reviewed | AI can propose mappings, but canonical mapping table should remain explicit |
| Evaluation / Scoring | Sparse capability inference from prose | Low-Medium | High | High | High | Medium | Low | Medium | Medium | Avoid AI in v0.1 / v0.1.1 for scoring authority | May be useful later as a low-confidence advisory signal only |
| Evaluation / Scoring | Human-readable offering summary | Medium | Low | Medium | Low | High | High | Low | High | AI-assisted | Good for docs, dashboards, CLI explanations |
| Evaluation / Scoring | Workload Offering Score calculation | Very High | Very High | Low | High | Low | Low | Medium | Very High | Code-only | Core score must remain deterministic |
| Runtime Telemetry | Probe failure classification | High | Medium | High | Medium | High | Medium | Medium | Medium | AI-assisted | Useful for grouping noisy logs into parser/rate-limit/timeout/tool failures |
| Runtime Telemetry | Health-window summarization | Medium | Low | Medium | Low | High | High | Low | High | AI-assisted | Good operator-facing summary, not authoritative state |
| Runtime Telemetry | Predictive degradation forecasting | Low | Medium | Medium | Medium | Low-Medium | Low | High | Low-Medium | Avoid AI in v0.1 / v0.1.1 | Not worth the complexity yet |
| Promotion Policy | Promotion/demotion explanation | Medium | Low | Low | Low | High | High | Low | High | AI-assisted | Safe if based on structured facts |
| Promotion Policy | Promotion eligibility decision | Very High | Very High | Low | High | Low | Low | Medium | Very High | Code-only | Keep policy deterministic |
| Routing Engine | Routing explanation and reason synthesis | High | Low | Medium | Low | High | High | Low | High | AI-assisted | Strong use case if inputs are structured |
| Routing Engine | Close-call manual override suggestion | Medium | Medium | Medium | Medium | Medium | Medium | Low | High | AI-assisted | Useful as operator suggestion only |
| Routing Engine | Contextual Live Routing Score calculation | Very High | Very High | Medium | Very High | Low | Low | Medium | Very High | Code-only | Live routing must stay reproducible |
| OpenClaw Runtime Integration | Runtime drift summary | Medium | Medium | Medium | Low-Medium | High | Medium | Medium | High | AI-assisted | Code computes diffs; AI explains them |
| OpenClaw Runtime Integration | CLI command planning | Medium | High | Low | High | Medium | Medium | Medium | High | Code-first | AI can help explain the plan, but execution paths should be explicit code |
| OpenClaw Runtime Integration | Config repair suggestion | Medium | Medium | High | Medium | Medium | Medium-Low | Medium | Medium | AI-reviewed | Advisory only; never auto-apply |
| Thin CLI | Status/report narrative | Medium | Low | Low | Low | High | High | Low | High | AI-assisted | Nice UX win without taking control authority |
| Cross-cutting | Golden-fixture anomaly explanation | Medium | Low | Medium | Low | Medium | Medium | Low | High | AI-assisted | Useful when a layer output changes unexpectedly |

## Recommended Execution Modes

### 1. Code-only
Use for functions where correctness and reproducibility matter most.

**Code-only areas**
- Workload Offering Score calculation
- routing decision calculation
- promotion eligibility
- pool legality
- canonical artifact generation
- OpenClaw state mutation
- CLI execution
- switch execution

### 2. AI-assisted
Use where AI improves understanding but does not become the authority.

**AI-assisted areas**
- alias reconciliation suggestions
- model-card fact extraction
- telemetry failure classification
- explanation generation
- runtime drift summaries
- operator-facing status text
- discovery semantic advisory review

### 3. AI-reviewed
Use when AI can propose a result, but approval is required before persistence.

**AI-reviewed areas**
- unknown benchmark-family mapping proposals
- config repair suggestions
- compatibility workaround suggestions

### 4. Avoid AI in v0.1 / v0.1.1
Use this when the deterministic design is clear and failure cost is too high.

**Avoid-AI areas**
- final scoring authority
- promotion authority
- routing authority
- automatic config mutation
- automatic switch execution

## Recommended v0.1 / v0.1.1 Priority Order

If AI is added, prioritize in this order:

1. **Routing and promotion explanations**
2. **Telemetry failure classification**
3. **Cross-source alias and metadata reconciliation**
4. **Runtime drift summaries**
5. **Benchmark mapping suggestions**
6. **Discovery semantic advisory review**
7. **Manual repair suggestions**

This sequence keeps AI away from control authority while still delivering meaningful operator value.

## Practical Design Pattern

### Pattern: structured core, AI shell
1. Code produces structured artifacts.
2. AI reads structured artifacts or normalized advisory inputs.
3. AI returns explanation, classification, or suggestion.
4. Code remains the authority for persistence and execution.

This pattern fits the build philosophy:
- explicit inputs
- explicit outputs
- deterministic tests
- optional AI enrichment

## First implementation pattern for `v0.1.1-ai`

`v0.1.1-ai` should establish the first **safe, inspectable, non-authoritative AI advisory path** inside the system.

Recommended first pattern:
- one selected advisory backend/model
- text generation only
- strict structured JSON output
- tool use disabled by default
- advisory artifact kept separate from canonical control artifacts
- confidence and uncertainty required on every advisory row
- deterministic non-AI fallback always available

Recommended first use case:
- NVIDIA discovery semantic interpretation advisory
  - modality
  - input type
  - task-family hint
  - disagreement review against deterministic parser output

Clarification:
- although NVIDIA discovery semantic review is not the highest long-term
  general-value AI use case, it is intentionally the first implementation use
  case for `v0.1.1-ai` because it is the safest and cleanest advisory-only
  foundation pattern

This first pattern is meant to teach the system how AI should be used. It is not meant to make AI the control authority.

## AI advisory backend stance

The first AI path should use an **AI advisory backend** rather than a broad plugin framework.

Current stance:
- one selected backend/model is enough for the first version
- backend identity should be recorded in advisory artifact metadata
- backend versioning is separate from core artifact policy versions
- tool-calling capability may exist conceptually but is not part of the primary advisory flow
- backend failure must not invalidate canonical control artifacts

Suggested backend metadata fields:
- `advisory_backend_provider`
- `advisory_backend_model_id`
- `advisory_backend_version`
- `tool_calling_enabled`

## Advisory run and row status

The first advisory artifact should explicitly represent incomplete or failed AI work.

Suggested run-level statuses:
- `completed`
- `partial`
- `failed`
- `skipped`

Suggested row-level statuses:
- `advised`
- `skipped_rate_limited`
- `skipped_invalid_input`
- `failed_backend_error`

This is important even in `v0.1.1-ai`, because the first backend may be rate-limited or intermittently unavailable.

## Suggested output guardrails

If AI is used, apply the following guardrails:

1. **Never let AI write canonical artifacts directly.**
2. **Never let AI mutate OpenClaw runtime state directly.**
3. **Store AI outputs separately from canonical control artifacts.**
4. **Require confidence labels on AI-generated suggestions.**
5. **Require uncertainty flags when signals are sparse or conflicting.**
6. **Keep deterministic fallbacks for every AI-assisted feature.**
7. **Log the normalized structured inputs used to generate AI advisories.**
8. **Keep AI optional at the module boundary.**

## Optional supporting artifacts

If AI-assisted outputs are persisted, keep them clearly separate from canonical control files.

Suggested optional artifacts:
- `outputs/ai.discovery_advisories.latest.json`
- `outputs/explanations.latest.json`
- `outputs/diagnostics.latest.json`
- `audit/ai.suggestions.jsonl`

These artifacts must never replace:
- `models.registry.latest.json`
- `models.evaluation.latest.json`
- `models.scores.latest.json`
- `telemetry.latest.json`
- `promotion.latest.json`
- `routing.latest.json`
- `runtime_context.latest.json`
- `agent_policies.latest.json`
- `status.latest.json`

## Summary

The correct role of AI in `v0.1` / `v0.1.1` is:
- useful
- optional
- inspectable
- advisory
- never silently authoritative

The first AI practice should therefore establish a reusable advisory pattern, not a production authority path.
