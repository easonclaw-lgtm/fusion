import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { CapabilityProfile } from "../../core/capability_profile.js";

const HERE = dirname(fileURLToPath(import.meta.url));

const OPENCLAW_MODEL_APIS = [
  "openai-completions",
  "openai-responses",
  "openai-codex-responses",
  "anthropic-messages",
  "google-generative-ai",
  "github-copilot",
  "bedrock-converse-stream",
  "ollama"
] as const;

const OpenClawCompatSchema = z.object({
  supportsStore: z.boolean().optional(),
  supportsDeveloperRole: z.boolean().optional(),
  supportsReasoningEffort: z.boolean().optional(),
  supportsUsageInStreaming: z.boolean().optional(),
  supportsTools: z.boolean().optional(),
  supportsStrictMode: z.boolean().optional(),
  maxTokensField: z.enum(["max_completion_tokens", "max_tokens"]).optional(),
  thinkingFormat: z.enum(["openai", "zai", "qwen"]).optional(),
  requiresToolResultName: z.boolean().optional(),
  requiresAssistantAfterToolResult: z.boolean().optional(),
  requiresThinkingAsText: z.boolean().optional(),
  requiresMistralToolIds: z.boolean().optional(),
  requiresOpenAiAnthropicToolPayload: z.boolean().optional()
}).strict().optional();

const OpenClawModelDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  api: z.enum(OPENCLAW_MODEL_APIS).optional(),
  reasoning: z.boolean().optional(),
  input: z.array(z.enum(["text", "image"])).optional(),
  cost: z.object({
    input: z.number().optional(),
    output: z.number().optional(),
    cacheRead: z.number().optional(),
    cacheWrite: z.number().optional()
  }).strict().optional(),
  contextWindow: z.number().positive().optional(),
  maxTokens: z.number().positive().optional(),
  headers: z.record(z.string()).optional(),
  compat: OpenClawCompatSchema
}).strict();

const OpenClawProviderSchema = z.object({
  baseUrl: z.string().min(1),
  apiKey: z.union([
    z.string(),
    z.object({
      source: z.enum(["env", "file", "exec"]),
      provider: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
      id: z.string().min(1)
    }).strict()
  ]).optional(),
  auth: z.enum(["api-key", "aws-sdk", "oauth", "token"]).optional(),
  api: z.enum(OPENCLAW_MODEL_APIS).optional(),
  injectNumCtxForOpenAICompat: z.boolean().optional(),
  headers: z.record(z.union([
    z.string(),
    z.object({
      source: z.enum(["env", "file", "exec"]),
      provider: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
      id: z.string().min(1)
    }).strict()
  ])).optional(),
  authHeader: z.boolean().optional(),
  models: z.array(OpenClawModelDefinitionSchema)
}).strict();

export type OpenClawModelDefinition = z.infer<typeof OpenClawModelDefinitionSchema>;
export type OpenClawProviderConfig = z.infer<typeof OpenClawProviderSchema>;

export const OPENCLAW_PROVIDER_DEFAULTS = {
  defaultContextWindow: 131072,
  defaultMaxTokens: 8192,
  providerApi: "openai-completions" as const,
  anthropicProviderApi: "anthropic-messages" as const,
  defaultCost: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0
  }
};

export function loadOpenClawSchemaJson(): unknown {
  return JSON.parse(readFileSync(resolve(HERE, "schema.json"), "utf8"));
}

export function resolveOpenClawInput(profile: CapabilityProfile): Array<"text" | "image"> {
  if (profile.input_type === "multimodal" || profile.input_type === "vision") {
    return ["text", "image"];
  }
  if (profile.input_type === "audio") {
    throw new Error(
      `OpenClaw model schema only allows input values "text" and "image"; refusing to render audio-only profile ${profile.nvidia_id}.`
    );
  }
  return ["text"];
}

function resolveCompat(profile: CapabilityProfile) {
  const compat: Record<string, boolean | string> = {};
  if (profile.supports_tools) {
    compat.supportsTools = true;
  }
  if (profile.reasoning) {
    compat.supportsReasoningEffort = true;
  }
  for (const quirk of profile.parser_quirks) {
    if (quirk === "json-string-arguments") {
      compat.supportsStrictMode = false;
    }
    if (quirk === "deepseek-extra-fields") {
      compat.supportsDeveloperRole = false;
    }
    if (quirk === "gemini-function-call") {
      compat.supportsUsageInStreaming = false;
    }
  }
  return Object.keys(compat).length > 0 ? compat : undefined;
}

export function renderOpenClawModel(profile: CapabilityProfile): OpenClawModelDefinition {
  const input = resolveOpenClawInput(profile);
  const modelId = profile.api_model_id ?? profile.nvidia_id;
  const contextWindow = profile.context_window > 0
    ? profile.context_window
    : OPENCLAW_PROVIDER_DEFAULTS.defaultContextWindow;
  const unclampedMaxTokens = profile.max_output_tokens > 0
    ? profile.max_output_tokens
    : Math.min(OPENCLAW_PROVIDER_DEFAULTS.defaultMaxTokens, contextWindow);
  const maxTokens = Math.min(unclampedMaxTokens, contextWindow);

  return OpenClawModelDefinitionSchema.parse({
    id: modelId,
    name: profile.name,
    api: OPENCLAW_PROVIDER_DEFAULTS.providerApi,
    reasoning: profile.reasoning,
    input,
    cost: OPENCLAW_PROVIDER_DEFAULTS.defaultCost,
    contextWindow,
    maxTokens,
    compat: resolveCompat(profile)
  });
}

export function renderOpenClawProvider(params: {
  profiles: CapabilityProfile[];
  apiKeyRef?: string | { source: "env" | "file" | "exec"; provider: string; id: string };
  baseUrl?: string;
  providerId?: string;
}): OpenClawProviderConfig {
  const profiles = params.profiles.map(renderOpenClawModel);
  return OpenClawProviderSchema.parse({
    baseUrl: params.baseUrl ?? "https://integrate.api.nvidia.com/v1",
    apiKey: params.apiKeyRef,
    api: OPENCLAW_PROVIDER_DEFAULTS.providerApi,
    auth: "api-key",
    models: profiles
  });
}

export function validateOpenClawProviderConfig(config: unknown): OpenClawProviderConfig {
  return OpenClawProviderSchema.parse(config);
}

export function validateOpenClawModelDefinition(config: unknown): OpenClawModelDefinition {
  return OpenClawModelDefinitionSchema.parse(config);
}
