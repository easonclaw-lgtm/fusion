import type { WorkloadProfile } from "./types.js";

export const BASELINE_SCORE_POLICY_VERSION = "baseline-v1";

export const DEFAULT_WORKLOAD_PROFILES: WorkloadProfile[] = [
  {
    id: "general",
    display_name: "General",
    capability_dimension: "general",
    weights: {
      capability: 0.55,
      confidence: 0.15,
      provider_throughput: 0.15,
      compatibility_prior: 0.15,
    },
  },
  {
    id: "coding",
    display_name: "Coding",
    capability_dimension: "coding",
    weights: {
      capability: 0.6,
      confidence: 0.15,
      provider_throughput: 0.1,
      compatibility_prior: 0.15,
    },
  },
  {
    id: "agentic_tools",
    display_name: "Agentic Tools",
    capability_dimension: "agentic_tools",
    weights: {
      capability: 0.45,
      confidence: 0.15,
      provider_throughput: 0.1,
      compatibility_prior: 0.3,
    },
  },
  {
    id: "math_reasoning",
    display_name: "Math Reasoning",
    capability_dimension: "math_reasoning",
    weights: {
      capability: 0.6,
      confidence: 0.15,
      provider_throughput: 0.1,
      compatibility_prior: 0.15,
    },
  },
  {
    id: "multilingual",
    display_name: "Multilingual",
    capability_dimension: "multilingual",
    weights: {
      capability: 0.6,
      confidence: 0.15,
      provider_throughput: 0.1,
      compatibility_prior: 0.15,
    },
  },
  {
    id: "long_context",
    display_name: "Long Context",
    capability_dimension: "long_context",
    weights: {
      capability: 0.65,
      confidence: 0.1,
      provider_throughput: 0.1,
      compatibility_prior: 0.15,
    },
  },
];

