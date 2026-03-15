# Runtime Telemetry Module

The Runtime Telemetry layer captures fast-changing operational signals for
canonical Registry offerings. In the current `v0.2` repo it is responsible for
normalizing raw probe records, computing deterministic per-offering rollups,
classifying freshness, and persisting replayable local artifacts.

## Responsibilities

- accept raw probe records keyed by canonical `offering_id`
- accept the preferred wrapped raw-source artifact `fusion.telemetry_input.v1`
- validate and normalize telemetry inputs
- compute deterministic rollups for latency, success, timeout, and freshness
- persist:
  - `outputs/telemetry.history.jsonl`
  - `outputs/telemetry.latest.json`

## Non-responsibilities

This layer does not:

- compute workload offering scores
- apply promotion pool legality
- perform routing decisions
- mutate OpenClaw or any orchestrator

## Internal Split

Runtime Telemetry has two explicit concerns:

- Raw Telemetry History stores normalized `TelemetryRecord` entries for replay and debugging.
- Telemetry Rollups derive deterministic `TelemetryRollup` rows from the raw history for downstream routing use.

## File Layout

- `types.ts`
  - telemetry domain types and artifact shapes
- `freshness.ts`
  - timestamp parsing and freshness classification
- `build.ts`
  - record normalization, validation, grouping, percentile math, and rollup generation
- `persist.ts`
  - append-only history persistence and latest artifact writes
- `index.ts`
  - module export surface

## Validation Rules

The telemetry builder currently rejects:

- empty `record_id`
- empty `offering_id`
- empty or invalid `probe_timestamp`
- `offering_id` values that do not exist in the Registry artifact
- duplicate `record_id`
- `success` or `timeout` values that are not booleans
- probe rows marked as both `success=true` and `timeout=true`
- successful probes without `latency_ms`
- negative or non-finite `latency_ms`

This keeps Runtime Telemetry aligned to canonical Registry outputs and prevents replay drift.

## Rollup Rules

Current rollup behavior:

- rollups are computed per `offering_id`
- `success_rate` and `timeout_rate` use all probe rows in the offering group
- `p50_latency_ms` and `p95_latency_ms` use successful probe rows only
- latency values from unsuccessful probes are ignored for percentile rollups, even if present on the raw record
- `recent_error_classes` are deduplicated and sorted
- rollup rows are sorted by `offering_id`
- output is deterministic for a fixed set of normalized records and `generated_at`

Percentiles use a deterministic nearest-rank approach over sorted successful latencies.

## Freshness Rules

Freshness is derived from `generated_at` relative to `last_successful_probe_at`:

- `fresh`: <= 15 minutes
- `warm`: > 15 minutes and <= 60 minutes
- `stale`: > 60 minutes and <= 6 hours
- `expired`: > 6 hours

If an offering has no successful probes, its freshness is `expired`.

## Artifact Boundary

Downstream layers must consume `outputs/telemetry.latest.json` or replay from `outputs/telemetry.history.jsonl`. They should not infer runtime latency or freshness directly from ad hoc raw probe files.

## Thin CLI

The current operator-facing path is:

```bash
npm exec tsx src/cli/index.ts telemetry-producer build
npm exec tsx src/cli/index.ts telemetry build --input-file <telemetry-input-file>
```

Where the producer path:

- probes canonical Registry offerings directly
- emits `outputs/fusion.telemetry_input.latest.json`
- records explicit success / timeout / failure truth

The rollup path:

- loads the canonical Registry artifact
- validates explicit raw telemetry records or the wrapped
  `fusion.telemetry_input.v1` artifact against canonical offering IDs
- writes `outputs/telemetry.latest.json`
- appends `outputs/telemetry.history.jsonl`

## Live probe producer boundary

The first Fusion-owned producer path is intentionally narrow:

- one built-in `single_prompt_chat_completion` probe kind
- NVIDIA provider offerings only
- explicit timeout via `AbortController`
- explicit `error_class` only from declared HTTP/error mappings

This path is not a generalized benchmarking framework.

## `telemetry build` command

```bash
npm exec tsx src/cli/index.ts telemetry build --input-file <telemetry-input-file>
```

## Preferred real input contract

The preferred real input path is a wrapped Telemetry source artifact with:

- `artifact_type: "fusion.telemetry_input.v1"`
- `generated_at`
- `producer`
- `records`

This keeps Telemetry-source provenance explicit while preserving the existing
row-level raw probe contract.

Raw arrays and `{ records: [...] }` / `{ telemetry: [...] }` payloads remain
accepted for tests and local fixtures, but they are not the preferred real
input shape.

See:

- `docs/telemetry_input_source_artifact_spec_v1.md`

## Usage

Use `buildTelemetryArtifact()` to derive current rollups from a Registry artifact plus raw records:

```ts
const latest = buildTelemetryArtifact({
  generatedAt: "2026-03-12T09:30:00Z",
  registry,
  records,
});
```

Use `appendTelemetryHistory()` to append normalized raw records and `writeTelemetryArtifact()` to rewrite the latest rollup snapshot:

```ts
await appendTelemetryHistory(records);
await writeTelemetryArtifact(latest);
```

Use `readTelemetryHistory()` to load and normalize replay history from disk.

History is stored append-only on disk, but `readTelemetryHistory()` returns a deterministic normalized ordering sorted by `offering_id`, then `probe_timestamp`, then `record_id`.

## Testing

Current tests cover:

- empty history behavior
- input-order-invariant rollup generation
- duplicate `record_id` rejection
- unknown offering rejection
- invalid telemetry record rejection
- invalid boolean and latency validation paths
- no-successful-probe rollup behavior
- freshness boundary classification
- deterministic rollup math and percentile behavior
- append-only history persistence and latest artifact writes

See:

- `tests/telemetry.test.ts`
- `tests/thin_cli.test.ts`
