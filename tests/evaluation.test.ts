import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildRegistryArtifact, type RegistryArtifact } from "../src/registry/index.js";
import {
  BASELINE_SCORE_POLICY_VERSION,
  buildEvaluationArtifact,
  computeWorkloadOfferingScores,
  writeEvaluationArtifact,
  writeScoreArtifact,
  type EvaluationInputRecord,
} from "../src/evaluation/index.js";

function makeRegistry(): RegistryArtifact {
  return buildRegistryArtifact({
    generatedAt: "2026-03-12T09:00:00Z",
    records: [
      {
        source_id: "catalog:nvidia:deepseek-r1",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "deepseek-r1",
      },
      {
        source_id: "catalog:nvidia:qwen3.5",
        source_type: "catalog",
        provider_id: "nvidia",
        model_id: "qwen3.5",
      },
    ],
  });
}

function withProjectRoot<T>(projectRoot: string, run: () => Promise<T>): Promise<T> {
  const previousRoot = process.env.NVMOD_PROJECT_ROOT;
  process.env.NVMOD_PROJECT_ROOT = projectRoot;
  return run().finally(() => {
    if (previousRoot === undefined) {
      delete process.env.NVMOD_PROJECT_ROOT;
    } else {
      process.env.NVMOD_PROJECT_ROOT = previousRoot;
    }
  });
}

function makeCapabilityFeatures(params: {
  general: number;
  coding: number;
  agentic_tools: number;
  math_reasoning: number;
  multilingual: number;
  long_context: number;
}) {
  return params;
}

describe("evaluation", () => {
  it("builds an empty evaluation artifact from no records", () => {
    const artifact = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [],
    });

    expect(artifact.evaluations).toEqual([]);
  });

  it("builds the same evaluation artifact regardless of input order", () => {
    const registry = makeRegistry();
    const records: EvaluationInputRecord[] = [
      {
        offering_id: "nvidia::nvidia/qwen3.5",
        capability_features: {
          general: 81,
          coding: 79,
          agentic_tools: 72,
          math_reasoning: 74,
          multilingual: 78,
          long_context: 70,
        },
        confidence: 86,
        provider_throughput_profile: { rpm_ceiling: 600, concurrency_ceiling: 20 },
        compatibility_prior: 88,
      },
      {
        offering_id: "nvidia::nvidia/deepseek-r1",
        capability_features: {
          general: 83,
          coding: 82,
          agentic_tools: 76,
          math_reasoning: 84,
          multilingual: 72,
          long_context: 68,
        },
        confidence: 92,
        provider_throughput_profile: { rpm_ceiling: 500, concurrency_ceiling: 15 },
        compatibility_prior: 91,
      },
    ];

    const forward = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry,
      records,
    });
    const reversed = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry,
      records: [...records].reverse(),
    });

    expect(reversed).toEqual(forward);
  });

  it("rejects duplicate offering ids", () => {
    expect(() =>
      buildEvaluationArtifact({
        generatedAt: "2026-03-12T09:10:00Z",
        registry: makeRegistry(),
        records: [
          {
            offering_id: "nvidia::nvidia/deepseek-r1",
            capability_features: {
              general: 80,
              coding: 80,
              agentic_tools: 80,
              math_reasoning: 80,
              multilingual: 80,
              long_context: 80,
            },
            confidence: 80,
            provider_throughput_profile: {},
            compatibility_prior: 80,
          },
          {
            offering_id: "nvidia::nvidia/deepseek-r1",
            capability_features: {
              general: 90,
              coding: 90,
              agentic_tools: 90,
              math_reasoning: 90,
              multilingual: 90,
              long_context: 90,
            },
            confidence: 90,
            provider_throughput_profile: {},
            compatibility_prior: 90,
          },
        ],
      }),
    ).toThrow(/Duplicate offering_id/);
  });

  it("rejects unknown offering ids", () => {
    expect(() =>
      buildEvaluationArtifact({
        generatedAt: "2026-03-12T09:10:00Z",
        registry: makeRegistry(),
        records: [
          {
            offering_id: "unknown::missing/model",
            capability_features: {
              general: 80,
              coding: 80,
              agentic_tools: 80,
              math_reasoning: 80,
              multilingual: 80,
              long_context: 80,
            },
            confidence: 80,
            provider_throughput_profile: {},
            compatibility_prior: 80,
          },
        ],
      }),
    ).toThrow(/Unknown offering_id/);
  });

  it("normalizes capability, confidence, throughput, and compatibility deterministically", () => {
    const artifact = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: {
            general: 80,
            coding: 70,
            agentic_tools: 60,
            math_reasoning: 90,
            multilingual: 50,
            long_context: 40,
          },
          confidence: 85,
          provider_throughput_profile: {
            rpm_ceiling: 600,
            tpm_ceiling: 500_000,
            concurrency_ceiling: 25,
            burst_score: 80,
          },
          compatibility_prior: 95,
          evidence: {
            source_ids: ["b", "a", "a"],
            benchmark_families: ["gpqa", "aime", "gpqa"],
          },
        },
      ],
    });

    expect(artifact.evaluations[0]).toEqual({
      offering_id: "nvidia::nvidia/deepseek-r1",
      provider_id: "nvidia",
      model_id: "nvidia/deepseek-r1",
      capability_features: {
        general: 0.8,
        coding: 0.7,
        agentic_tools: 0.6,
        math_reasoning: 0.9,
        multilingual: 0.5,
        long_context: 0.4,
      },
      workload_coverage: {
        supported_workload_ids: [
          "general",
          "coding",
          "agentic_tools",
          "math_reasoning",
          "multilingual",
          "long_context",
        ],
        unknown_workload_ids: [],
      },
      confidence: 0.85,
      provider_throughput_profile: {
        rpm_ceiling: 600,
        tpm_ceiling: 500000,
        concurrency_ceiling: 25,
        burst_score: 0.8,
        normalized_score: 0.5375,
      },
      compatibility_prior: 0.95,
      evidence: {
        source_ids: ["a", "b"],
        benchmark_families: ["aime", "gpqa"],
      },
    });
  });

  it("uses a neutral throughput score and empty evidence arrays when optional fields are omitted", () => {
    const artifact = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: makeCapabilityFeatures({
            general: 80,
            coding: 70,
            agentic_tools: 60,
            math_reasoning: 90,
            multilingual: 50,
            long_context: 40,
          }),
          confidence: 85,
          provider_throughput_profile: {},
          compatibility_prior: 95,
        },
      ],
    });

    expect(artifact.evaluations[0]?.provider_throughput_profile).toEqual({
      rpm_ceiling: null,
      tpm_ceiling: null,
      concurrency_ceiling: null,
      burst_score: null,
      normalized_score: 0.5,
    });
    expect(artifact.evaluations[0]?.evidence).toEqual({
      source_ids: [],
      benchmark_families: [],
    });
    expect(artifact.evaluations[0]?.workload_coverage).toEqual({
      supported_workload_ids: [
        "general",
        "coding",
        "agentic_tools",
        "math_reasoning",
        "multilingual",
        "long_context",
      ],
      unknown_workload_ids: [],
    });
  });

  it("records supported and unknown workloads for partial rows", () => {
    const artifact = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: {
            general: 80,
            coding: 70,
          },
          confidence: 85,
          provider_throughput_profile: {},
          compatibility_prior: 95,
        },
      ],
    });

    expect(artifact.evaluations[0]?.workload_coverage).toEqual({
      supported_workload_ids: ["general", "coding"],
      unknown_workload_ids: ["agentic_tools", "math_reasoning", "multilingual", "long_context"],
    });
  });

  it("rejects invalid normalized inputs", () => {
    expect(() =>
      buildEvaluationArtifact({
        generatedAt: "2026-03-12T09:10:00Z",
        registry: makeRegistry(),
        records: [
          {
            offering_id: "nvidia::nvidia/deepseek-r1",
            capability_features: {
              general: 101,
              coding: 80,
              agentic_tools: 80,
              math_reasoning: 80,
              multilingual: 80,
              long_context: 80,
            },
            confidence: 80,
            provider_throughput_profile: {},
            compatibility_prior: 80,
          },
        ],
      }),
    ).toThrow(/capability_features.general/);
  });

  it("rejects evaluation rows with no supported capability dimensions", () => {
    expect(() =>
      buildEvaluationArtifact({
        generatedAt: "2026-03-12T09:10:00Z",
        registry: makeRegistry(),
        records: [
          {
            offering_id: "nvidia::nvidia/deepseek-r1",
            capability_features: {},
            confidence: 80,
            provider_throughput_profile: {},
            compatibility_prior: 80,
          },
        ],
      }),
    ).toThrow(/At least one capability_features/);
  });

  it("computes deterministic workload offering scores", () => {
    const evaluation = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: {
            general: 80,
            coding: 70,
            agentic_tools: 60,
            math_reasoning: 90,
            multilingual: 50,
            long_context: 40,
          },
          confidence: 85,
          provider_throughput_profile: {
            rpm_ceiling: 600,
            tpm_ceiling: 500_000,
            concurrency_ceiling: 25,
            burst_score: 80,
          },
          compatibility_prior: 95,
        },
      ],
    });

    const scores = computeWorkloadOfferingScores({
      generatedAt: "2026-03-12T09:20:00Z",
      evaluation,
    });

    expect(scores.policy_version).toBe(BASELINE_SCORE_POLICY_VERSION);
    expect(scores.scores.find((entry) => entry.workload_id === "general")).toEqual({
      offering_id: "nvidia::nvidia/deepseek-r1",
      provider_id: "nvidia",
      model_id: "nvidia/deepseek-r1",
      workload_id: "general",
      score: 0.790625,
      breakdown: {
        capability: 0.44,
        confidence: 0.1275,
        provider_throughput: 0.080625,
        compatibility_prior: 0.1425,
      },
      policy_version: BASELINE_SCORE_POLICY_VERSION,
      evidence_snapshot_id: "2026-03-12T09:10:00Z",
    });
    expect(scores.scores.find((entry) => entry.workload_id === "math_reasoning")?.score).toBe(0.86375);
  });

  it("produces one score per offering per workload with stable ordering regardless of evaluation order", () => {
    const registry = makeRegistry();
    const records: EvaluationInputRecord[] = [
      {
        offering_id: "nvidia::nvidia/qwen3.5",
        capability_features: makeCapabilityFeatures({
          general: 81,
          coding: 79,
          agentic_tools: 72,
          math_reasoning: 74,
          multilingual: 78,
          long_context: 70,
        }),
        confidence: 86,
        provider_throughput_profile: { rpm_ceiling: 600, concurrency_ceiling: 20 },
        compatibility_prior: 88,
      },
      {
        offering_id: "nvidia::nvidia/deepseek-r1",
        capability_features: makeCapabilityFeatures({
          general: 83,
          coding: 82,
          agentic_tools: 76,
          math_reasoning: 84,
          multilingual: 72,
          long_context: 68,
        }),
        confidence: 92,
        provider_throughput_profile: { rpm_ceiling: 500, concurrency_ceiling: 15 },
        compatibility_prior: 91,
      },
    ];

    const forwardEvaluation = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry,
      records,
    });
    const reversedEvaluation = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry,
      records: [...records].reverse(),
    });

    const forwardScores = computeWorkloadOfferingScores({
      generatedAt: "2026-03-12T09:20:00Z",
      evaluation: forwardEvaluation,
    });
    const reversedScores = computeWorkloadOfferingScores({
      generatedAt: "2026-03-12T09:20:00Z",
      evaluation: reversedEvaluation,
    });

    expect(reversedScores).toEqual(forwardScores);
    expect(forwardScores.scores.map((entry) => `${entry.offering_id}|${entry.workload_id}`)).toEqual([
      "nvidia::nvidia/deepseek-r1|agentic_tools",
      "nvidia::nvidia/deepseek-r1|coding",
      "nvidia::nvidia/deepseek-r1|general",
      "nvidia::nvidia/deepseek-r1|long_context",
      "nvidia::nvidia/deepseek-r1|math_reasoning",
      "nvidia::nvidia/deepseek-r1|multilingual",
      "nvidia::nvidia/qwen3.5|agentic_tools",
      "nvidia::nvidia/qwen3.5|coding",
      "nvidia::nvidia/qwen3.5|general",
      "nvidia::nvidia/qwen3.5|long_context",
      "nvidia::nvidia/qwen3.5|math_reasoning",
      "nvidia::nvidia/qwen3.5|multilingual",
    ]);
  });

  it("emits score rows only for supported workload dimensions and keeps the full workload profile set", () => {
    const evaluation = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: {
            general: 80,
            coding: 70,
            long_context: 40,
          },
          confidence: 85,
          provider_throughput_profile: {},
          compatibility_prior: 95,
        },
      ],
    });

    const scores = computeWorkloadOfferingScores({
      generatedAt: "2026-03-12T09:20:00Z",
      evaluation,
    });

    expect(scores.workload_profiles.map((profile) => profile.id)).toEqual([
      "general",
      "coding",
      "agentic_tools",
      "math_reasoning",
      "multilingual",
      "long_context",
    ]);
    expect(scores.scores.map((entry) => entry.workload_id)).toEqual([
      "coding",
      "general",
      "long_context",
    ]);
    expect(scores.scores.every((entry) => entry.policy_version === BASELINE_SCORE_POLICY_VERSION)).toBe(true);
  });

  it("writes evaluation and score artifacts to outputs", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "nvmod-next-evaluation-"));
    const evaluation = buildEvaluationArtifact({
      generatedAt: "2026-03-12T09:10:00Z",
      registry: makeRegistry(),
      records: [
        {
          offering_id: "nvidia::nvidia/deepseek-r1",
          capability_features: {
            general: 80,
            coding: 70,
            agentic_tools: 60,
            math_reasoning: 90,
            multilingual: 50,
            long_context: 40,
          },
          confidence: 85,
          provider_throughput_profile: {},
          compatibility_prior: 95,
        },
      ],
    });
    const scores = computeWorkloadOfferingScores({
      generatedAt: "2026-03-12T09:20:00Z",
      evaluation,
    });

    await withProjectRoot(projectRoot, async () => {
      const evaluationPath = await writeEvaluationArtifact(evaluation);
      const scorePath = await writeScoreArtifact(scores);
      const savedEvaluation = JSON.parse(await readFile(evaluationPath, "utf8")) as typeof evaluation;
      const savedScores = JSON.parse(await readFile(scorePath, "utf8")) as typeof scores;

      expect(evaluationPath).toBe(join(projectRoot, "outputs", "models.evaluation.latest.json"));
      expect(scorePath).toBe(join(projectRoot, "outputs", "models.scores.latest.json"));
      expect(savedEvaluation).toEqual(evaluation);
      expect(savedScores).toEqual(scores);
    });
  });
});
