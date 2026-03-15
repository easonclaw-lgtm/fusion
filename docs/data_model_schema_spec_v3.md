# Data Model and Schema Specification v3

## Purpose
This document defines the first-class persisted objects and artifact contracts
for the current `v0.2` Fusion repo.

## Core Entities

### Provider
Identifies a provider such as NVIDIA.

### Model
Canonical model identity independent of provider-specific aliases.

### Offering
A provider-model pairing that can be routed and executed.

### WorkloadProfile
Defines workload classes such as `general`, `coding`, `agentic_tools`, `math_reasoning`, or `multilingual`.

### RuntimeContext
Machine-oriented snapshot of the current orchestrator runtime.

**Suggested fields**
- `orchestrator_type`
- `orchestrator_version`
- `config_fingerprint`
- `enabled_tools`
- `image_required`
- `session_constraints`
- `current_bindings`
- `captured_at`

### AgentPolicy
Canonical source of truth for agent-level preferences.

**Suggested fields**
- `agent_id`
- `workload_profile`
- `preference_mode` such as `speed_first`, `quality_first`, or `tool_stability_first`
- `allowed_providers`
- `image_requirement`
- `fallback_policy`
- `switch_aggressiveness`
- `updated_at`

### PromotionState
Defines the current Active, Backup, Candidate, and Quarantine pools.

### RoutingDecision
A routing result for a workload inside a runtime context.

**Suggested fields**
- `decision_id`
- `offering_id`
- `workload_profile`
- `runtime_context_id`
- `agent_policy_id`
- `live_routing_score`
- `fallback_chain`
- `reason_codes`
- `freshness_summary`
- `created_at`

### TelemetryRecord
Raw probe record.

### TelemetryRollup
Windowed summary derived from telemetry records.

### IntegrationAction
A concrete applied change in OpenClaw integration.

### AIAdvisoryRun
Optional advisory-only run metadata for AI-generated review or explanation output.

**Suggested fields**
- `advisory_run_id`
- `advisory_policy_version`
- `advisory_type`
- `runtime_mode`
- `run_status`
- `advisory_backend_provider`
- `advisory_backend_model_id`
- `advisory_backend_version`
- `tool_calling_enabled`
- `generated_at`

### AIAdvisoryRow
Optional advisory-only per-subject output row.

**Suggested fields**
- `advisory_id`
- `subject_type`
- `provider_id`
- `model_id`
- `current_state`
- `ai_assessment`
- `confidence`
- `confidence_label`
- `uncertainty_flags`
- `row_status`
- `recommended_action`
- `explanation`

## Canonical Artifacts

### `outputs/models.registry.latest.json`
Contains Providers, Models, and Offerings.

### `outputs/openclaw.model_definitions.latest.json`
Contains canonical local OpenClaw model definitions for Runtime Integration registration apply.

### `outputs/models.evaluation.latest.json`
Contains stable evaluation features. Capability dimensions may be partial:
unsupported dimensions stay absent/unknown rather than being persisted as low
scores.

### `outputs/evaluation.nvidia_model_card_evidence.latest.json`
Contains source-specific NVIDIA model-card Evaluation evidence. This is a
machine-facing source artifact, not the canonical Evaluation artifact.

### `outputs/evaluation.artificial_analysis_evidence.latest.json`
Contains source-specific Artificial Analysis Evaluation evidence. This is a
machine-facing source artifact, not the canonical Evaluation artifact.

### `outputs/evaluation.semantic_analysis_evidence.latest.json`
Contains source-specific semantic / artificial-analysis Evaluation evidence.
This is a machine-facing source artifact, not the canonical Evaluation
artifact.

It may be produced either from:

- explicit manual / fixture semantic input
- the Fusion-owned semantic-analysis producer over canonical Registry plus
  NVIDIA model-card evidence

### `outputs/fusion.evaluation_input.latest.json`
Contains the latest Fusion-produced `fusion.evaluation_input.v1` source
artifact. This is a machine-facing source contract, not the canonical
Evaluation artifact.

### `inputs/fusion.evaluation_input.v1.json`
Preferred explicit source artifact for real Evaluation input. This is an
input/source contract, not a canonical latest-state artifact.

### `inputs/fusion.telemetry_input.v1.json`
Preferred explicit source artifact for real Telemetry input. This is an
input/source contract, not a canonical latest-state artifact.

### `outputs/fusion.telemetry_input.latest.json`
Contains the latest Fusion-produced `fusion.telemetry_input.v1` source
artifact. This is a machine-facing source contract, not the canonical
Telemetry rollup artifact.

### `outputs/models.scores.latest.json`
Contains workload offering scores for the supported workload dimensions only.
The workload profile set remains fixed, but score rows are emitted only where a
model has explicit Evaluation coverage.

### `outputs/runtime_context.latest.json`
Contains the current RuntimeContext snapshot.

### `outputs/agent_policies.latest.json`
Contains canonical persisted AgentPolicy objects. This artifact is the source of truth for `set-agent` inputs and must exist independently of OpenClaw config.

### `outputs/telemetry.latest.json`
Contains current TelemetryRollups and freshness state.

### `outputs/telemetry.history.jsonl`
Append-only raw TelemetryRecord history for retention, replay, and recomputation of rollups.

### `outputs/promotion.latest.json`
Contains PromotionState.

### `outputs/routing.latest.json`
Contains the latest RoutingDecision set. This artifact makes routing independently testable and inspectable without performing a live switch.

### `audit/routing.decisions.jsonl`
Append-only RoutingDecision history.

### `outputs/status.latest.json`
Operator-facing materialized summary of runtime and integration state.

### `audit/integration.changes.jsonl`
Append-only IntegrationAction history.

### `audit/switch.changes.jsonl`
Append-only runtime switch history.

## Artifact Role Matrix

This matrix is the quick reference for artifact role and authority in the
current repo posture.

| Artifact / Family | Producer | Intended consumers | Audience | Authority class | Key non-responsibilities |
| --- | --- | --- | --- | --- | --- |
| `outputs/models.registry.latest.json` | Registry / discovery mapping | Evaluation, Telemetry, Model Definitions, local validation | machine-facing | canonical | not evaluation, scoring, routing, or runtime mutation |
| `outputs/evaluation.nvidia_model_card_evidence.latest.json` | Evaluation NVIDIA evidence adapter | Fusion Evaluation producer, local validation | machine-facing | source evidence | not final Evaluation rows, not confidence or compatibility authority |
| `outputs/evaluation.artificial_analysis_evidence.latest.json` | Evaluation Artificial Analysis adapter | Fusion Evaluation producer, local validation | machine-facing | source evidence | not canonical Evaluation output, not final confidence/compatibility authority |
| `outputs/evaluation.semantic_analysis_evidence.latest.json` | Evaluation semantic analysis adapter | Fusion Evaluation producer, local validation | machine-facing | source evidence | not canonical Evaluation output, not score authority on its own |
| `outputs/fusion.evaluation_input.latest.json` | Fusion Evaluation producer | Thin CLI `evaluation build`, local validation | machine-facing | source contract | not canonical Evaluation output, not score output |
| `outputs/models.evaluation.latest.json` | Evaluation | scoring/inspection helpers, local validation | machine-facing | canonical | not routing, promotion, or runtime mutation |
| `outputs/models.scores.latest.json` | Evaluation scoring | Promotion, Routing, local validation | machine-facing | canonical | not promotion legality, routing, or runtime mutation |
| `outputs/fusion.telemetry_input.latest.json` | Fusion Telemetry producer | Thin CLI `telemetry build`, local validation | machine-facing | source contract | not a rollup artifact, not promotion/routing authority |
| `outputs/telemetry.latest.json` | Telemetry rollup builder | Promotion, local validation | machine-facing | canonical | not raw history retention replacement, not routing/promotion decisions |
| `outputs/telemetry.history.jsonl` | Telemetry history appender | replay, retention, rollup recomputation | machine-facing | audit/history | not the latest rollup snapshot, not direct control authority |
| `outputs/runtime_context.latest.json` | Runtime Context | Agent Policy, Runtime Integration, local validation | machine-facing | canonical | not desired policy, not operator status summary |
| `outputs/agent_policies.latest.json` | Agent Policy | Runtime Integration, local validation | machine-facing | canonical | not observed state, not routing, not operator status summary |
| `outputs/promotion.latest.json` | Promotion | Routing, Runtime Integration, local validation | machine-facing | canonical | not scoring input, not routing output, not runtime mutation |
| `outputs/routing.latest.json` | Routing | Runtime Integration, local validation | machine-facing | canonical | not runtime-context inspection, not runtime mutation, not operator summary |
| `audit/routing.decisions.jsonl` | Routing decision logger | audit/replay/inspection | machine-facing | audit/history | not latest routing state authority replacement |
| `outputs/openclaw.model_definitions.latest.json` | Model Definitions | Runtime Integration apply, local validation | machine-facing | canonical adapter input | not scores, routing, or desired-binding authority |
| `outputs/status.latest.json` | Runtime Integration | Thin CLI `status`, local operators, future operator-facing reporting | operator-facing | derived/operator-facing | not canonical observed state, not policy authority, not routing/promotion authority |
| `audit/integration.changes.jsonl` | Runtime Integration | audit/replay/inspection | machine-facing | audit/history | not current desired state authority |
| `audit/switch.changes.jsonl` | Runtime Integration | audit/replay/inspection | machine-facing | audit/history | not current desired state authority |
| `outputs/ai.discovery_advisories.latest.json` | AI Discovery Advisory | local advisory inspection, backend comparison | operator-facing with structured machine readability | advisory-only | not canonical Registry output, not scoring/routing/promotion/runtime authority |
| `audit/ai.suggestions.jsonl` | optional AI advisory logger | audit/review of advisory rows | operator-facing with structured machine readability | advisory audit/history | not canonical control authority |

## Preferred Input Source Artifacts

### `fusion.evaluation_input.v1`

Preferred explicit real-input contract for `evaluation build`.

- producer:
  - external or local Evaluation-source producer
  - including the Fusion Evaluation producer over approved evidence artifacts
- intended consumers:
  - Thin CLI `evaluation build`
- audience:
  - machine-facing input/source contract
- authority class:
  - explicit source input, not canonical latest-state authority
- key non-responsibilities:
  - not a substitute for `outputs/models.evaluation.latest.json`
  - not a score artifact
  - not a telemetry or routing artifact

### `fusion.telemetry_input.v1`

Preferred explicit real-input contract for `telemetry build`.

- producer:
  - external or local Telemetry-source producer
- intended consumers:
  - Thin CLI `telemetry build`
- audience:
  - machine-facing input/source contract
- authority class:
  - explicit source input, not canonical latest-state authority
- key non-responsibilities:
  - not a substitute for `outputs/telemetry.latest.json`
  - not a rollup artifact
  - not a promotion or routing artifact

## Optional Advisory Artifacts

### `outputs/ai.discovery_advisories.latest.json`
Optional AI advisory artifact for discovery semantic review. This artifact is advisory-only and must not replace canonical Registry output.

### `audit/ai.suggestions.jsonl`
Optional append-only record of AI advisory suggestions or review rows.

## Notes
- `status.latest.json` is not the canonical home of RuntimeContext. It is an operator summary.
- `agent_policies.latest.json` must be writable and testable even when OpenClaw is unavailable.
- `routing.latest.json` must be producible from deterministic fixture inputs.
- the repo also now supports a fully real artifact chain through
  `integration plan`; fixture inputs remain useful for validation, not as the
  only practical execution path
- adapter version metadata may be tracked separately from core artifact policy versions.
- adapter version metadata is boundary metadata, not control authority.
- AI advisory backend metadata may be tracked separately from core artifact policy versions.
- AI advisory artifacts are optional and advisory-only; they must not become the control authority for scoring, routing, promotion, or runtime mutation.
- append-only audit logs are inspection and replay surfaces, not replacements for
  latest canonical snapshots or operator summaries.
