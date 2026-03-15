# Telemetry Producer Specification v1

## Purpose

This document defines the first Fusion-owned Telemetry producer path that emits:

- `fusion.telemetry_input.v1`

## Current scope

- one built-in `single_prompt_chat_completion` probe kind
- NVIDIA provider offerings only
- local/manual operator execution

## Responsibilities

- read canonical Registry offerings
- probe selected offerings directly
- record explicit:
  - `success`
  - `timeout`
  - `latency_ms`
- emit `outputs/fusion.telemetry_input.latest.json`

## Declared failure mapping

`error_class` is currently recorded only from explicit conditions:

- `timeout`
  - probe aborted by the configured timeout
- `auth`
  - HTTP 401 or 403
- `not_found`
  - HTTP 404
- `rate_limit`
  - HTTP 429
- `server_http`
  - HTTP 5xx
- `client_http`
  - other HTTP 4xx
- `network`
  - explicit fetch/network error
- `invalid_response`
  - HTTP 2xx response that fails JSON parsing

## Non-goals

- generalized benchmarking framework behavior
- import of external benchmark JSON as production truth
- guessed timeout or guessed failure classification
