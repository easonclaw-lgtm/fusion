# Local Interface Module

The local interface is an inspection-first local UI over the existing Fusion
artifact chain and append-only audit logs.

It exists to make the current system easier for a human to inspect without
changing the authority boundaries already established elsewhere in the repo.

## Responsibilities

- read the fixed allowlist of known files under `outputs/` and `audit/`
- present human-friendly summaries for:
  - system overview
  - artifact inventory and freshness
  - integration/status
  - recent audit history
  - advisory output when present
- preserve the distinction between:
  - canonical artifacts
  - derived/operator-facing status
  - advisory-only output
  - audit/history files

## Non-responsibilities

This layer does not:

- build artifacts
- apply runtime changes
- expose write endpoints
- persist its own state
- replace artifacts as the source of truth
- create a generalized API platform

## Local run

Build the interface assets:

```bash
npm run build:interface
```

Start the local server:

```bash
npm run interface
```

By default the interface listens on:

- `http://127.0.0.1:4174`

Optional environment variables:

- `NVMOD_PROJECT_ROOT`
  - project root containing `outputs/` and `audit/`
- `FUSION_INTERFACE_HOST`
- `FUSION_INTERFACE_PORT`

## Current shape

The current shape intentionally stays small:

- tiny local server
- small React + Vite UI
- fixed JSON endpoints only
- no mutation controls
- no database/cache layer

## Workspace bootstrap

The interface now includes one narrow bootstrap area for existing project roots.

It can:

- show the current selected root
- switch to another existing root
- prefill narrowly-derived existing input paths for known bootstrap fields
- show which safe bootstrap actions are runnable or blocked
- run a fixed allowlist of existing artifact-generation commands
- show a small in-memory execution log

This makes the interface practical for a real local root without widening it
into a generalized control plane.

Current bootstrap allowlist:

- `runtime-context snapshot`
- `agent-policy build`
- `model-definitions build`
- `integration plan`

Bootstrap still does not:

- run `integration apply`
- execute arbitrary shell commands
- create temp workspaces
- edit artifacts directly
- replace the artifact chain as the source of truth

Current safe autofill rules are intentionally narrow:

- `configPath`
  - from `outputs/runtime_context.latest.json` `config_path` when it exists and
    still points to a real file
  - otherwise from `<project-root>/openclaw.json` when it exists
- `policyFile`
  - from fixed known files under `<project-root>/inputs/`
- `profilesFile`
  - from fixed known files under `<project-root>/inputs/`

If a path cannot be derived from those known locations, the field stays blank.

## CLI bootstrap helper

For shell-driven bootstrap of the minimum interface-readable artifact set, use:

- `scripts/bootstrap-interface-artifacts.sh`

This helper runs the real Thin CLI in dependency order and stops before
`integration plan` if `outputs/promotion.latest.json` or
`outputs/routing.latest.json` are not already available in the selected project
root.

## Key boundary reminder

- canonical artifacts remain the machine boundary
- `outputs/status.latest.json` remains derived/operator-facing
- advisory artifacts remain advisory-only
