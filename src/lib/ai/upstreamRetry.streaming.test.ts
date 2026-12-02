import { describe, expect, it, vi } from "vitest";
import { callUpstreamWithRetry } from "./upstreamRetry";

describe("callUpstreamWithRetry timeout scope", () => {
  it("does not cut a healthy stream that outlasts the timeout once headers arrived", async () => {
    let upstreamSignal: AbortSignal | undefined;
    const call = async (_m: string, signal: AbortSignal) => {
      upstreamSignal = signal;
      let n = 0;
      const body = new ReadableStream<string>({
        async pull(controller) {
          await new Promise((r) => setTimeout(r, 20));
          if (signal.aborted) return controller.error(signal.reason);
          controller.enqueue(`c${n}`);
          if (++n === 10) controller.close();
        },
      });
      return new Response(body, { status: 200 });
    };
    const { response } = await callUpstreamWithRetry({
      call,
      model: "m1",
      timeoutMs: 60,
      sleep: async () => {},
    });
    const reader = response.body!.getReader();
    const chunks: string[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as unknown as string);
    }
    expect(chunks).toHaveLength(10);
    expect(upstreamSignal?.aborted).toBe(false);
  });

  it("does not retry a 404 model-not-found misconfiguration", async () => {
    const call = vi
      .fn<(m: string, s: AbortSignal) => Promise<Response>>()
      .mockResolvedValue(new Response("model not found", { status: 404 }));
    const result = await callUpstreamWithRetry({
      call,
      model: "m1",
      fallbackModel: "m2",
      sleep: async () => {},
    });
    expect(call).toHaveBeenCalledTimes(1);
    expect(result.response.status).toBe(404);
  });
});
