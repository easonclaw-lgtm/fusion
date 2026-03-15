# Operator Runbook And Diagnostics v1

## Purpose

This guide documents the current local operator workflow for Fusion at `v0.2`.

Use it when you need to:

- run the normal real local flow
- understand what inputs each step expects
- know what to inspect after planning
- answer "what happened?" from the existing artifact and audit surfaces

This guide does not change architecture:

- canonical artifacts remain the machine boundary
- `status.latest.json` remains operator-facing only
- AI advisory artifacts remain advisory-only

## Normal Local Flow

The practical local flow is:

1. build or refresh the required real upstream artifacts
2. build runtime-facing canonical artifacts
3. run `integration plan`
4. inspect `outputs/status.latest.json`
5. run `integration apply` only when you intentionally want to mutate runtime

## Step Order

### 1. Build or refresh discovery output when provider metadata changed

Run:

```bash
npm exec tsx src/cli/index.ts discovery-nvidia build
```

Expected output:

- `outputs/models.registry.latest.json`

Inspect first when:

- model IDs or offerings seem wrong
- later layers cannot find expected `offering_id` or `model_id` values

### 2. Build NVIDIA Evaluation evidence

Run:

```bash
npm exec tsx src/cli/index.ts evaluation-evidence-nvidia build
```

Expected output:

- `outputs/evaluation.nvidia_model_card_evidence.latest.json`

Inspect first when:

- provider-native facts look sparse
- model-card page capture failed
- later Evaluation rows are missing corroborating provider evidence

### 3. Build Artificial Analysis Evaluation evidence

Run:

```bash
npm exec tsx src/cli/index.ts evaluation-evidence-aa build
```

Expected output:

- `outputs/evaluation.artificial_analysis_evidence.latest.json`

Inspect first when:

- benchmark-backed capability signals look sparse
- expected offerings did not map from the external source
- later Evaluation rows are missing numeric workload evidence

### 4. Build fused Evaluation input

Run:

```bash
npm exec tsx src/cli/index.ts evaluation-producer build
```

Expected output:

- `outputs/fusion.evaluation_input.latest.json`

Inspect first when:

- an offering should have an Evaluation row but was omitted
- `confidence` or `compatibility_prior` look inconsistent with source evidence
- a row has zero supported workload dimensions

### 5. Build canonical Evaluation and score artifacts

Run:

```bash
npm exec tsx src/cli/index.ts evaluation build --input-file outputs/fusion.evaluation_input.latest.json
```

Expected output:

- `outputs/models.evaluation.latest.json`
- `outputs/models.scores.latest.json`

Inspect first when:

- supported workload dimensions were dropped unexpectedly
- score rows are missing for workloads that do have real evidence
- an offering has no scores because all dimensions are unknown

### 6. Build Fusion-owned Telemetry source artifact

Run:

```bash
npm exec tsx src/cli/index.ts telemetry-producer build
```

Expected output:

- `outputs/fusion.telemetry_input.latest.json`

Inspect first when:

- live probe coverage looks wrong
- timeout or failure truth looks suspect
- selected offerings were not probed

### 7. Build Telemetry rollups

Run:

```bash
npm exec tsx src/cli/index.ts telemetry build --input-file outputs/fusion.telemetry_input.latest.json
```

Expected output:

- `outputs/telemetry.history.jsonl`
- `outputs/telemetry.latest.json`

Inspect first when:

- freshness or latency expectations look wrong
- promotion pool membership seems inconsistent with recent probes
- raw probe input may contain unknown offering IDs

### 8. Build promotion legality from scores and telemetry

Run:

```bash
npm exec tsx src/cli/index.ts promotion build
```

Expected output:

- `outputs/promotion.latest.json`

Inspect first when:

- registration legality looks wrong
- an offering should be routable but is still candidate or quarantine
- sparse score coverage is being treated as low quality instead of unknown

### 9. Build workload routing from scores, telemetry, and promotion

Run:

```bash
npm exec tsx src/cli/index.ts routing build
```

Expected output:

- `outputs/routing.latest.json`
- `audit/routing.decisions.jsonl`

Inspect first when:

- selected primary or fallback chain looks wrong
- a backup appears missing from routing
- routing should emit a no-selection outcome for an unknown workload but does not

### 10. Refresh runtime state when local OpenClaw state changed

Run:

```bash
npm exec tsx src/cli/index.ts runtime-context snapshot --config-path <openclaw-config-path>
```

Expected output:

- `outputs/runtime_context.latest.json`

Important:

- when the local OpenClaw CLI is available, `runtime-context snapshot` may mix
  the provided config path with live OpenClaw agent and session discovery
- this is expected for real local inspection, but it means a reduced config
  path does not guarantee an equally reduced runtime snapshot

Inspect first when:

- current registered models look stale
- current default or agent bindings look wrong
- session state appears inconsistent

### 11. Build desired policy from explicit local input

Run:

```bash
npm exec tsx src/cli/index.ts agent-policy build --policy-file <policy-input-file>
```

Expected output:

- `outputs/agent_policies.latest.json`

Inspect first when:

- the wrong workload profile is being applied
- provider allow-lists or fallback posture seem wrong
- pinned primary or fallback behavior looks unexpected

### 12. Build canonical OpenClaw model definitions for apply-time registration

Run:

```bash
npm exec tsx src/cli/index.ts model-definitions build --profiles-file <capability-profiles-file>
```

Expected output:

- `outputs/openclaw.model_definitions.latest.json`

Important:

- explicit `--model-definitions` input for `integration apply` is canonical-only
- apply-time registration resolution remains:
  - canonical artifact definitions for new desired registrations
  - current-config reuse for already-registered model IDs

Inspect first when:

- registration actions are skipped
- apply warns that no canonical model-definition artifact was available
- a model should be registerable but is missing from OpenClaw apply inputs

### 13. Ensure upstream decision artifacts exist

Before planning or applying, the following machine-facing artifacts should
already exist:

- `outputs/models.registry.latest.json`
- `outputs/evaluation.nvidia_model_card_evidence.latest.json`
- `outputs/evaluation.artificial_analysis_evidence.latest.json`
- `outputs/fusion.evaluation_input.latest.json`
- `outputs/models.evaluation.latest.json`
- `outputs/models.scores.latest.json`
- `outputs/fusion.telemetry_input.latest.json`
- `outputs/telemetry.latest.json`
- `outputs/runtime_context.latest.json`
- `outputs/agent_policies.latest.json`
- `outputs/promotion.latest.json`
- `outputs/routing.latest.json`

When relevant for registration apply:

- `outputs/openclaw.model_definitions.latest.json`

### 14. Plan reconciliation

Run:

```bash
npm exec tsx src/cli/index.ts integration plan
```

Writes:

- `outputs/status.latest.json`

Inspect after planning:

- `outputs/status.latest.json`

Look at:

- `registration`
  - current vs desired registered model IDs
- `defaults`
  - current vs desired default binding
- `agents`
  - current vs desired per-agent binding
- `sessions`
  - whether a switch is required
- `summary`
  - integration vs switch action counts

### 15. Apply reconciliation

Run:

```bash
npm exec tsx src/cli/index.ts integration apply
```

Writes:

- `outputs/status.latest.json`
- `audit/integration.changes.jsonl`
- `audit/switch.changes.jsonl`

Inspect after apply:

- `outputs/status.latest.json`
- `audit/integration.changes.jsonl`
- `audit/switch.changes.jsonl`

Interpretation:

- `status.latest.json`
  - current operator-facing summary of what Runtime Integration observed and
    planned
- `audit/integration.changes.jsonl`
  - append-only record of integration actions that were actually applied
- `audit/switch.changes.jsonl`
  - append-only record of switch actions that were planned/appended

If you need to confirm post-apply convergence rather than just inspect the last
plan/apply summary, refresh and rebuild in this order:

1. `runtime-context snapshot`
2. `agent-policy build`
3. `integration plan`
4. inspect `outputs/status.latest.json` again

Why this order matters:

- `status.latest.json` remains the summary of the most recent plan, not a live
  post-apply truth source
- downstream artifacts depend on the refreshed runtime context identity
- rerunning a terminal step without rebuilding its dependencies can leave the
  next plan comparing mismatched generations

## What To Inspect First

### After `integration plan`

Inspect in this order:

1. `outputs/status.latest.json`
2. the upstream canonical artifact that owns the questionable value

Examples:

- unexpected registered model set:
  - check `outputs/promotion.latest.json`
- unexpected desired primary/fallback:
  - check `outputs/routing.latest.json`
  - then `outputs/agent_policies.latest.json`
- unexpected current binding:
  - check `outputs/runtime_context.latest.json`

### After `integration apply`

Inspect in this order:

1. `outputs/status.latest.json`
2. `audit/integration.changes.jsonl`
3. `audit/switch.changes.jsonl`
4. when registration behavior is involved:
   - `outputs/openclaw.model_definitions.latest.json`
   - `outputs/runtime_context.latest.json`

If the question is "did the runtime actually converge after apply?", do not
stop at the previously written `status.latest.json`. Refresh runtime context,
rebuild dependent artifacts, and rerun planning.

## Diagnostics Guide

### When a warning appears

#### Warning: no canonical model-definition artifact available for registration apply

Usually means:

- registration actions were needed
- `outputs/openclaw.model_definitions.latest.json` was missing
- or no explicit canonical `--model-definitions` path was provided

Look first at:

- `outputs/status.latest.json`
- `outputs/openclaw.model_definitions.latest.json`
- `audit/integration.changes.jsonl`

Interpretation:

- binding-only changes may still be applicable
- registration-dependent actions may be skipped rather than guessed

#### Error: explicit `--model-definitions` input failed to load

Usually means:

- the provided file is not the canonical OpenClaw model-definitions artifact
  shape

Look first at:

- the supplied file path
- `outputs/openclaw.model_definitions.latest.json`

Interpretation:

- explicit `--model-definitions` input is canonical-only
- legacy rendered-definition payloads are not accepted

#### Error: a required artifact is missing during planning or apply

Usually means:

- one of the expected canonical upstream artifacts was never built or refreshed

Look first at:

- `outputs/runtime_context.latest.json`
- `outputs/agent_policies.latest.json`
- `outputs/promotion.latest.json`
- `outputs/routing.latest.json`

Interpretation:

- rebuild the missing upstream artifact first
- after a runtime refresh, rebuild downstream artifacts in dependency order
  rather than rerunning only the failing terminal step

## How To Answer "What Happened?"

Use this order:

1. `outputs/status.latest.json`
   - what Runtime Integration saw and what it wanted to do
2. `audit/integration.changes.jsonl`
   - which integration actions were actually applied
3. `audit/switch.changes.jsonl`
   - whether switch actions were recorded
4. the canonical artifact that owns the disputed input:
   - `outputs/runtime_context.latest.json` for observed current state
   - `outputs/agent_policies.latest.json` for intended policy
   - `outputs/promotion.latest.json` for registration legality
   - `outputs/routing.latest.json` for selected and fallback offering order
   - `outputs/openclaw.model_definitions.latest.json` for registration apply
     definitions

If the last apply already ran and the question is about convergence, insert a
refresh cycle before trusting the old plan summary:

1. `runtime-context snapshot`
2. `agent-policy build`
3. `integration plan`
4. then repeat the inspection order above

## How To Use The Main Files

### `outputs/status.latest.json`

Use it for:

- concise operator-facing summary
- current reconciliation view
- quick inspection of desired vs current state

Do not use it as:

- canonical observed runtime state
- canonical policy authority
- routing or promotion authority

### `outputs/runtime_context.latest.json`

Use it for:

- canonical observed runtime state
- current registered models
- current default and agent bindings
- current session state

### `audit/integration.changes.jsonl`

Use it for:

- append-only history of integration actions that were actually applied

Do not use it as:

- the current desired state by itself

### `audit/switch.changes.jsonl`

Use it for:

- append-only history of switch actions that were recorded

### Other key canonical artifacts

- `outputs/agent_policies.latest.json`
  - intended desired policy
- `outputs/promotion.latest.json`
  - legal runtime registration set
- `outputs/routing.latest.json`
  - workload-level selected offering plus fallback chain
- `outputs/openclaw.model_definitions.latest.json`
  - canonical apply-time registration definitions

## Boundaries To Keep In Mind

- canonical artifacts remain the machine boundary
- `status.latest.json` remains operator-facing only
- AI advisory artifacts remain advisory-only
- Runtime Integration reconciles and applies; it does not become hidden scoring,
  promotion, routing, or AI authority

## Related Docs

- `src/cli/README.md`
- `docs/status_artifact_spec_v1.md`
- `docs/openclaw_integration_spec_v3.md`
- `docs/pipeline_walk_validation_flow_v1.md`
