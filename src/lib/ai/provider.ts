/**
 * Server-side AI provider configuration.
 * Supports standalone keys: GEMINI_API_KEY, OPENROUTER_API_KEY, OPENAI_API_KEY,
 * or custom AI_API_KEY + AI_BASE_URL.
 */

export interface AiProviderConfig {
  apiKey: string;
  endpoint: string;
  provider: "gemini" | "openrouter" | "openai" | "custom";
  resolveModel: (defaultModel: string, role: "strong" | "fast" | "classifier") => string;
}

function stripProviderPrefix(model: string): string {
  const slash = model.indexOf("/");
  return slash === -1 ? model : model.slice(slash + 1);
}

function envOverride(role: "strong" | "fast" | "classifier"): string | undefined {
  if (role === "strong") return process.env.AI_STRONG_MODEL?.trim() || undefined;
  if (role === "fast") return process.env.AI_FAST_MODEL?.trim() || undefined;
  return process.env.AI_CLASSIFIER_MODEL?.trim() || undefined;
}

function normalizeCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, "");
  return clean.endsWith("/chat/completions") ? clean : `${clean}/chat/completions`;
}

export function resolveAiProviderConfig(): AiProviderConfig | null {
  const customKey = process.env.AI_API_KEY?.trim();
  const customBase = process.env.AI_BASE_URL?.trim();
  if (customKey) {
    const base = customBase || "https://api.openai.com/v1";
    return {
      apiKey: customKey,
      endpoint: normalizeCompletionsUrl(base),
      provider: "custom",
      resolveModel: (defaultModel, role) => envOverride(role) ?? defaultModel,
    };
  }

  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (geminiKey) {
    return {
      apiKey: geminiKey,
      endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      provider: "gemini",
      resolveModel: (defaultModel, role) =>
        envOverride(role) ?? stripProviderPrefix(defaultModel),
    };
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openrouterKey) {
    return {
      apiKey: openrouterKey,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      provider: "openrouter",
      resolveModel: (defaultModel, role) => envOverride(role) ?? defaultModel,
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const defaults = {
      strong: "gpt-4.1",
      fast: "gpt-4.1-mini",
      classifier: "gpt-4.1-nano",
    } as const;
    return {
      apiKey: openaiKey,
      endpoint: "https://api.openai.com/v1/chat/completions",
      provider: "openai",
      resolveModel: (_defaultModel, role) => envOverride(role) ?? defaults[role],
    };
  }

  return null;
}
