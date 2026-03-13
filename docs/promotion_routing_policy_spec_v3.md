# Promotion and Routing Policy Specification v3

## Purpose
Define pool semantics, legal execution boundaries, and how routing outputs can be applied.

## Pools

### Active
Approved for normal publication and default routing.

### Backup
Approved for failover and emergency routing.

### Candidate
Under evaluation only. Not legal for automatic execution unless explicitly promoted.

### Quarantine
Ineligible for publication or execution.

## Command Legality

### `set`
May publish Active offerings only.

### `set-agent`
May use Active offerings and, when explicitly supported, Backup offerings as fallback targets.

### `switch`
May use Active offerings first. Backup offerings are legal fallback targets. Candidate offerings are not legal automatic targets by default.

## Routing Output Contract
Routing must publish:
- selected offering
- fallback chain
- reason codes
- freshness summary
- legal execution status

These outputs must be materialized in `outputs/routing.latest.json` and logged in `audit/routing.decisions.jsonl`.

## Publication Constraint
If a pool is legal for execution, its offerings must be available to the runtime integration layer.

For v0.1 OpenClaw specifically:
- Active offerings must be registered in OpenClaw.
- Backup offerings that are legal fallback or switch targets must also be registered in OpenClaw.
- Candidate offerings do not need publication unless explicitly exposed for test use.
- Quarantine offerings must never be published.
