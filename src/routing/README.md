# Routing Engine Module

The Routing Engine layer consumes deterministic workload offering scores, telemetry rollups, and promotion legality to choose a primary offering plus fallback chain per workload.

In the current `v0.2` repo it is responsible for computing:

- selected offering
- fallback chain
- reason codes
- promotion-derived legal execution summary
- score and freshness summary

It persists:

- `outputs/routing.latest.json`
- `audit/routing.decisions.jsonl`

## Responsibilities

- consume `outputs/models.scores.latest.json`
- consume `outputs/telemetry.latest.json`
- consume `outputs/promotion.latest.json`
- validate offering alignment across those artifacts
- choose deterministic primary offerings per workload
- build deterministic fallback chains from legal offerings only
- persist latest routing decisions and append-only decision history

## Non-responsibilities

This layer does not:

- compute workload offering scores
- compute telemetry rollups
- classify promotion pools
- mutate OpenClaw or any orchestrator

## Internal Model

Routing is intentionally workload-level and stateless:

- it computes one decision per workload profile
- it does not consume runtime context yet
- it does not consume agent policy yet
- it does not encode OpenClaw-specific assumptions in selection logic

## File Layout

- `types.ts`
  - routing types and artifact shapes
- `build.ts`
  - offering alignment, deterministic selection, and fallback-chain generation
- `persist.ts`
  - latest routing artifact persistence and append-only decision logging
- `index.ts`
  - module export surface

## Validation Rules

The routing builder currently rejects:

- duplicate telemetry rollups for the same `offering_id`
- duplicate promotion rows for the same `offering_id`
- promotion rows whose `offering_id` is missing from the score artifact
- telemetry rows whose `offering_id` is missing from the promotion artifact
- missing or duplicate workload score rows for an offering/workload pair needed during selection

## Selection Rules

Current routing behavior:

- primary selection uses Active offerings only
- the highest workload score wins within the Active pool
- ties break by:
  - higher `average_workload_score`
  - then lexical `offering_id`
- fallback chain contains:
  - remaining Active offerings first
  - then Backup offerings
- Candidate and Quarantine offerings are excluded from automatic routing
- workloads with no scored offerings emit an explicit no-selection decision
  rather than fabricating a primary

## Legal Execution Rules

Routing consumes legal action eligibility from `outputs/promotion.latest.json`.

That means:

- selected Active offerings expose `set`, `set-agent`, and `switch`
- Backup offerings may appear only in fallback chains
- Candidate and Quarantine offerings are not automatic routing targets

## Artifact Boundary

Downstream Runtime Integration should consume `outputs/routing.latest.json` and `audit/routing.decisions.jsonl` rather than re-deriving selection from raw scores, telemetry, or promotion artifacts.

## Thin CLI

The current operator-facing path is:

```bash
npm exec tsx src/cli/index.ts routing build
```

Optional explicit artifact paths may be passed with `--scores`, `--telemetry`,
and `--promotion`.

## Usage

Use `buildRoutingArtifact()` to derive routing decisions from score, telemetry, and promotion artifacts:

```ts
const routing = buildRoutingArtifact({
  generatedAt: "2026-03-12T10:30:00Z",
  scores,
  telemetry,
  promotion,
});
```

Persist the latest snapshot and append the decision log with:

```ts
await writeRoutingArtifact(routing);
await appendRoutingDecisionLog(routing);
```

## Testing

Current tests cover:

- empty input behavior
- input-order-invariant routing generation
- offering alignment rejection across artifacts
- deterministic primary selection by workload
- deterministic fallback ordering
- explicit no-selection behavior when no scored offering exists for a workload
- exclusion of Candidate and Quarantine from automatic routing
- persistence of latest routing and decision-log artifacts

## Current Limits

Current limitations:

- no runtime-context-aware routing yet
- no agent-policy-aware routing yet
- routing is based on deterministic workload score ordering plus promotion legality

See:

- `tests/routing.test.ts`
- `tests/thin_cli.test.ts`
