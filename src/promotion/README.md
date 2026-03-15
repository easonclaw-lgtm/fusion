# Promotion Policy Module

The Promotion Policy layer consumes deterministic workload offering scores plus current telemetry rollups and assigns each offering to a legal execution pool.

In the current `v0.2` repo it is responsible for computing:

- pool membership
- allowed actions
- reason codes
- supporting score and telemetry summary

It persists:

- `outputs/promotion.latest.json`

## Responsibilities

- consume `outputs/models.scores.latest.json`
- consume `outputs/telemetry.latest.json`
- validate offering alignment between score and telemetry artifacts
- classify offerings into `active`, `backup`, `candidate`, or `quarantine`
- publish legal action eligibility for downstream layers

## Non-responsibilities

This layer does not:

- compute workload offering scores
- compute telemetry rollups
- perform live routing decisions
- mutate OpenClaw or any orchestrator

## Internal Model

Promotion is intentionally stateless:

- it consumes current score and telemetry artifacts only
- it does not depend on prior promotion state
- it does not implement hysteresis or history-aware transitions

Pool membership is recomputed deterministically on every build.

## File Layout

- `types.ts`
  - promotion types and artifact shapes
- `policy.ts`
  - threshold constants, allowed-action mapping, and policy version
- `build.ts`
  - score aggregation, telemetry alignment, and pool classification
- `persist.ts`
  - rewrite-only promotion artifact persistence
- `index.ts`
  - module export surface

## Validation Rules

The promotion builder currently rejects:

- duplicate telemetry rollups for the same `offering_id`
- duplicate workload score rows for the same `offering_id` and `workload_id`
- inconsistent provider/model identity inside the same scored offering
- telemetry rollups whose `offering_id` is missing from the score artifact

Score offerings without telemetry are allowed and are classified explicitly as `candidate` with the `missing_telemetry` reason code.

## Score Summary Rules

Current promotion summary uses:

- `best_workload_score`
- `best_workload_id`
- `average_workload_score`
- `score_count`

These are derived deterministically from the score artifact per `offering_id`.
Sparse score coverage is allowed. Missing workload rows stay unknown and do not
count as low-quality scores.

## Pool Rules

Current thresholds are:

### Active

- freshness must be `fresh` or `warm`
- `best_workload_score >= 0.8`
- `average_workload_score >= 0.7`
- `success_rate >= 0.95`
- `timeout_rate <= 0.05`

### Backup

- freshness must be `fresh` or `warm`
- `best_workload_score >= 0.65`
- `average_workload_score >= 0.55`
- `success_rate >= 0.8`
- `timeout_rate <= 0.2`

### Candidate

- used when telemetry is missing
- used when telemetry freshness is `stale` or `expired`
- used when the offering is not quarantined but does not meet Backup thresholds

### Quarantine

- used when reliability or score quality drops below the minimum floor:
  - `best_workload_score < 0.4`
  - `average_workload_score < 0.35`
  - `success_rate < 0.5`
  - `timeout_rate > 0.5`

## Allowed Actions

- `active`
  - `set`
  - `set-agent`
  - `switch`
- `backup`
  - `set-agent`
  - `switch`
- `candidate`
  - no legal actions
- `quarantine`
  - no legal actions

## Artifact Boundary

Downstream Routing and Integration layers must consume `outputs/promotion.latest.json` rather than recomputing pool legality from raw scores and telemetry.

## Thin CLI

The current operator-facing path is:

```bash
npm exec tsx src/cli/index.ts promotion build
```

Optional explicit artifact paths may be passed with `--scores` and `--telemetry`.

## Usage

Use `buildPromotionArtifact()` to derive pool membership from score and telemetry artifacts:

```ts
const promotion = buildPromotionArtifact({
  generatedAt: "2026-03-12T10:00:00Z",
  scores,
  telemetry,
});
```

Persist the latest snapshot with:

```ts
await writePromotionArtifact(promotion);
```

## Testing

Current tests cover:

- empty input behavior
- input-order-invariant promotion generation
- unknown telemetry offering rejection
- deterministic threshold classification scenarios covering:
  - Active
  - Backup
  - Candidate
  - Quarantine
  - allowed action legality by pool
- Candidate outcomes for missing or stale telemetry
- sparse score coverage without treating missing workloads as low scores
- persistence of `outputs/promotion.latest.json`

## Current Limits

Current limitations:

- no history-aware promotion stabilization
- no anti-flapping logic
- no cooldown windows

See:

- `tests/promotion.test.ts`
- `tests/thin_cli.test.ts`
