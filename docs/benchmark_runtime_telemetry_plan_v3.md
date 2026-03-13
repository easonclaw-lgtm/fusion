# Benchmark and Runtime Telemetry Plan v3

## Purpose
Define how v0.1 captures raw probe records, computes rollups, and classifies telemetry freshness for routing.

## Outputs
- `outputs/telemetry.latest.json`
- `outputs/telemetry.history.jsonl`

## Raw Probe History
`telemetry.history.jsonl` stores append-only raw records such as:
- offering id
- probe timestamp
- latency
- success/failure
- timeout
- error class
- environment/runtime context reference

Raw history exists so rollups can be recomputed and replayed.

## Rollups
`telemetry.latest.json` stores current rollups such as:
- p50 latency
- p95 latency
- success rate
- timeout rate
- freshness class
- last successful probe time

## Freshness Policy
Suggested classes:
- fresh: `<= 15 minutes`
- warm: `15 to 60 minutes`
- stale: `1 to 6 hours`
- expired: `> 6 hours`

Routing should apply decay or ineligibility based on freshness class.

## Retention
v0.1 should retain both:
- current rollups for routing
- raw probe history for replay and debugging

## Testing
Telemetry must be independently testable from recorded raw history fixtures. Recomputing `telemetry.latest.json` from `telemetry.history.jsonl` should be deterministic.
