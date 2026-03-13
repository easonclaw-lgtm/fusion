# Fusion Extraction Plan v1

## Purpose

This document defines the review package that was used to extract the old
`next/` project into the new `fusion` repository.

This is a planning artifact only.

It does not:

- move files
- create the new repository
- rewrite the project structure yet
- begin `v0.2`

## Confirmed extraction boundary

The target was a clean extraction of the contents of the old `next/` project as
the new repository root.

That meant:

- `src/**` is the extracted code root
- `tests/**` is the extracted test root
- `docs/**` is the extracted docs root

Everything outside the old `next/` boundary stays behind by default unless it is strictly
required to make the extracted project runnable as a standalone repository root.

`project-management/` does not carry forward by default.

## Included file set

### Code

Carry forward:

- historical source:
  - `/Users/eason/workspace/skills/nvidia-model-switcher/next/src/**`

Target shape in `fusion`:

- `src/agent-policy/**`
- `src/ai-discovery-advisory/**`
- `src/cli/**`
- `src/discovery-nvidia/**`
- `src/evaluation/**`
- `src/model-definitions/**`
- `src/promotion/**`
- `src/registry/**`
- `src/routing/**`
- `src/runtime-context/**`
- `src/runtime-integration/**`
- `src/telemetry/**`

### Tests

Carry forward:

- historical source:
  - `/Users/eason/workspace/skills/nvidia-model-switcher/next/tests/**`

Target shape in `fusion`:

- `tests/**`

### Docs

Carry forward:

- historical source:
  - `/Users/eason/workspace/skills/nvidia-model-switcher/next/docs/**`

Target shape in `fusion`:

- `docs/**`

This includes:

- architecture/spec docs
- adapter specs
- AI advisory spec
- status artifact spec
- pipeline-walk validation flow
- drift review
- `v0.1.1` closeout summary

### New minimal root files to create in `fusion`

These should exist at the new repository root:

- `package.json`
- `tsconfig.json`
- `vitest.config.ts`
- `.gitignore`
- `README.md`

Optional but likely useful:

- `package-lock.json`

## Excluded file set

Leave behind by default:

- `/Users/eason/workspace/skills/nvidia-model-switcher/src/**`
  - except the tiny proven dependency surface listed below
- `/Users/eason/workspace/skills/nvidia-model-switcher/tests/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/project-management/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/outputs/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/audit/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/data/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/reviews/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/mos/**`
- `/Users/eason/workspace/skills/nvidia-model-switcher/nvmod.yaml`
  - unless the extracted project explicitly chooses to keep the old root config pattern
- temp validation directories outside the repo
- any old mixed-repo scripts or workflow files not required by the extracted project
- `.DS_Store` files

## Minimal non-extracted dependency set

The current extracted project still references a very small dependency surface
outside the original extracted boundary.

### 1. `src/core/capability_profile.ts`

Why it is needed:

- shared capability profile schema used by:
  - model definitions
  - pipeline-walk fixtures
  - CLI artifact loading

Current classification:

- **candidate to internalize into the extracted project**

Recommended treatment:

- **internalize**

Reason:

- it is a compact domain schema
- it belongs closer to the extracted project than to the legacy root
- carrying it as an external bridge would be unnecessary

### 2. `src/orchestrators/openclaw/renderer.ts`

Why it is needed:

- renders and validates OpenClaw model definitions for:
  - `src/model-definitions/**`
  - Runtime Integration apply

Current classification:

- **true long-term keeper**

Recommended treatment:

- **copy and re-root**

Reason:

- this is real adapter logic for the current runtime target
- it belongs in the extracted project if OpenClaw remains the runtime target in
  `fusion`

### 3. `src/orchestrators/openclaw/config_updater.ts`

Why it is needed:

- reads and mutates OpenClaw config structures
- used by:
  - Runtime Context
  - Runtime Integration
  - Thin CLI

Current classification:

- **true long-term keeper**

Recommended treatment:

- **copy and re-root**

Reason:

- this is core OpenClaw adapter behavior, not legacy mixed-repo glue

### 4. `src/core/openclaw_sessions.ts`

Why it is needed:

- loads observed live sessions and agents from OpenClaw CLI
- used by Thin CLI runtime-context snapshot flow

Current classification:

- **likely temporary bridge dependency**

Recommended treatment:

- **internalize or replace**

Reason:

- the current file pulls in:
  - `src/orchestrators/openclaw/reloader.ts`
  - `src/core/switch_policy.ts`
- only a narrow subset is actually needed by the extracted project
- the extracted project should likely own a smaller OpenClaw session-reader
  module rather than carry this legacy dependency chain forward unchanged

### 5. `src/core/nvidia_metadata.ts`

Why it is needed:

- provides the live NVIDIA fetch/parser path used by:
  - `src/discovery-nvidia/fetch.ts`

Current classification:

- **likely temporary bridge dependency**

Recommended treatment:

- **internalize or replace**

Reason:

- the current file pulls in old root concerns such as:
  - `src/core/config.ts`
  - `src/core/artificialai_ranking.ts`
- the extracted project should own its provider adapter directly instead of
  keeping NVIDIA discovery dependent on legacy root helpers

## Dependency treatment summary

### True long-term keepers

- `src/orchestrators/openclaw/renderer.ts`
- `src/orchestrators/openclaw/config_updater.ts`

### Likely temporary bridge dependencies

- `src/core/openclaw_sessions.ts`
- `src/core/nvidia_metadata.ts`

### Candidates to internalize before or during migration

- `src/core/capability_profile.ts`
- the useful subset of `src/core/openclaw_sessions.ts`
- the useful subset of `src/core/nvidia_metadata.ts`

## Proposed first commit shape for `fusion`

The first commit should produce a minimal runnable standalone root:

### Root files

- `package.json`
- `tsconfig.json`
- `vitest.config.ts`
- `.gitignore`
- `README.md`

### Root directories

- `src/`
- `tests/`
- `docs/`

### Intentionally absent

- legacy root `src/`
- legacy root `tests/`
- `project-management/`
- old outputs/audit/data/reviews
- mixed-repo CLI/runtime surface not used by the extracted project
- any `v0.2` work

## Extraction warning before action

The main thing to review before migration is not the old `next/` boundary itself.
That is clear.

The real extraction design choice is how to handle the tiny non-extracted
dependency surface:

- copy the OpenClaw adapter pieces as real keepers
- internalize or replace the small legacy bridge files instead of dragging a
  larger root dependency chain into `fusion`

That choice should be reviewed before the actual extraction begins.
