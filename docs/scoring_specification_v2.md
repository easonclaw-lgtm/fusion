**Scoring Specification**

Workload offering score and contextual live routing score - v2

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr class="header">
<th><strong>Current direction<br />
</strong>Freeze current NVMOD to minimal maintenance, extract the new
system layer by layer, validate each layer independently, and only
reconnect the layers into a thin CLI once the contracts are stable.</th>
</tr>
</thead>
<tbody>
</tbody>
</table>

**Build order:** Registry / discovery -\> Evaluation / scoring -\>
Runtime telemetry -\> Promotion policy -\> Routing engine -\> OpenClaw
runtime integration -\> Thin CLI

# 1. Purpose

This document defines the two scoring functions in the new system: one
slow-changing baseline score and one fast-changing routing score.

# 2. Scoring functions

| **Function**                  | **Inputs**                                                                   | **Change frequency** | **Primary use**                   |
|-------------------------------|------------------------------------------------------------------------------|----------------------|-----------------------------------|
| Workload Offering Score       | Discovery + evaluation + policy weights                                      | Slow-changing        | Baseline ranking and promotion    |
| Contextual Live Routing Score | Workload Offering Score + runtime telemetry + runtime context + agent policy | Fast-changing        | Live routing and switch decisions |

# 3. Workload Offering Score

- **Scope.** A provider-model offering evaluated for one workload
  profile.

- **Inputs.** Normalized capability features, confidence, provider
  throughput profile, and compatibility prior.

- **Excludes.** No live latency, no current outage state, and no
  session-specific preferences.

### Suggested representation:

workload_offering_score = f(capability, confidence, provider_profile,
compatibility_prior, workload_weights)

# 4. Provider rate limit treatment

- **Structural limits belong here.** Slow-changing provider constraints
  such as free-tier RPM/TPM ceilings, burst restrictions, or low
  concurrency caps are part of the baseline provider throughput profile.

- **Transient throttling does not.** Temporary saturation, queue spikes,
  or incident-driven rate limits belong in Runtime Telemetry and affect
  only the live score.

# 5. Contextual Live Routing Score

- **Scope.** An offering evaluated inside a specific RuntimeContext and
  AgentPolicy.

- **Inputs.** Workload Offering Score, fresh telemetry,
  orchestrator/version facts, compatibility state, session constraints,
  and user preferences.

- **Use.** This is the score returned by live recommendation, set-agent
  recommendation, and switch decisions.

### Suggested representation:

contextual_live_routing_score = g(workload_offering_score, telemetry,
runtime_context, agent_policy)

# 6. Freshness policy

| **Freshness class** | **Age**       | **Routing treatment**                                                  |
|---------------------|---------------|------------------------------------------------------------------------|
| Fresh               | 0-15 minutes  | Full telemetry weight                                                  |
| Warm                | 15-60 minutes | Small decay applied                                                    |
| Stale               | 1-6 hours     | Significant decay; can still be used if no fresher peers exist         |
| Expired             | \> 6 hours    | Not eligible for live routing unless explicit fallback mode is entered |

# 7. Required outputs

- Score value

- Policy version

- Evidence snapshot ID

- Freshness class

- Reason codes

- Confidence

- Legal routing pool
