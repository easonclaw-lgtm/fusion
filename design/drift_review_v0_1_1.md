# Drift Review for v0.1.1

## Purpose

This review is the closing architectural checkpoint of `v0.1.1`.

Its job is to answer, with evidence from the extracted implementation and the
pipeline-walk validation flow:

- did the extracted stack stay true to the original idea
- where did it intentionally narrow
- where did it accidentally drift
- what must be corrected before `v0.2`
- what is acceptable to carry forward as explicit debt

Baseline used for comparison:

- `design/model_routing_control_engine_architecture_v6.md`
- `docs/data_model_schema_spec_v3.md`
- `docs/openclaw_integration_spec_v3.md`
- `design/ai_usage_decision_matrix_v1.md`
- `docs/pipeline_walk_validation_flow_v1.md`

## 1. Layer ownership

### Original idea

Each layer should own one concern:

- Registry owns canonical discovered identity
- Evaluation owns stable baseline features and scores
- Telemetry owns operational signals
- Promotion owns legality
- Routing owns selection and fallback ordering
- Runtime Context owns observed local state
- Agent Policy owns intended local behavior
- Runtime Integration owns reconciliation and apply
- Thin CLI stays thin

### Current implementation

This ownership split mostly holds in code and in the pipeline-walk:

- Promotion publishes pool membership and allowed actions
- Routing selects workload-level primaries and fallback chains
- Runtime Context materializes observed OpenClaw state
- Agent Policy materializes intended agent behavior
- Runtime Integration reconciles desired vs observed state and applies changes
- Thin CLI mostly orchestrates artifact loading, persistence, and narrow apply

### Intentional difference

`v0.1` and `v0.1.1` intentionally keep Routing narrower than the original full
future idea. Routing does not yet consume Runtime Context and Agent Policy
directly; Runtime Integration still resolves provider constraints and pinned
fallback posture during reconciliation.

### Possible unintended drift

Runtime Integration now owns a meaningful amount of desired-binding resolution
logic. That is acceptable for `v0.1`, but if it grows much further, it could
become a hidden decision layer instead of a reconcile/apply layer.

### Action

- **keep**
- maintain the current split for `v0.1.1`
- watch Runtime Integration carefully in `v0.2` so it does not absorb more
  routing-policy responsibility

## 2. Artifact boundaries

### Original idea

Canonical artifacts should be explicit, inspectable, machine-oriented where
appropriate, and distinct from operator-facing summaries.

### Current implementation

That boundary is mostly intact:

- machine-oriented artifacts exist for Registry, Evaluation, Scores, Telemetry,
  Promotion, Routing, Runtime Context, Agent Policy, and Model Definitions
- `status.latest.json` is clearly operator-facing, not the canonical home of
  Runtime Context
- append-only audit logs exist for routing, integration, and switch activity

### Intentional difference

`outputs/openclaw.model_definitions.latest.json` was added during `v0.1.1` as a
local seam-closure artifact. This is an OpenClaw-specific adapter artifact, not
a new generic control layer.

### Possible unintended drift

The planning/schema docs still lag slightly behind the implementation here:

- the original artifact maps do not yet include
  `outputs/openclaw.model_definitions.latest.json`

So the code/artifact story is now slightly ahead of the planning docs.

### Action

- **adjust in `v0.1.1`**
- update the architecture/schema/integration docs so the model-definition
  artifact is part of the official artifact map before closing the phase

## 3. Runtime Integration scope

### Original idea

Runtime Integration should reconcile observed state against desired state using
approved upstream outputs, then apply only supported OpenClaw mutations. It
should not re-score, re-promote, or re-route.

### Current implementation

This is mostly true:

- it consumes Runtime Context, Agent Policy, Promotion, Routing, and Model
  Definitions
- it computes registration, binding, and switch actions deterministically
- it applies supported config mutations
- it writes operator-facing status and append-only audits

### Intentional difference

Two intentional narrowings remain:

- session switch execution is planned and audited, but not executed inside the
  extracted Runtime Integration module
- image-model behavior remains advisory rather than fully executable

### Possible unintended drift

The raw rendered-definition fallback still exists when an explicit non-artifact
`--model-definitions` path is supplied. That does not break the architecture,
but it is transitional behavior living at the CLI/apply boundary.

### Action

- **carry as explicit debt**
- keep the fallback through `v0.1.1`
- remove or formally deprecate it before `v0.2` so the canonical artifact path
  stays authoritative

## 4. Routing scope

### Original idea

Routing was intended to become the place where workload selection, fallback
ordering, and contextual local constraints converge.

### Current implementation

Routing currently computes deterministic workload-level decisions from:

- baseline scores
- telemetry freshness/health
- promotion legality

It does not yet consume Runtime Context or Agent Policy directly.

### Intentional difference

This is an intentional narrowing for `v0.1`. It kept Routing deterministic and
made the extracted build order easier to stabilize.

### Possible unintended drift

The system still talks conceptually about richer contextual routing, but the
actual contextual filtering is partly deferred into Runtime Integration. That is
acceptable today, but it means the current Routing layer is narrower than the
longer-term architecture language suggests.

### Action

- **aligned but intentionally narrowed**
- keep the current Routing scope for `v0.1.1`
- decide in `v0.2` whether context-aware constraints should move into Routing or
  remain an explicit reconciliation concern downstream

## 5. OpenClaw coupling

### Original idea

OpenClaw should be the only runtime target in `v0.1`, but the layers above
Runtime Integration should remain as tool-agnostic as practical.

### Current implementation

This mostly holds:

- Registry, Evaluation, Telemetry, Promotion, and Routing are runtime-agnostic
- Runtime Context and Runtime Integration are explicitly OpenClaw-oriented
- the new Model Definitions artifact is explicitly OpenClaw-specific by design

### Intentional difference

The model-definition artifact intentionally chose OpenClaw-specific direct
definitions instead of a runtime-neutral abstraction. That was the right
`v0.1.1` seam-closure choice.

### Possible unintended drift

Some Runtime Context capabilities and assumptions are strongly OpenClaw-shaped.
That is acceptable now, but it means the path to a second orchestrator is still
not yet exercised by the current contracts.

### Action

- **aligned but intentionally narrowed**
- keep the current OpenClaw coupling through `v0.1.1`
- revisit only when a second runtime target becomes real scope

## 6. AI usage boundary

### Original idea

AI may assist with reconciliation, classification, summarization, and
explanation, but must not become the control authority for scoring, routing,
promotion, artifact writes, or runtime mutation.

### Current implementation

The extracted stack is even stricter than the docs:

- no AI is in the core control path
- all canonical artifacts and runtime mutations are code-driven
- no AI dependency is required for the verified pipeline-walk

### Intentional difference

This is a narrower implementation than the advisory AI matrix suggests, but it
is a good narrowing for `v0.1`.

### Possible unintended drift

None. The AI boundary did not drift toward control authority.

### Action

- **confirmed aligned**
- keep AI out of the control path
- treat future AI adoption as optional augmentation only

## 7. Phase model

### Original idea

The system should move through:

- `v0.1` extracted local foundation
- `v0.1.1` local completion and contract verification
- `v0.2` infrastructure and interface start

### Current implementation

This now matches reality:

- `v0.1` foundation is complete
- `v0.1.1` closed the model-definition seam and added the pipeline-walk
- `v0.2` has not started

### Intentional difference

`v0.1.1` became explicit only after the extracted stack was already mostly in
place. That was a planning clarification, not an architectural deviation.

### Possible unintended drift

None. The phase model is now aligned with the real state of the repo.

### Action

- **confirmed aligned**

## 8. Anything too narrow / too broad vs original intent

### Original idea

The long-term system idea was broader:

- richer contextual routing
- stronger operator-facing interfaces
- cleaner end-to-end inspectability before infrastructure work

### Current implementation

The system is intentionally narrower in several places:

- local-only execution
- OpenClaw-only runtime target
- lower-layer builds are still module-driven rather than fully exposed through
  Thin CLI commands
- image-related policy remains advisory

It is slightly broader in one place:

- the model-definition seam required an additional artifact that was not part of
  the earlier high-level artifact map

### Intentional difference

Most of this narrowness is good and deliberate for `v0.1`:

- local-only was the correct control step
- OpenClaw-only kept the integration boundary honest
- advisory image behavior avoided inventing unsupported semantics

### Possible unintended drift

The lower-layer CLI gap is now visible. That is not an architectural flaw, but
it does mean the end-to-end local system is still more “module-first” than
“operator-shell-first” below Runtime Integration.

### Action

- **accepted debt**
- do not widen lower-layer CLI surface during `v0.1.1`
- revisit only if operator workflows become a concrete `v0.2` requirement

## Decision summary

### Confirmed aligned

- AI usage boundary
- phase model

### Aligned but intentionally narrowed

- layer ownership
- routing scope
- OpenClaw coupling

### Needs correction before `v0.2`

- planning/schema/integration docs should be updated to include
  `outputs/openclaw.model_definitions.latest.json` in the official artifact map

### Accepted debt

- raw rendered-definition fallback remains as a transitional Runtime Integration
  / Thin CLI path
- lower-layer build flow is still module-first rather than fully exposed through
  Thin CLI commands
- image-related policy remains advisory rather than fully executable

## Final judgment

The extracted stack stayed true to the original idea in the places that matter
most:

- explicit layer boundaries
- explicit canonical artifacts
- deterministic control logic
- thin operator shell
- local-first verification before interface expansion

The main differences are intentional narrowings rather than architectural drift.
The two remaining meaningful follow-ups before `v0.2` are:

1. update the planning/schema/integration docs to include the
   model-definition artifact
2. decide how long the raw rendered-definition fallback should survive as
   explicit transition debt

Everything else is acceptable to carry forward as deliberate `v0.1` scope
control rather than as hidden architectural drift.
