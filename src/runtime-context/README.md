# Runtime Context Module

The Runtime Context layer captures a machine-oriented snapshot of observed local orchestrator state.

In v0.1 it is responsible for producing:

- orchestrator identity and version
- config fingerprint
- known agents
- observed registered model IDs
- observed default bindings
- observed per-agent bindings
- active session state
- detected capabilities

It persists:

- `outputs/runtime_context.latest.json`

## Responsibilities

- consume observed local orchestrator inputs
- normalize observed registered model IDs from the runtime catalog
- normalize observed OpenClaw defaults, per-agent bindings, and sessions
- compute a deterministic config fingerprint over normalized observed state
- persist a machine-oriented runtime snapshot

## Non-responsibilities

This layer does not:

- define desired policy
- compute routing decisions
- decide legality
- mutate OpenClaw or any orchestrator
- act as an operator-facing status summary

## Internal Model

Runtime Context in v0.1 is intentionally descriptive:

- it captures what is observed
- it does not express what should change
- it stays separate from `status.latest.json`, which is a later operator-facing summary

## File Layout

- `types.ts`
  - runtime-context types and artifact shapes
- `build.ts`
  - OpenClaw observed-state extraction, normalization, and fingerprinting
- `persist.ts`
  - rewrite-only runtime-context artifact persistence
- `index.ts`
  - module export surface

## Validation Rules

The runtime-context builder currently rejects:

- duplicate `agentIds`
- empty session fields
- duplicate `session_id`
- invalid `generatedAt` or `observedAt` timestamps

Session input is optional. Known agents may come from observed agent IDs, observed sessions, or both.
`session_id` is treated as globally unique within the observed runtime snapshot.

## Observed-State Rules

Current v0.1 behavior:

- `known_agents` is the sorted union of observed agent IDs and agent IDs present in observed sessions
- `registered_model_ids` is the sorted deduplicated list of observed NVIDIA provider model IDs present in the OpenClaw runtime catalog
- `default_bindings` comes from OpenClaw `agents.defaults`
- `agent_bindings` are built per known agent
- agent model binding uses per-agent override when present, otherwise defaults
- agent image binding remains default-level only in v0.1 because OpenClaw does not expose per-agent image-model override
- `active_sessions` are sorted deterministically by `agent_id`, `session_key`, then `session_id`

## Capability Rules

Current v0.1 OpenClaw capability flags are descriptive support flags:

- `provider_catalog_registration`
- `default_model_preferences`
- `agent_model_override`
- `default_image_model`
- `agent_image_override`
- `live_session_switch`

They describe supported runtime features, not whether a change is desired.

## Fingerprint Rules

`config_fingerprint` is derived from normalized observed state, not from raw file formatting.

It includes:

- orchestrator identity
- orchestrator version
- config path
- known agents
- registered model IDs
- default bindings
- agent bindings
- active sessions
- capability flags

This makes the fingerprint deterministic for semantically equivalent observed state even if raw input ordering differs.

## Artifact Boundary

Downstream layers should consume `outputs/runtime_context.latest.json` as the machine contract for observed runtime state. They should not depend on operator-facing status output or ad hoc OpenClaw inspection results.

## Usage

Use `buildRuntimeContextArtifact()` to derive runtime context from observed OpenClaw inputs:

```ts
const runtimeContext = buildRuntimeContextArtifact({
  generatedAt: "2026-03-12T11:00:00Z",
  orchestratorVersion: "0.9.0",
  configPath: "/Users/eason/.openclaw/openclaw.json",
  config,
  agentIds,
  sessions,
});
```

Persist the latest snapshot with:

```ts
await writeRuntimeContextArtifact(runtimeContext);
```

## Testing

Current tests cover:

- empty/minimal observed state behavior
- input-order-invariant runtime-context generation
- fingerprint-bearing artifact stability across reordered equivalent inputs
- observed registered model ID extraction and deduplication
- default and per-agent binding extraction
- descriptive capability flags in artifact output
- persistence of `outputs/runtime_context.latest.json`

## Current Limits

Current v0.1 limitations:

- OpenClaw is the only supported orchestrator type
- no per-agent image override support
- no operator-facing status summary in this layer
- no runtime health evaluation in this layer
- no reconciliation against desired policy

See:

- `tests/runtime_context.test.ts`
