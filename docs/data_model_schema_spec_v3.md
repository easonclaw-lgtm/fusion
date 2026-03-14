# Data Model and Schema Specification v3

## Purpose
This document defines the first-class persisted objects and artifact contracts for `v0.1` / `v0.1.1`.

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
Contains stable evaluation features.

### `outputs/models.scores.latest.json`
Contains workload offering scores.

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
| `outputs/models.evaluation.latest.json` | Evaluation | scoring/inspection helpers, local validation | machine-facing | canonical | not routing, promotion, or runtime mutation |
| `outputs/models.scores.latest.json` | Evaluation scoring | Promotion, Routing, local validation | machine-facing | canonical | not promotion legality, routing, or runtime mutation |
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

## Optional Advisory Artifacts

### `outputs/ai.discovery_advisories.latest.json`
Optional AI advisory artifact for discovery semantic review. This artifact is advisory-only and must not replace canonical Registry output.

### `audit/ai.suggestions.jsonl`
Optional append-only record of AI advisory suggestions or review rows.

## Notes
- `status.latest.json` is not the canonical home of RuntimeContext. It is an operator summary.
- `agent_policies.latest.json` must be writable and testable even when OpenClaw is unavailable.
- `routing.latest.json` must be producible from deterministic fixture inputs.
- adapter version metadata may be tracked separately from core artifact policy versions.
- adapter version metadata is boundary metadata, not control authority.
- AI advisory backend metadata may be tracked separately from core artifact policy versions.
- AI advisory artifacts are optional and advisory-only; they must not become the control authority for scoring, routing, promotion, or runtime mutation.
- append-only audit logs are inspection and replay surfaces, not replacements for
  latest canonical snapshots or operator summaries.
