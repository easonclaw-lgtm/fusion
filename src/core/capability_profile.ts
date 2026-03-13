import { z } from "zod";

export const CapabilityInputTypeSchema = z.enum(["text", "multimodal", "audio", "vision"]);
export const CapabilityScoreDimensionsSchema = z.object({
  general: z.number(),
  coding: z.number().optional(),
  agentic: z.number().optional(),
  math: z.number().optional()
});
export const CapabilityLanguageSupportSchema = z.object({
  language_codes: z.array(z.string().min(2)).default([]),
  language_count: z.number().int().positive().optional(),
  source: z.enum(["nvidia_card", "inferred"]).default("inferred")
});
export const CapabilityValueSourceSchema = z.object({
  context_window: z.enum(["explicit", "fallback"]),
  max_output_tokens: z.enum(["explicit", "fallback"])
});

export const CapabilityProfileSchema = z.object({
  name: z.string().min(1),
  nvidia_id: z.string().min(1),
  api_model_id: z.string().min(1).optional(),
  family: z.string().min(1),
  context_window: z.number().int().positive(),
  max_output_tokens: z.number().int().positive(),
  input_type: CapabilityInputTypeSchema,
  supports_tools: z.boolean(),
  reasoning: z.boolean(),
  parser_quirks: z.array(z.string()).default([]),
  ranking_score: z.number(),
  score_dimensions: CapabilityScoreDimensionsSchema.optional(),
  language_support: CapabilityLanguageSupportSchema.optional(),
  value_sources: CapabilityValueSourceSchema.optional(),
  latency_ms: z.number().nonnegative(),
  availability: z.boolean()
});

export type CapabilityProfile = z.infer<typeof CapabilityProfileSchema>;

export function normalizeCapabilityProfile(input: CapabilityProfile): CapabilityProfile {
  return CapabilityProfileSchema.parse(input);
}

export function computeOperationalScore(profile: CapabilityProfile): number {
  const availability = profile.availability ? 10_000 : 0;
  const latencyPenalty = Math.min(profile.latency_ms, 120_000) / 100;
  return availability + profile.ranking_score - latencyPenalty;
}
