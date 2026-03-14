# OpenClaw Integration Specification v3

## Purpose
Define the v0.1 runtime integration contract for OpenClaw only.

## Scope
OpenClaw integration is responsible for:
- registering executable offerings into OpenClaw
- applying supported model assignments
- switching runtime session models
- recording integration and switch audit logs

## Capability Boundary
v0.1 must align to current OpenClaw behavior. Do not invent unsupported config semantics.

### Supported in v0.1
- register models into the OpenClaw available model catalog
- apply supported primary model assignment at agent level where OpenClaw supports per-agent override
- apply global/default-level settings where OpenClaw exposes them
- perform runtime session switch through supported OpenClaw commands or skills

### Not promised in v0.1
- unsupported agent-level image-model semantics
- parser patching
- provider response rewriting
- local proxy adaptation

## Inputs
- `outputs/runtime_context.latest.json`
- `outputs/agent_policies.latest.json`
- `outputs/promotion.latest.json`
- `outputs/routing.latest.json`

Apply-time registration additionally consumes:

- `outputs/openclaw.model_definitions.latest.json`

This canonical model-definition artifact is the authoritative registration input for Runtime Integration apply.
Current runtime config may continue to supply already-registered model definitions during reconciliation apply, but only for model IDs that are already present in the runtime catalog. Current config is not the authority for introducing new desired registrations.

## Publication Rules
If an offering is legal for runtime execution, it must be registered in OpenClaw.

Therefore:
- Active offerings must be registered.
- Backup offerings that may be used by `set-agent` or `switch` must also be registered.
- Candidate offerings are not registered by default.
- Quarantine offerings must not be registered.

## Execution Paths
### Config-based
Use only for supported persistent registration or settings where appropriate.

### CLI/skill-based
Preferred for supported assignment and runtime switch operations.

## Outputs
- `outputs/status.latest.json`
- `audit/integration.changes.jsonl`
- `audit/switch.changes.jsonl`

## Notes
`status.latest.json` is an operator-facing status summary. The canonical machine input remains `runtime_context.latest.json`.
The append-only audit logs are machine-readable history surfaces, but they are
not replacements for current canonical artifacts or operator-facing status.

Explicit `--model-definitions` input must use the canonical artifact shape.
Legacy rendered-definition payloads are not accepted.
