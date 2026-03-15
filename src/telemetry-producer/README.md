# Telemetry Producer Module

This module owns the first Fusion-side Telemetry producer path.

It produces:

- `outputs/fusion.telemetry_input.latest.json`

from live Fusion-owned probe observations over canonical Registry offerings.

## Responsibilities

- run a narrow built-in probe suite over selected Registry offerings
- record explicit success / timeout / failure truth
- emit `fusion.telemetry_input.v1`

## Non-responsibilities

- telemetry rollup computation
- promotion or routing
- generalized benchmarking framework behavior
- external benchmark JSON import

## Current probe shape

Current v1 probe behavior is intentionally narrow:

- one built-in `single_prompt_chat_completion` probe kind
- NVIDIA provider offerings only
- explicit HTTP/error-to-`error_class` mapping
- explicit timeout via `AbortController`
