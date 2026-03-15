import { roundScore } from "./normalize.js";
import { BASELINE_SCORE_POLICY_VERSION, DEFAULT_WORKLOAD_PROFILES } from "./workload_profiles.js";
import type { EvaluationArtifact, ScoreArtifact, WorkloadProfile, WorkloadOfferingScore } from "./types.js";

export function computeWorkloadOfferingScores(params: {
  generatedAt: string;
  evaluation: EvaluationArtifact;
  workloadProfiles?: WorkloadProfile[];
}): ScoreArtifact {
  const workloadProfiles = params.workloadProfiles ?? DEFAULT_WORKLOAD_PROFILES;

  const scores = params.evaluation.evaluations.flatMap((evaluation) =>
    workloadProfiles.flatMap<WorkloadOfferingScore>((profile) => {
      const capability = evaluation.capability_features[profile.capability_dimension];
      if (capability == null) {
        return [];
      }
      const breakdown = {
        capability: roundScore(capability * profile.weights.capability),
        confidence: roundScore(evaluation.confidence * profile.weights.confidence),
        provider_throughput: roundScore(
          evaluation.provider_throughput_profile.normalized_score * profile.weights.provider_throughput,
        ),
        compatibility_prior: roundScore(evaluation.compatibility_prior * profile.weights.compatibility_prior),
      };
      return {
        offering_id: evaluation.offering_id,
        provider_id: evaluation.provider_id,
        model_id: evaluation.model_id,
        workload_id: profile.id,
        score: roundScore(
          breakdown.capability
          + breakdown.confidence
          + breakdown.provider_throughput
          + breakdown.compatibility_prior,
        ),
        breakdown,
        policy_version: BASELINE_SCORE_POLICY_VERSION,
          evidence_snapshot_id: params.evaluation.generated_at,
      };
    }),
  ).sort((a, b) => {
    if (a.offering_id !== b.offering_id) {
      return a.offering_id.localeCompare(b.offering_id);
    }
    return a.workload_id.localeCompare(b.workload_id);
  });

  return {
    generated_at: params.generatedAt,
    policy_version: BASELINE_SCORE_POLICY_VERSION,
    evaluation_generated_at: params.evaluation.generated_at,
    workload_profiles: workloadProfiles,
    scores,
  };
}
