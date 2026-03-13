import { describe, expect, it } from "vitest";
import {
  createGeminiAiDiscoveryAdvisoryBackend,
  parseGeminiDiscoveryAdvisoryResponseText,
} from "../src/ai-discovery-advisory/index.js";

function withGeminiKey<T>(value: string | undefined, run: () => T): T {
  const previous = process.env.GEMINI_API_KEY;
  if (value === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = value;
  }
  try {
    return run();
  } finally {
    if (previous === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = previous;
    }
  }
}

describe("ai-discovery-advisory gemini backend", () => {
  it("requires GEMINI_API_KEY for the opt-in live backend", () => {
    expect(() => withGeminiKey(undefined, () => createGeminiAiDiscoveryAdvisoryBackend())).toThrow(
      "GEMINI_API_KEY is required for --backend gemini.",
    );
  });

  it("parses valid Gemini advisory JSON deterministically", () => {
    const parsed = parseGeminiDiscoveryAdvisoryResponseText(JSON.stringify({
      recommended_input_type: "audio",
      recommended_modalities: ["audio", "audio"],
      task_family_hint: "speech_to_text",
      explanation: "Looks like speech recognition.",
      confidence: 0.81234,
      uncertainty_flags: ["missing_card_metadata"],
    }));

    expect(parsed).toEqual({
      recommended_input_type: "audio",
      recommended_modalities: ["audio"],
      task_family_hint: "speech_to_text",
      explanation: "Looks like speech recognition.",
      confidence: 0.812,
      uncertainty_flags: ["missing_card_metadata"],
    });
  });

  it("rejects malformed Gemini advisory JSON safely", () => {
    expect(() => parseGeminiDiscoveryAdvisoryResponseText("{bad-json")).toThrow(
      "Gemini advisory JSON parse failed:",
    );
  });

  it("rejects structurally invalid Gemini advisory JSON safely", () => {
    expect(() => parseGeminiDiscoveryAdvisoryResponseText(JSON.stringify({
      recommended_input_type: "audio",
      recommended_modalities: "audio",
      task_family_hint: "speech_to_text",
      explanation: "Looks like speech recognition.",
      confidence: 0.8,
      uncertainty_flags: [],
    }))).toThrow("recommended_modalities must be an array of strings.");
  });
});
