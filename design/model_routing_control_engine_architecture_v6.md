# Model Routing Control Engine Architecture v6

## Purpose
This document defines the logical architecture and delivery shape for the rebuilt NVMOD system.

Current phase framing:

- `v0.1`
  - extracted local foundation
- `v0.1.1`
  - local completion and contract verification
- `v0.1.1-nv`
  - real NVIDIA discovery truth validation
- `v0.1.1-ai`
  - first advisory AI usage path
- `v0.2`
  - infrastructure and interface start

The current NVMOD stays in minimal-maintenance mode while the new system is extracted layer by layer.

## Rebuild Strategy
1. Freeze the current NVMOD to minimal maintenance.
2. Extract the new system layer by layer.
3. Validate each layer independently.
4. Reconnect the new layers through a thin CLI only after contracts are stable.
5. Perform a local completion pass before API/UI/infrastructure work begins.

## Build Order
1. Registry / Discovery Layer
2. Evaluation / Scoring Layer
3. Runtime Telemetry Layer
4. Promotion Policy Layer
5. Routing Engine Layer
6. OpenClaw Runtime Integration Layer
7. Thin CLI Layer

Each layer must expose explicit inputs, explicit outputs, golden fixtures, and deterministic tests.

After Thin CLI reconnection, the system enters a short local completion and contract-verification pass before any `v0.2` infrastructure work begins.

## v0.1.1 Local Completion Goals

`v0.1.1` is a short local completeness phase, not a new architecture phase.

Its purpose is to make the extracted system fully inspectable before interface or infrastructure work begins.

Success criteria:

- each layer can be exercised directly
- each canonical artifact can be inspected and understood
- remaining local seams that weaken end-to-end understanding are made explicit or closed
- drift from the original intended architecture is reviewed before `v0.2`

Current `v0.1.1` priorities:

1. close local connection seams that still weaken the end-to-end story
2. add explicit pipeline-walk flows for inspection
3. document the module/artifact flow clearly
4. review current behavior against original intent before widening scope

## Adapter Categories

Adapters are now treated as a first-class category in the architecture.

Current adapter classes:

- discovery adapters
- orchestrator adapters

These are volatile boundary components. They should absorb provider payload quirks and orchestrator/runtime quirks so those details do not leak into the core decision layers.

Current `v0.1.1` stance:

- adapters are replaceable boundary code
- adapters remain in-repo while contracts stabilize
- adapter versioning is tracked separately from core artifact policy versions
- replaceable is a boundary property, not a reason to build a framework

Not in scope now:

- dynamic plugin loading
- generic adapter SDKs
- separate package/repo modularization

## AI advisory backend stance

AI usage in `v0.1.1-ai` introduces a lighter boundary type:

- AI advisory backends

This is narrower than discovery/orchestrator adapters.

Current stance:
- advisory backends are replaceable execution backends for AI advisory generation
- they remain in-repo while advisory contracts stabilize
- one selected backend/model is enough for the first version
- backend versioning is tracked separately from core artifact policy versions
- replaceable does not imply a plugin framework or multi-backend platform

## Logical Layers

### 1. Registry / Discovery
Catalog providers, models, aliases, metadata, and source coverage.

This layer should only consume normalized discovery records. Provider-specific discovery volatility belongs in discovery adapters outside the core Registry builder.

**Outputs**
- canonical provider records
- canonical model records
- offering identifiers
- source coverage map

### 2. Evaluation / Scoring
Produce stable and slow-changing model features and baseline scores.

**Outputs**
- normalized capability features
- confidence
- provider throughput profile
- compatibility prior
- workload offering scores

### 3. Runtime Telemetry
Collect fast-changing operational signals.

**Outputs**
- latency rollups
- availability
- recent failures
- raw probe history
- freshness classification

### 4. Promotion Policy
Select which offerings are eligible for publication and use.

**Pools**
- Active
- Backup
- Candidate
- Quarantine

### 5. Routing Engine
Compute deterministic workload-level routing decisions from scores, legality, and local policy inputs.

**Inputs**
- workload offering scores
- runtime telemetry
- runtime context
- agent policy
- promotion state

**Outputs**
- selected offering
- fallback chain
- reason codes
- routing decision summary

### 6. Runtime Integration
Apply routing decisions into the local orchestrator runtime.

**v0.1 target**
- OpenClaw only

Orchestrator-specific volatility belongs in orchestrator adapters and must not be pushed backward into Routing, Promotion, or Evaluation.

### 7. Thin CLI
A thin execution surface on top of stable layer contracts.

## First-Class Domain Objects
- Provider
- Model
- Offering
- WorkloadProfile
- RuntimeContext
- AgentPolicy
- PromotionState
- RoutingDecision
- TelemetryRecord
- TelemetryRollup
- IntegrationAction
- AIAdvisoryRun
- AIAdvisoryRow

## v0.1 / v0.1.1 Artifact Map

### Discovery
- `outputs/models.registry.latest.json`

### Evaluation and Scoring
- `outputs/models.evaluation.latest.json`
- `outputs/models.scores.latest.json`

### Runtime Context and Policy
- `outputs/runtime_context.latest.json`
- `outputs/agent_policies.latest.json`

### Runtime Telemetry
- `outputs/telemetry.latest.json`
- `outputs/telemetry.history.jsonl`

### Promotion
- `outputs/promotion.latest.json`

### Routing
- `outputs/routing.latest.json`
- `audit/routing.decisions.jsonl`

### Runtime Integration
- `outputs/openclaw.model_definitions.latest.json`
- `outputs/status.latest.json`
- `audit/integration.changes.jsonl`
- `audit/switch.changes.jsonl`

### AI advisory outputs
- `outputs/ai.discovery_advisories.latest.json` (optional)
- `audit/ai.suggestions.jsonl` (optional)

Current known local adapter focus:

- validate one real discovery adapter path:
  - NVIDIA source -> RegistrySourceRecord[] -> `outputs/models.registry.latest.json`

## Artifact Roles

### `runtime_context.latest.json`
Machine-oriented snapshot of current orchestrator state:
- orchestrator type and version
- enabled tools and capabilities
- config fingerprint
- current model bindings
- session constraints

### `status.latest.json`
Operator-facing materialized status view derived from runtime context and integration state.

### `agent_policies.latest.json`
Canonical persisted source of truth for agent-specific routing and assignment preferences. This artifact is tool-agnostic and must not be derived from OpenClaw config.

### `routing.latest.json`
Latest independently computed routing result used for inspection, testing, and integration. Routing must remain testable without invoking live switch behavior.

### `ai.discovery_advisories.latest.json`
Optional advisory-only artifact for AI-generated semantic review or explanatory output. This artifact must not replace canonical Registry, Scoring, Promotion, Routing, Runtime Context, Agent Policy, or Runtime Integration artifacts.

## AI Usage Boundary in v0.1 / v0.1.1
`v0.1`, `v0.1.1`, and their local subphases may use AI as an optional augmentation layer for reconciliation, classification, summarization, explanation, and advisory diagnostics. AI must not become the control authority for:
- workload offering score calculation
- routing decision calculation
- promotion eligibility
- pool legality
- canonical artifact writes
- OpenClaw runtime mutation or switch execution

If AI-assisted outputs are persisted, they must be stored separately from canonical control artifacts.

## `v0.1.1-ai` execution boundary

`v0.1.1-ai` remains local-only.

Its purpose is to establish the first safe, inspectable AI advisory path inside the system.

Current intended shape:
- one selected advisory backend/model
- text generation only
- strict structured JSON output
- tool use disabled by default in the primary advisory flow
- advisory output stored separately from canonical control artifacts
- deterministic fallback remains valid when AI is unavailable

`v0.1.1-ai` should not introduce:
- AI control authority
- AI mutation of canonical artifacts
- agentic tool-driven orchestration as the default path
- hosted services or infrastructure
- a generalized AI plugin framework

## v0.1 Execution Boundary
There is no server and no hosted API in v0.1. All layers run locally as modules with local files as persisted artifacts.

## v0.1.1 Execution Boundary
`v0.1.1` remains local-only.

It is intentionally focused on:

- local completeness
- contract verification
- observability of layer connections
- drift review against the intended architecture

It should not introduce:

- hosted APIs
- real UI work
- infrastructure services
- broader platformization that would hide unresolved local seams

## v0.2 Extraction Boundary
v0.2 may extract:
- API layer
- persistent storage
- simple web UI
- benchmark workers

The logical contracts above should remain stable when moving from local modules to infrastructure-backed services.
