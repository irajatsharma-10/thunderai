/** Retry/timeout helper for the AI provider call in POST /api/chat. */
const BACKOFF_MS = [1000, 3000];
const TIMEOUT_MS = 60_000;

export function isRetryableUpstream(status: number, message = ""): boolean {
  return (
    [429, 500, 502, 503, 504].includes(status) || /high demand|overloaded|timeout/i.test(message)
  );
}

/**
 * Calls the provider (3 attempts, exponential backoff, per-attempt timeout) and,
 * if configured, tries a fallback model once. Returns the last response with its
 * error text read; a final timeout is rethrown naming the timeout.
 */
export async function callUpstreamWithRetry(opts: {
  call: (model: string, signal: AbortSignal) => Promise<Response>;
  model: string;
  fallbackModel?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{ response: Response; model: string; errorText?: string }> {
  const { call, signal, timeoutMs = TIMEOUT_MS } = opts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const plan = [opts.model, opts.model, opts.model];
  if (opts.fallbackModel && opts.fallbackModel !== opts.model) plan.push(opts.fallbackModel);

  let last: Awaited<ReturnType<typeof callUpstreamWithRetry>> | null = null;
  let lastError: unknown = null;
  for (let i = 0; i < plan.length; i++) {
    if (i > 0 && i < 3) await sleep(BACKOFF_MS[i - 1]);
    const model = plan[i];
    // The timeout only bounds the wait for response headers; it is cleared as
    // soon as fetch resolves so it never cuts a healthy streaming body.
    const timeoutController = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, timeoutMs);
    try {
      const response = await call(
        model,
        signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal,
      );
      if (response.ok) {
        clearTimeout(timer);
        return { response, model };
      }
      const errorText = await response.text().catch(() => "");
      clearTimeout(timer);
      last = { response, model, errorText };
      if (!isRetryableUpstream(response.status, errorText)) return last;
    } catch (err) {
      clearTimeout(timer);
      if (signal?.aborted) throw err;
      lastError = timedOut
        ? new Error(
            `AI provider timed out after ${Math.round(timeoutMs / 1000)}s (model: ${model})`,
          )
        : err;
      last = null;
    }
  }
  if (last) return last;
  throw lastError;
}
