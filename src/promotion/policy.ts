import type { PromotionAllowedAction, PromotionPool } from "./types.js";

export const PROMOTION_POLICY_VERSION = "promotion-v1";

export const PROMOTION_THRESHOLDS = {
  active: {
    minBestWorkloadScore: 0.8,
    minAverageWorkloadScore: 0.7,
    minSuccessRate: 0.95,
    maxTimeoutRate: 0.05,
  },
  backup: {
    minBestWorkloadScore: 0.65,
    minAverageWorkloadScore: 0.55,
    minSuccessRate: 0.8,
    maxTimeoutRate: 0.2,
  },
  quarantine: {
    minBestWorkloadScore: 0.4,
    minAverageWorkloadScore: 0.35,
    minSuccessRate: 0.5,
    maxTimeoutRate: 0.5,
  },
} as const;

export function allowedActionsForPool(pool: PromotionPool): PromotionAllowedAction[] {
  switch (pool) {
    case "active":
      return ["set", "set-agent", "switch"];
    case "backup":
      return ["set-agent", "switch"];
    case "candidate":
    case "quarantine":
      return [];
  }
}
