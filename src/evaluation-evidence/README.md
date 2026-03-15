# Evaluation Evidence / Producer Module

This module owns the Fusion-side upstream Evaluation boundary:

- source-specific Evaluation evidence adapters
- the Fusion Evaluation evidence producer

It exists upstream of:

- `fusion.evaluation_input.v1`
- `evaluation build`

## Responsibilities

- build source-specific NVIDIA model-card evidence artifacts
- build source-specific Artificial Analysis evidence artifacts
- build source-specific semantic / artificial-analysis evidence artifacts
- combine approved evidence into `fusion.evaluation_input.v1`
- omit unsupported rows rather than fabricate missing Evaluation semantics

The NVIDIA evidence path now captures:

- discovery/catalog metadata
- per-model page title and meta description
- normalized page phrases such as `coding`, `reasoning`, `multimodal`,
  `agent_ready`, `math`, `text_only`, and `multilingual` when explicitly
  present
- page-level provenance such as fetch status, canonical URL, and snippets used
  for extraction

## Non-responsibilities

- canonical Evaluation persistence
- score computation
- telemetry generation
- promotion or routing
- runtime mutation
- generic plugin/framework behavior

## Current v1 sources

- NVIDIA model-card evidence
- Artificial Analysis evidence
- semantic / artificial-analysis evidence

The current preferred producer path requires both of these evidence artifacts
for a row to be eligible:

- NVIDIA model-card evidence
- Artificial Analysis evidence

The preferred real semantic-analysis path is now:

1. `evaluation-evidence-nvidia build`
2. `evaluation-evidence-aa build`
3. `evaluation-producer build`

The Artificial Analysis evidence path now captures:

- structured comparative metrics from the Artificial Analysis LLM data API
- explicit benchmark-family coverage signals such as Intelligence, Coding,
  Agentic, Long Context, and Multilingual where available
- public model-page factual supplements such as modality support, context
  window, and provider-count facts when explicitly present
- page/API provenance per mapped offering

`evaluation-evidence-semantic build --input-file <path>` remains valid for
explicit manual or fixture input, but it is no longer the only way to produce
supplemental Evaluation evidence.

The enriched NVIDIA evidence artifact is still source-specific evidence only.
Page phrases and support hints must not be treated as final Evaluation truth by
themselves.

The Artificial Analysis evidence artifact is also source-specific evidence
only. It must not be treated as direct canonical Evaluation output or as final
`confidence` / `compatibility_prior` authority by itself.

The Evaluation producer now owns final row emission from cross-source evidence:

- AA provides the numeric capability signals used for `capability_features`
- NVIDIA provides provider-native corroboration and compatibility facts
- the producer derives final `confidence` and `compatibility_prior` from
  explicit coverage and corroboration rules
- rows may now be partial when at least one workload dimension has explicit
  numeric evidence plus honest `confidence` and `compatibility_prior`
- unsupported workload dimensions remain absent and unknown
- rows remain omitted when either source is missing, no workload dimensions are
  supported, or the producer cannot derive row-level semantics honestly
