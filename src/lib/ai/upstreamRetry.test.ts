import { describe, expect, it, vi } from "vitest";
import { callUpstreamWithRetry, isRetryableUpstream } from "./upstreamRetry";

const highDemand = () =>
  new Response(
    JSON.stringify([{ error: { message: "This model is currently experiencing high demand." } }]),
    { status: 502 },
  );

describe("isRetryableUpstream", () => {
  it("retries 429/5xx and high-demand/overloaded messages, not 400/401", () => {
    for (const s of [429, 500, 502, 503, 504]) expect(isRetryableUpstream(s)).toBe(true);
    expect(isRetryableUpstream(400, "model is overloaded")).toBe(true);
    expect(isRetryableUpstream(400, "High demand right now")).toBe(true);
    expect(isRetryableUpstream(400, "bad request")).toBe(false);
    expect(isRetryableUpstream(401)).toBe(false);
  });
});

describe("callUpstreamWithRetry", () => {
  it("retries a 502 high-demand error with backoff and then succeeds", async () => {
    const call = vi
      .fn<(m: string, s: AbortSignal) => Promise<Response>>()
      .mockResolvedValueOnce(highDemand())
      .mockResolvedValueOnce(highDemand())
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const result = await callUpstreamWithRetry({ call, model: "m1", sleep });
    expect(result.response.ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 3000]);
  });

  it("falls back to the second model and preserves the upstream error when all fail", async () => {
    const call = vi
      .fn<(m: string, s: AbortSignal) => Promise<Response>>()
      .mockImplementation(async () => highDemand());
    const sleep = vi.fn().mockResolvedValue(undefined);
    const result = await callUpstreamWithRetry({ call, model: "m1", fallbackModel: "m2", sleep });
    expect(call.mock.calls.map((c) => c[0])).toEqual(["m1", "m1", "m1", "m2"]);
    expect(result.response.status).toBe(502);
    expect(result.model).toBe("m2");
    expect(result.errorText).toContain("high demand");
  });

  it("uses the fallback model's success", async () => {
    const call = vi
      .fn<(m: string, s: AbortSignal) => Promise<Response>>()
      .mockImplementation(async (m) => (m === "m2" ? new Response("ok") : highDemand()));
    const result = await callUpstreamWithRetry({
      call,
      model: "m1",
      fallbackModel: "m2",
      sleep: async () => {},
    });
    expect(result.model).toBe("m2");
    expect(result.response.ok).toBe(true);
  });

  it("does not retry non-retryable errors", async () => {
    const call = vi
      .fn<(m: string, s: AbortSignal) => Promise<Response>>()
      .mockResolvedValue(new Response("nope", { status: 401 }));
    const result = await callUpstreamWithRetry({
      call,
      model: "m1",
      fallbackModel: "m2",
      sleep: async () => {},
    });
    expect(call).toHaveBeenCalledTimes(1);
    expect(result.response.status).toBe(401);
  });

  it("times out a hanging call and reports a timeout error instead of hanging", async () => {
    const call = (_m: string, signal: AbortSignal) =>
      new Promise<Response>((_res, rej) => {
        signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      });
    await expect(
      callUpstreamWithRetry({ call, model: "m1", timeoutMs: 20, sleep: async () => {} }),
    ).rejects.toThrow(/timed out after/);
  });
});
