import { afterEach, describe, expect, it } from "vitest";
import { resolveAiProviderConfig } from "./provider";

const KEYS = [
  "AI_API_KEY",
  "AI_BASE_URL",
  "AI_STRONG_MODEL",
  "AI_FAST_MODEL",
  "AI_CLASSIFIER_MODEL",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
] as const;

const saved: Record<string, string | undefined> = {};
for (const key of KEYS) saved[key] = process.env[key];

function clearKeys() {
  for (const key of KEYS) delete process.env[key];
}

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("resolveAiProviderConfig", () => {
  it("returns null when no AI provider key is configured", () => {
    clearKeys();
    expect(resolveAiProviderConfig()).toBeNull();
  });

  it("supports direct Gemini API keys and strips the google/ prefix", () => {
    clearKeys();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    const config = resolveAiProviderConfig();
    expect(config?.provider).toBe("gemini");
    expect(config?.endpoint).toContain("generativelanguage.googleapis.com");
    expect(config?.resolveModel("google/gemini-4-argon", "strong")).toBe("gemini-4-argon");
  });

  it("supports OpenRouter and custom OpenAI-compatible endpoints", () => {
    clearKeys();
    process.env.OPENROUTER_API_KEY = "test-or-key";
    const orConfig = resolveAiProviderConfig();
    expect(orConfig?.provider).toBe("openrouter");
    expect(orConfig?.resolveModel("google/gemini-4-argon", "strong")).toBe("google/gemini-4-argon");

    process.env.AI_API_KEY = "test-custom-key";
    process.env.AI_BASE_URL = "https://example.com/v1";
    process.env.AI_STRONG_MODEL = "custom-model";
    const customConfig = resolveAiProviderConfig();
    expect(customConfig?.provider).toBe("custom");
    expect(customConfig?.endpoint).toBe("https://example.com/v1/chat/completions");
    expect(customConfig?.resolveModel("google/gemini-4-argon", "strong")).toBe("custom-model");
  });
});
