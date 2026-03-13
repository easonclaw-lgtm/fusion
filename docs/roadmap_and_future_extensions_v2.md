**Roadmap and Build Sequencing**

Freeze, extract, validate, reconnect - v2

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr class="header">
<th><strong>Current direction<br />
</strong>Freeze current NVMOD to minimal maintenance, extract the new
system layer by layer, validate each layer independently, and only
reconnect the layers into a thin CLI once the contracts are stable.
Then perform a short local completion pass before starting API/UI or
infrastructure work.</th>
</tr>
</thead>
<tbody>
</tbody>
</table>

**Build order:** Registry / discovery -> Evaluation / scoring -> Runtime telemetry -> Promotion policy -> Routing engine -> OpenClaw runtime integration -> Thin CLI

After Thin CLI reconnection, the system should pause for a short `v0.1.1` local completion and contract-verification pass before any `v0.2` infrastructure work starts.

# 1. Phase framing

| **Phase** | **Goal** |
|----------------------|------------------------------------------------------------------------|
| Freeze current NVMOD | Minimal maintenance only; avoid deep refactors in the legacy CLI path |
| Extract layers | Build one contract-driven layer at a time in the new system |
| Validate layers | Golden fixtures, deterministic tests, and explicit input/output checks |
| Reconnect CLI | Only after all lower-layer contracts are stable |
| v0.1.1 local completion | Verify local contracts end to end before interface or infrastructure work begins |

# 2. Recommended sequence

- Registry / discovery layer
- Evaluation / scoring layer
- Runtime telemetry layer
- Promotion policy layer
- Routing engine layer
- OpenClaw runtime integration layer
- Thin CLI on top

# 3. v0.1, v0.1.1, and v0.2

| **Version** | **Shape** |
|-------------|-----------|
| v0.1 | Local modules and function calls only. No server, no API, no web application. |
| v0.1.1 | Local completion and contract verification. Close remaining local seams, inspect full artifact flow, and review drift before interface work. |
| v0.1.1-nv | One real NVIDIA discovery adapter to validate provider-source truth into the canonical Registry boundary. |
| v0.1.1-ai | First advisory AI usage path. Local-only, non-authoritative, structured, and inspectable. |
| v0.2 | Infrastructure extraction: API layer, simple web UI, shared state, and local test path. |

# 4. v0.1.1 priorities

`v0.1.1` should not become endless polish.

It should focus on:

1. closing local seams that still weaken end-to-end understanding
2. adding short pipeline-walk validation flows
3. documenting component and artifact flow clearly
4. reviewing current behavior against original intent before expansion

The goal is architectural understanding, not product surface expansion.

## 4.1 `v0.1.1-nv`

`v0.1.1-nv` is the local truth-validation step for one real provider source.

Its purpose is to prove:
- NVIDIA source
- to `RegistrySourceRecord[]`
- to `outputs/models.registry.latest.json`

while keeping the work:
- local
- provider-specific
- in-repo
- replaceable

`v0.1.1-nv` should not become:
- a multi-provider framework
- a hosted scraping service
- a scheduler or crawler platform
- a generic ingestion framework
- an API or UI effort

Repository/package separation for adapters is explicitly deferred until a later phase when contracts are more stable.

## 4.2 `v0.1.1-ai`

`v0.1.1-ai` is the first AI usage foundation pass.

Its purpose is to establish:
- one safe AI advisory pattern
- one inspectable advisory artifact
- one selected advisory backend/model
- one structured JSON output contract
- one clear separation between AI suggestion and deterministic control authority

Recommended first use case:
- NVIDIA discovery semantic interpretation advisory
  - modality
  - input type
  - task-family hint
  - disagreement review against deterministic parser output

`v0.1.1-ai` should remain:
- local-only
- advisory-only
- text-first
- structured
- optional

`v0.1.1-ai` should not become:
- AI routing authority
- AI promotion authority
- AI mutation authority
- a tool-using agent framework by default
- a multi-backend AI platform
- a generic plugin system

# 5. AI inside the system

`v0.1`, `v0.1.1`, and their local subphases may use AI in **advisory or assistive** roles only. Recommended uses are:
- source reconciliation
- model-card fact extraction
- telemetry failure classification
- routing and promotion explanations
- runtime drift summaries
- discovery semantic advisory review

The following remain code-only in `v0.1` / `v0.1.1`:
- workload offering score calculation
- routing decision calculation
- promotion authority
- routing authority
- runtime config mutation and switch execution

This keeps the rebuilt system deterministic while still allowing optional AI leverage where inputs are messy or operator-facing outputs benefit from explanation.

# 6. Adapter stance

Adapters are now recognized as a category:
- discovery adapters
- orchestrator adapters

Current stance:
- adapters are replaceable boundary components
- adapters stay in-repo while contracts stabilize
- adapter versioning is tracked separately from core artifact policy versions
- no plugin framework and no separate adapter repository yet

For AI in `v0.1.1-ai`, use a lighter concept:
- AI advisory backends

Current stance for advisory backends:
- replaceable backend boundary
- still in-repo while contracts stabilize
- one selected backend/model is enough for the first version
- backend versioning is separate from core artifact policy versions
- replaceable is a boundary property, not a reason to build a framework
