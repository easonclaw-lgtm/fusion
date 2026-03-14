# Status Artifact Specification v1

## Purpose

Define the v0.1 contract for `outputs/status.latest.json`.

`status.latest.json` is the operator-facing materialized summary produced by Runtime Integration.

It is intended for:

- operator inspection
- Thin CLI display
- human-readable local diagnostics

It is not the canonical machine source for observed runtime state. That remains `outputs/runtime_context.latest.json`.

## Role in the System

`status.latest.json` sits at the boundary between machine-oriented control artifacts and operator-facing presentation.

It should answer:

- what Runtime Integration observed and reconciled against
- what the desired registration and binding state is
- whether the current runtime is in sync
- what categories of integration and switch work exist

It should not become:

- a replacement for `runtime_context.latest.json`
- the source of truth for Agent Policy
- a place where routing or promotion is recomputed

## Artifact Path

- `outputs/status.latest.json`

`status.latest.json` is a rewrite-only latest snapshot. It is not intended to preserve historical status state.

## Producer

- Runtime Integration

## Role Classification

- audience:
  - operator-facing
- authority class:
  - derived/operator-facing
- machine-contract stance:
  - readable by tools, but not the canonical machine authority for observed
    state, desired policy, routing, or promotion

## Primary Consumers

- Thin CLI `status`
- local operators
- future operator-facing reporting layers

## Relationship to Other Artifacts

### `outputs/runtime_context.latest.json`

Machine-oriented observed runtime state.

`status.latest.json` summarizes and presents reconciliation results derived from Runtime Context, but must not replace it.

### `outputs/agent_policies.latest.json`

Canonical intended agent behavior.

`status.latest.json` may summarize desired bindings derived from Agent Policy, but must not become the source of policy truth.

### `outputs/promotion.latest.json`

Defines which models are legal for runtime publication and action.

`status.latest.json` reflects registration intent derived from Promotion.

### `outputs/routing.latest.json`

Defines workload-level selection and fallback ordering.

`status.latest.json` reflects desired default and per-agent bindings derived from Routing plus Agent Policy constraints.
It must not become an alternate place where routed candidates are re-ranked or broader policy semantics are executed.
It also must not be elevated into a general machine-facing replacement for the
canonical artifact chain that Runtime Integration consumes.

## Schema

Top-level shape:

```json
{
  "generated_at": "2026-03-12T11:30:00Z",
  "runtime_context_id": "openclaw:<fingerprint>",
  "orchestrator_type": "openclaw",
  "integration_policy_version": "runtime-integration-v1",
  "agent_policy_version": "agent-policy-v1",
  "promotion_generated_at": "2026-03-12T11:20:00Z",
  "routing_generated_at": "2026-03-12T11:25:00Z",
  "registration": { "...": "..." },
  "defaults": { "...": "..." },
  "agents": [ { "...": "..." } ],
  "sessions": [ { "...": "..." } ],
  "summary": { "...": "..." }
}
```

## Field Contract

### `generated_at`

- type: string
- required
- ISO-8601 timestamp
- meaning: when the status artifact was produced

### `runtime_context_id`

- type: string
- required
- meaning: the Runtime Context snapshot this status was derived from

### `orchestrator_type`

- type: `"openclaw"`
- required
- v0.1 is OpenClaw-only

### `integration_policy_version`

- type: string
- required
- meaning: version of Runtime Integration reconciliation logic

### `agent_policy_version`

- type: string
- required
- meaning: version of the Agent Policy artifact used during reconciliation

### `promotion_generated_at`

- type: string
- required
- ISO-8601 timestamp
- meaning: timestamp of the Promotion artifact used during reconciliation

### `routing_generated_at`

- type: string
- required
- ISO-8601 timestamp
- meaning: timestamp of the Routing artifact used during reconciliation

## `registration`

Registration summary for runtime-published model availability.

```json
{
  "current_model_ids": ["nvidia/a"],
  "desired_model_ids": ["nvidia/a", "nvidia/b"],
  "to_register": ["nvidia/b"],
  "to_unregister": []
}
```

Field rules:

- all fields are required arrays of strings
- arrays are deterministically sorted
- `current_model_ids`
  - observed registered model IDs from Runtime Context
- `desired_model_ids`
  - legal runtime catalog target derived from Promotion
- `to_register`
  - items in `desired_model_ids` not currently registered
- `to_unregister`
  - items in `current_model_ids` no longer part of the desired registered set

## `defaults`

Default binding reconciliation summary.

```json
{
  "workload_profile": "general",
  "current": {
    "primary": "nvidia/a",
    "fallbacks": [],
    "image_primary": null,
    "image_fallbacks": []
  },
  "desired": {
    "primary": "nvidia/a",
    "fallbacks": ["nvidia/b"],
    "image_primary": null,
    "image_fallbacks": []
  },
  "in_sync": false,
  "policy_advisories": []
}
```

Field rules:

- `workload_profile`
  - required workload identifier
- `current`
  - required normalized default binding from Runtime Context
- `desired`
  - required normalized desired default binding derived by Runtime Integration
- `current.image_primary`, `current.image_fallbacks`, `desired.image_primary`, and `desired.image_fallbacks`
  - are always present
  - use `null` or empty arrays when no image binding is present
- `in_sync`
  - required boolean
- `policy_advisories`
  - required string array
  - operator-facing notes for policy fields that are acknowledged but not executed directly in v0.1

## `agents`

Per-agent reconciliation summary.

Each entry has this shape:

```json
{
  "agent_id": "main",
  "workload_profile": "general",
  "allowed_providers": [],
  "current": {
    "primary": "nvidia/a",
    "fallbacks": []
  },
  "desired": {
    "primary": "nvidia/a",
    "fallbacks": ["nvidia/b"]
  },
  "in_sync": false,
  "policy_advisories": []
}
```

Field rules:

- `agents` is a required array
- entries are sorted by `agent_id`
- `current` and `desired` are always present, even when values are null or empty
- `allowed_providers` is always present as an array
  - it carries the normalized resolved provider-constraint list from Agent Policy
- `policy_advisories` is always present as an array

## `sessions`

Live-session reconciliation summary.

Each entry has this shape:

```json
{
  "agent_id": "main",
  "session_id": "1",
  "session_key": "main:1",
  "current_model": "nvidia/a",
  "desired_model": "nvidia/b",
  "requires_switch": true
}
```

Field rules:

- `sessions` is a required array
- entries are sorted by `session_key`
- `desired_model` may be `null`
- `requires_switch` is the operator-facing summary of whether Runtime Integration planned a session switch action

## `summary`

High-level operator counts.

```json
{
  "known_agent_count": 1,
  "active_session_count": 0,
  "integration_action_count": 2,
  "switch_action_count": 0
}
```

Field rules:

- all fields are required non-negative integers
- counts summarize the current status artifact only
- they must not be interpreted as historical totals
- `known_agent_count` must equal `agents.length`
- `active_session_count` must equal `sessions.length`
- `integration_action_count` and `switch_action_count`
  - summarize the current reconciliation snapshot only
  - do not represent append-only audit totals

## Ordering Guarantees

Current deterministic ordering rules:

- `registration.*_model_ids` arrays are sorted lexically
- `agents` is sorted by `agent_id`
- `sessions` is sorted by `session_key`
- nested `fallbacks` arrays are preserved in the deterministic order produced by Runtime Integration

## Nullability and Omission Rules

v0.1 favors explicit presence over omission.

Rules:

- top-level fields described in this document are always present
- arrays are present as empty arrays when empty
- booleans are always present
- nullable binding fields use `null`
- `desired_model` in `sessions` may be `null`
- `image_primary` may be `null`

## Stability Expectations

### Machine-stable enough for local tool chaining

These fields should be treated as stable contract fields in v0.1:

- top-level identifiers and timestamps
- `registration`
- `defaults.current`
- `defaults.desired`
- `defaults.in_sync`
- `agents`
- `sessions`
- `summary`

### Operator-facing and more presentation-adjacent

These fields are still structured, but are closer to operator explanation and may evolve:

- `policy_advisories`

## Non-goals

`status.latest.json` does not:

- replace `runtime_context.latest.json`
- preserve raw OpenClaw config state
- preserve full routing rationale beyond the summarized desired state
- act as an append-only audit log

## Recommended Usage

Use `status.latest.json` when you need:

- a concise operator-facing view of current reconciliation state
- a Thin CLI display source
- a local summary for diagnostics

Use other artifacts when you need:

- raw observed runtime state: `runtime_context.latest.json`
- desired policy: `agent_policies.latest.json`
- legality: `promotion.latest.json`
- workload-level routing: `routing.latest.json`

## v0.1 Limitation

This specification describes the first extracted status contract.

It should be revised if:

- Thin CLI begins depending on additional operator fields
- a richer operator UI is added
- `status.latest.json` starts carrying more derived narrative or advisory output
