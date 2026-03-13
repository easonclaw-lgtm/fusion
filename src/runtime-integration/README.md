# Runtime Integration Module

The Runtime Integration layer reconciles observed runtime state against upstream intent and approved routing outputs.

In v0.1 it is responsible for producing:

- a deterministic runtime reconciliation plan
- `outputs/status.latest.json`
- `audit/integration.changes.jsonl`
- `audit/switch.changes.jsonl`

## Responsibilities

- consume:
  - `outputs/runtime_context.latest.json`
  - `outputs/agent_policies.latest.json`
  - `outputs/promotion.latest.json`
  - `outputs/routing.latest.json`
- compute the minimal runtime changes required to reconcile observed state with desired policy and approved legality
- separate planning from config-apply helpers and audit persistence
- keep OpenClaw-specific application narrow and explicit

## Non-responsibilities

This layer does not:

- compute scores
- decide promotion legality
- compute routing
- infer policy intent from OpenClaw config
- invent unsupported OpenClaw semantics

## Internal Split

Runtime Integration in v0.1 is intentionally split into:

- `plan.ts`
  - deterministic reconciliation from extracted artifacts
- `apply.ts`
  - narrow OpenClaw config application helpers
- `persist.ts`
  - operator-facing status and append-only audit logs

## Validation Rules

The runtime-integration planner currently rejects:

- mismatched `runtime_context_id` between Runtime Context and Agent Policy
- duplicate promotion rows for the same `offering_id`
- duplicate promotion rows for the same `model_id`
- duplicate routing decisions for the same workload
- routing decisions that reference offering IDs missing from Promotion

## Reconciliation Rules

Current v0.1 behavior:

- desired registered models are the sorted deduplicated set of Promotion rows in `active` or `backup`
- Candidate and Quarantine offerings are not registered
- default binding is derived from `agent_policies.default_policy` plus Routing and Promotion legality
- per-agent binding is derived from resolved Agent Policy plus Routing and Promotion legality
- pinned primary and pinned fallback model IDs are honored only if they remain legal and provider-allowed
- provider constraints filter routing candidates before desired bindings are selected
- backup fallbacks are used only when `allow_backup` is true
- fallback lists are deduplicated and truncated to `max_fallbacks`
- session switch actions are planned only when a live session differs from the desired primary model

## Apply Rules

The config-apply helper is intentionally narrower than planning:

- it can always apply supported default and per-agent model preference updates when referenced model IDs are registered
- it prefers the canonical `outputs/openclaw.model_definitions.latest.json` artifact for catalog registration apply
- it can still accept direct rendered model definitions as a transition fallback
- if required model definitions are missing, registration actions are skipped instead of guessed

This keeps Runtime Integration honest about the current OpenClaw adapter boundary.

## Artifact Boundary

Planning must consume the extracted artifacts directly rather than re-inspecting OpenClaw ad hoc. Apply helpers may additionally consume the current OpenClaw config and the canonical OpenClaw model-definition artifact because those are adapter concerns, not control-layer decisions.

## Usage

Build a reconciliation plan with:

```ts
const plan = buildRuntimeIntegrationPlan({
  generatedAt: "2026-03-12T11:45:00Z",
  runtimeContext,
  agentPolicies,
  promotion,
  routing,
});
```

Persist operator-facing outputs with:

```ts
await writeStatusArtifact(plan.status);
await appendIntegrationChangeLog(plan);
await appendSwitchChangeLog(plan);
```

Apply supported OpenClaw config mutations with:

```ts
const applied = applyRuntimeIntegrationPlan({
  config: openClawConfig,
  plan,
  modelDefinitionsArtifact,
});
```

## Testing

Current tests cover:

- no-op reconciliation behavior
- deterministic order-invariant planning
- default/agent/session drift planning
- provider-constraint and backup filtering in desired bindings
- config application for supported binding and registration changes
- canonical model-definition artifact consumption during registration apply
- honest skipping of registration-dependent actions when model definitions are unavailable
- persistence of `outputs/status.latest.json` and both audit logs

## Current Limits

Current v0.1 limitations:

- OpenClaw is the only supported runtime target
- session switch execution is planned and audited here, but not executed in this module
- catalog registration apply still depends on the OpenClaw-specific model-definition artifact
- image requirement, preference mode, and switching aggressiveness are surfaced as advisories rather than executable runtime semantics

See:

- `tests/runtime_integration.test.ts`
