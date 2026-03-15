# Fusion

Fusion is the standalone local control stack for model discovery, Evaluation,
Telemetry, Promotion, Routing, Runtime Integration, and operator inspection.

Current `v0.2` state:

- the real local artifact-driven control-engine layers
- Fusion-owned NVIDIA discovery and Evaluation evidence adapters
- a Fusion-owned Telemetry producer and rollup path
- the Thin CLI used to build canonical artifacts and run `integration plan`
- the local interface used to inspect a real project root and run a narrow
  bootstrap allowlist with safe input autofill

What is real now:

- Fusion can now reach a fully real `integration plan`
- canonical artifacts remain the machine boundary
- Evaluation supports partial rows; unsupported workload dimensions stay absent
  and unknown rather than being fabricated or forced to zero
- Promotion and Routing handle sparse score coverage safely
- the local interface is practical against a real root and can prefill safe
  known input paths such as config, policy, and capability-profile files

See:

- `src/cli/README.md`
- `src/evaluation-evidence/README.md`
- `src/evaluation/README.md`
- `src/telemetry/README.md`
- `src/local-interface/README.md`
- `docs/data_model_schema_spec_v3.md`
- `docs/operator_runbook_and_diagnostics_v1.md`
- `design/v0_1_1_closeout_summary.md`
- `design/model_routing_control_engine_architecture_v6.md`
- `design/fusion_extraction_plan_v1.md`
