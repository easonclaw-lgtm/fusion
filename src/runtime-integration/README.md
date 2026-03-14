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
- perform the current explicit contextual binding resolution required to turn Routing plus Agent Policy constraints into desired default and per-agent bindings
- separate planning from config-apply helpers and audit persistence
- keep OpenClaw-specific application narrow and explicit

## Non-responsibilities

This layer does not:

- compute scores
- decide promotion legality
- compute routing
- become advisory or AI authority
- infer policy intent from OpenClaw config
- invent unsupported OpenClaw semantics

Current explicit boundary:

- Runtime Integration may determine desired registration, desired bindings, and switch plans from already-approved upstream artifacts plus current Agent Policy constraints.
- Runtime Integration may not redefine scoring, promotion legality, routing authority, or canonical upstream artifacts.
- The status artifact produced here remains operator-facing output, not canonical machine state.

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

This contextual binding resolution is intentionally visible and bounded in the module contract for now. It is not meant to imply that Runtime Integration owns long-term routing authority outside this explicit reconciliation surface.

Review guardrails for this area:

- allowed here:
  - filtering already-routed candidates by promotion legality, provider allow-lists, backup posture, and pinned-model constraints
  - preserving routed candidate order after that bounded filtering
  - surfacing non-executed policy fields as advisories only
- not allowed here:
  - rescoring or re-ranking surviving candidates
  - turning `preference_mode`, `image_requirement`, or `switching_aggressiveness` into new selection authority
  - redefining Routing output as if Runtime Integration were the primary decision layer

## Apply Rules

The config-apply helper is intentionally narrower than planning:

- it can always apply supported default and per-agent model preference updates when referenced model IDs are registered
- the canonical `outputs/openclaw.model_definitions.latest.json` artifact is the authoritative apply-time registration input
- already-registered model IDs may continue using their currently configured OpenClaw definitions during reconciliation apply
- current runtime config is not authority for introducing new desired model registrations; new desired registrations require the canonical artifact
- if required model definitions are missing, registration actions are skipped instead of guessed

This keeps Runtime Integration honest about the current OpenClaw adapter boundary.

## Artifact Boundary

Planning must consume the extracted artifacts directly rather than re-inspecting OpenClaw ad hoc. Apply helpers may additionally consume the current OpenClaw config and the canonical OpenClaw model-definition artifact because those are adapter concerns, not control-layer decisions.

Current-config-first reuse for already-registered model IDs is deliberate adapter-level reconciliation behavior, not temporary fallback debt. It allows Runtime Integration apply to preserve existing executable definitions for models that are already present in the runtime catalog while keeping the canonical artifact authoritative for any newly introduced desired registrations.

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
