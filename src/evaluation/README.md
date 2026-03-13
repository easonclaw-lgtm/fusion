# Evaluation / Scoring Module

This module is the second extracted layer of the rebuilt NVMOD control engine.

It consumes canonical Registry outputs and produces deterministic baseline
evaluation features plus Workload Offering Scores.

Evaluation produces normalized stable per-offering features.
Baseline Scoring derives deterministic workload-specific Workload Offering Scores
from those normalized features.

## Responsibility

This layer is responsible for:
- validating that evaluation inputs reference canonical Registry offerings
- normalizing stable baseline features
- building `outputs/models.evaluation.latest.json`
- computing deterministic workload offering scores
- building `outputs/models.scores.latest.json`

This layer does **not** do:
- Runtime Telemetry
- Contextual Live Routing Score
- promotion decisions
- live switching
- OpenClaw mutation

## v0.1 assumptions

- Evaluation inputs use a `0..100` raw scale for capability, confidence, and
  compatibility prior.
- Outputs are normalized to `0..1`.
- Scoring is baseline-only and excludes any live telemetry.
- Downstream layers must consume `models.evaluation.latest.json` and
  `models.scores.latest.json`, not raw evaluation inputs directly.

## Validation Rules

The evaluation builder currently rejects:
- duplicate `offering_id`
- `offering_id` values that do not exist in the Registry artifact
- capability feature values outside the accepted raw input range
- confidence values outside the accepted raw input range
- compatibility prior values outside the accepted raw input range
- invalid throughput inputs such as negative or non-finite structural metrics

This keeps the evaluation layer aligned to canonical Registry outputs and
prevents silent drift between layers.

## Normalization Rules

Current v0.1 normalization rules:
- capability, confidence, and compatibility inputs are accepted on a `0..100`
  raw scale
- normalized artifact outputs are stored on a `0..1` scale
- evidence arrays such as `source_ids` and `benchmark_families` are
  deduplicated and sorted
- provider throughput inputs are preserved and also reduced into a deterministic
  `normalized_score`

## Throughput Normalization

Current v0.1 throughput normalization uses these optional inputs:
- `rpm_ceiling`
- `tpm_ceiling`
- `concurrency_ceiling`
- `burst_score`

Behavior:
- missing throughput fields are allowed
- preserved structural fields are stored in the evaluation artifact
- `burst_score` is normalized from `0..100` to `0..1`
- `normalized_score` is derived deterministically and bounded to `0..1`
- when no throughput metrics are provided, `normalized_score` defaults to the
  neutral value `0.5`

## Artifacts

- `outputs/models.evaluation.latest.json`
  - normalized stable per-offering features
- `outputs/models.scores.latest.json`
  - Workload Offering Scores

## Baseline Scoring Contract

`computeWorkloadOfferingScores()` derives deterministic Workload Offering Scores
from the normalized evaluation artifact.

Current v0.1 scoring behavior:
- scores are computed per `offering_id` and per built-in workload profile
- every score row is keyed by `offering_id`, `workload_id`, and `policy_version`
- scores exclude live telemetry and routing context
- every score row includes a `policy_version`
- score outputs are deterministic for a fixed evaluation artifact and scoring
  policy version

## Workloads

Current built-in workload profiles:
- `general`
- `coding`
- `agentic_tools`
- `math_reasoning`
- `multilingual`
- `long_context`

## Testing

Current tests cover:
- empty input behavior
- input-order-invariant evaluation artifact generation
- duplicate `offering_id` rejection
- unknown Registry offering rejection
- normalization of capability, confidence, compatibility, and throughput
- sparse throughput default behavior
- omitted evidence behavior
- invalid input rejection
- deterministic Workload Offering Score computation
- stable score ordering across multiple offerings
- full workload coverage for each evaluated offering
- policy version stamping across all score rows
- persistence of evaluation and score artifacts

See:
- `tests/evaluation.test.ts`
