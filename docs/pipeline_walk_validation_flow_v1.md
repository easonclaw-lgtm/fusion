# Pipeline-Walk Validation Flow v1

## Purpose

This document defines the fixture-backed pipeline-walk validation flow used to
prove that the extracted stack works as one connected local system.

It is intentionally narrow:

- one representative scenario
- one artifact chain
- one reproducible local execution path

It is not a new orchestration subsystem.

Current `v0.2` note:

- Fusion now also supports a fully real local artifact chain through
  `integration plan`
- this document remains useful as the deterministic fixture-backed validation
  walk for regression testing

## Reproducible execution path

Run:

```bash
npm test -- tests/pipeline_walk.test.ts
```

The test persists the canonical artifacts into a temporary project root and
asserts the handoff invariants across the stack.

## Scenario

The representative scenario contains:

- one strong `active` model: `nvidia/a`
- one legal `backup` model: `nvidia/b`
- one currently registered but undesired model: `nvidia/candidate`
- one desired binding change:
  - current default and agent binding point to `nvidia/candidate`
  - desired binding should move to `nvidia/a` with `nvidia/b` as fallback
- one visible session drift:
  - live session is currently on `nvidia/candidate`
  - desired session primary is `nvidia/a`

This exercises:

- registration change
- backup legality
- routing fallback chain
- desired binding reconciliation
- status visibility
- switch planning

## Flow

| Stage | Exact input artifact(s) | Exact output artifact | What changed | What stayed the same | Why the next layer consumed it correctly |
|---|---|---|---|---|---|
| Registry | NVIDIA metadata snapshot mapped by the local discovery adapter for `nvidia/a`, `nvidia/b`, `nvidia/candidate` | `outputs/models.registry.latest.json` | canonical provider/model/offering identities were created from real provider-shaped discovery records | provider-scoped model IDs stayed stable | Evaluation, Telemetry, and Model Definitions all consume canonical offering/model linkage |
| Evaluation | Registry + deterministic evaluation records | `outputs/models.evaluation.latest.json` and `outputs/models.scores.latest.json` | baseline per-offering features and workload scores were derived | canonical offering IDs stayed unchanged | Promotion consumes the same `offering_id` keys and score summaries |
| Telemetry | Registry + successful probe history for `a` and `b` only | `outputs/telemetry.history.jsonl` and `outputs/telemetry.latest.json` | fresh telemetry exists for `a` and `b`; `candidate` has no telemetry | canonical offering IDs stayed unchanged | Promotion can classify `candidate` as non-promoted without guessing |
| Promotion | Scores + Telemetry | `outputs/promotion.latest.json` | `a` becomes `active`, `b` becomes `backup`, `candidate` remains `candidate` | model identities and score provenance stay unchanged | Routing consumes legality and pool membership directly instead of recomputing them |
| Routing | Scores + Telemetry + Promotion | `outputs/routing.latest.json` and `audit/routing.decisions.jsonl` | `general` selects `a` and keeps `b` in the fallback chain | pool legality from Promotion stays authoritative | Runtime Integration can resolve desired bindings without re-scoring or re-promoting |
| Runtime Context | observed OpenClaw-like config + one live session | `outputs/runtime_context.latest.json` | current registered catalog, current bindings, and current session state are materialized | observed state stays descriptive, not policy-driven | Agent Policy and Runtime Integration can compare intent vs observed runtime cleanly |
| Agent Policy | Runtime Context + explicit local policy intent | `outputs/agent_policies.latest.json` | desired workload and fallback posture are made explicit | runtime context ID stays aligned | Runtime Integration can reconcile desired policy against observed state directly |
| Model Definitions | Registry + local capability profiles + OpenClaw renderer contract | `outputs/openclaw.model_definitions.latest.json` | concrete OpenClaw definitions are available for `a`, `b`, and `candidate` | canonical `model_id` linkage stays stable and inspectable via `offering_ids` | Runtime Integration apply can execute registration changes without ad hoc external definition injection |
| Runtime Integration | Runtime Context + Agent Policy + Promotion + Routing + Model Definitions | `outputs/status.latest.json`, `audit/integration.changes.jsonl`, `audit/switch.changes.jsonl` | desired registration changes, desired bindings, and a session switch recommendation are materialized and applied | upstream legality and routing decisions stay unchanged | this is the terminal local reconciliation layer for the walk |

## Expected end state

At the end of the walk:

- registered model set changes from:
  - `["nvidia/a", "nvidia/candidate"]`
  - to `["nvidia/a", "nvidia/b"]`
- default binding changes from:
  - `nvidia/candidate`
  - to primary `nvidia/a` with fallback `nvidia/b`
- per-agent binding for `main` changes in the same way
- one switch action is planned:
  - `session-1` from `nvidia/candidate`
  - to `nvidia/a`

## Key observations

### What changed through the chain

- scores and telemetry changed model eligibility
- promotion changed legal pool membership
- routing changed the selected/fallback offering order
- runtime integration changed the desired registered catalog and bindings

### What stayed stable through the chain

- canonical `offering_id`
- canonical `model_id`
- explicit upstream ownership:
  - Promotion owns legality
  - Routing owns selection
  - Runtime Context owns observed state
  - Agent Policy owns desired intent
  - Runtime Integration owns reconciliation and apply

## Known limitations visible in this walk

- the representative walk is still proven primarily through fixture-backed
  tests, even though the repo now also supports a fully real chain
- image requirements and image-model preferences remain advisory in Runtime
  Integration
- explicit `--model-definitions` input now requires the canonical OpenClaw
  model-definitions artifact shape

## Why this flow still exists

This flow creates deterministic evidence for:

- compare architecture intent against the current extracted implementation
- validate cross-layer artifact handoffs without depending on live providers
- keep regression coverage stable even as the real `v0.2` operator chain evolves
