import { describe, expect, it } from "vitest";
import { requiresFullPageIsolation, sanitizeNextPath } from "./redirect";

describe("auth redirect helpers", () => {
  it("allows safe relative paths and rejects open redirects", () => {
    expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/builder?prompt=hello")).toBe("/builder?prompt=hello");
    expect(sanitizeNextPath("https://evil.com")).toBeUndefined();
    expect(sanitizeNextPath("//evil.com")).toBeUndefined();
    expect(sanitizeNextPath("/\\evil.com")).toBeUndefined();
    expect(sanitizeNextPath("")).toBeUndefined();
  });

  it("detects routes requiring COOP/COEP full-page isolation", () => {
    expect(requiresFullPageIsolation("/builder")).toBe(true);
    expect(requiresFullPageIsolation("/builder?prompt=hello")).toBe(true);
    expect(requiresFullPageIsolation("/preview?id=123")).toBe(true);
    expect(requiresFullPageIsolation("/dashboard")).toBe(false);
  });
});
