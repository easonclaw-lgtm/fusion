# Agent Policy Module

The Agent Policy layer captures declarative intended behavior for agents.

In v0.1 it is responsible for producing:

- default intended policy
- resolved per-agent intended policies
- deterministic inheritance from defaults

It persists:

- `outputs/agent_policies.latest.json`

## Responsibilities

- consume `outputs/runtime_context.latest.json` for known-agent expansion only
- normalize declarative policy inputs
- resolve default-policy inheritance deterministically
- persist a machine-oriented intended-state artifact

## Non-responsibilities

This layer does not:

- inspect OpenClaw directly
- read observed runtime state beyond known-agent expansion
- compute routing decisions
- decide legality
- mutate OpenClaw or any orchestrator

## Internal Model

Agent Policy in v0.1 is intentionally declarative:

- it captures what is desired for each agent
- it does not capture what is currently observed
- it does not encode integration commands

## File Layout

- `types.ts`
  - agent-policy types and artifact shapes
- `build.ts`
  - normalization, default inheritance, and resolved policy generation
- `persist.ts`
  - rewrite-only agent-policy artifact persistence
- `index.ts`
  - module export surface

## Validation Rules

The agent-policy builder currently rejects:

- duplicate `agent_id` policy input rows
- empty `agent_id`
- invalid workload profiles
- invalid preference modes
- invalid image requirements
- invalid switching aggressiveness values
- invalid fallback policy values such as negative `max_fallbacks`

Known agents are resolved as the sorted union of Runtime Context agents and explicit policy records.

## Declarative Policy Rules

Current v0.1 policy fields are:

- `workload_profile`
- `preference_mode`
- `allowed_providers`
- `image_requirement`
- `fallback_policy`
  - `allow_backup`
  - `max_fallbacks`
  - `pinned_primary`
  - `pinned_fallbacks`
- `switching_aggressiveness`

`allowed_providers` is normalized to a deduplicated sorted list.
`pinned_fallbacks` is deduplicated while preserving declared order.

## Inheritance Rules

The artifact contains:

- one resolved `default_policy`
- one resolved policy row per agent

Per-agent rows inherit omitted fields from the resolved default policy. The `inherited_fields` list records which top-level fields came from defaults.

## Artifact Boundary

Downstream Runtime Integration should consume `outputs/agent_policies.latest.json` as the canonical source of desired agent behavior. It should not infer policy intent from OpenClaw config or operator-facing status output.

## Usage

Use `buildAgentPolicyArtifact()` to derive resolved policies from Runtime Context plus declarative inputs:

```ts
const policies = buildAgentPolicyArtifact({
  generatedAt: "2026-03-12T11:30:00Z",
  runtimeContext,
  defaults,
  records,
});
```

Persist the latest snapshot with:

```ts
await writeAgentPolicyArtifact(policies);
```

## Testing

Current tests cover:

- empty/minimal policy behavior
- input-order-invariant agent-policy generation
- duplicate agent policy rejection
- default-policy inheritance
- default-driven behavior when policy fields are omitted
- persistence of `outputs/agent_policies.latest.json`

## Current Limits

Current v0.1 limitations:

- Runtime Context is used only for known-agent expansion
- no OpenClaw-specific assignment semantics in this layer
- no routing or legality logic in this layer
- no operator-facing status summary in this layer

See:

- `tests/agent_policy.test.ts`
