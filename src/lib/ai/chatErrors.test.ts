import { describe, expect, it } from "vitest";
import {
  buildUnexpectedErrorResponse,
  buildUpstreamErrorResponse,
  createErrorReferenceId,
} from "./chatErrors";

describe("chatErrors", () => {
  it("generates a short TH-prefixed reference ID", () => {
    expect(createErrorReferenceId()).toMatch(/^TH-[A-Z0-9]{8}$/);
  });

  it("hides raw model names and upstream error strings in production for 404/config errors", () => {
    const res = buildUpstreamErrorResponse({
      upstreamStatus: 404,
      rawMessage:
        "models/gemini-2.6-flash is not found for API version v1main. Call ModelService.ListModels.",
      model: "gemini-2.6-flash",
      isProduction: true,
      referenceId: "TH-1234ABCD",
    });

    expect(res.status).toBe(503);
    expect(res.body.code).toBe("AI_SERVICE_UNAVAILABLE");
    expect(res.body.referenceId).toBe("TH-1234ABCD");
    expect(res.body.error).toBe(
      "Code generation is temporarily unavailable. Please try again shortly. (Ref: TH-1234ABCD)",
    );
    expect(res.body.error).not.toContain("gemini");
    expect(res.body.error).not.toContain("v1main");
    expect(res.body.error).not.toContain("ListModels");
  });

  it("maps 429 rate limits cleanly in production", () => {
    const res = buildUpstreamErrorResponse({
      upstreamStatus: 429,
      rawMessage: "Quota exceeded for quota metric",
      model: "gemini-4-hydrogen",
      isProduction: true,
      referenceId: "TH-RATE0001",
    });

    expect(res.status).toBe(429);
    expect(res.body.code).toBe("UPSTREAM_RATE_LIMIT");
    expect(res.body.error).toBe(
      "High demand right now. Please wait a moment and try again. (Ref: TH-RATE0001)",
    );
  });

  it("keeps raw model details in local development for fast debugging", () => {
    const res = buildUpstreamErrorResponse({
      upstreamStatus: 404,
      rawMessage: "models/gemini-2.6-flash is not found",
      model: "gemini-2.6-flash",
      isProduction: false,
      referenceId: "TH-DEV00001",
    });

    expect(res.body.error).toContain("gemini-2.6-flash");
    expect(res.body.error).toContain("TH-DEV00001");
  });

  it("sanitizes unexpected timeouts and crashes in production", () => {
    const timeoutRes = buildUnexpectedErrorResponse({
      rawMessage: "AI provider timed out after 60s (model: gemini-4-hydrogen)",
      isProduction: true,
      referenceId: "TH-TIME0001",
    });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.error).not.toContain("gemini");
    expect(timeoutRes.body.error).toContain("Ref: TH-TIME0001");

    const crashRes = buildUnexpectedErrorResponse({
      rawMessage: "TypeError: fetch failed ECONNRESET 10.0.0.1",
      isProduction: true,
      referenceId: "TH-ERR00001",
    });
    expect(crashRes.status).toBe(500);
    expect(crashRes.body.error).not.toContain("10.0.0.1");
    expect(crashRes.body.error).toContain("Ref: TH-ERR00001");
  });
});
