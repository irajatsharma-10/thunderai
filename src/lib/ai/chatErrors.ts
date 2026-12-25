/**
 * Production-safe error mapping for POST /api/chat.
 * Raw provider details and model IDs are logged server-side with a short
 * reference ID and never exposed to end users in production.
 */

export interface SanitizedChatError {
  status: number;
  body: {
    error: string;
    code: string;
    referenceId: string;
  };
}

export function createErrorReferenceId(): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `TH-${random.toUpperCase()}`;
}

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production";
}

export function buildUpstreamErrorResponse(params: {
  upstreamStatus: number;
  rawMessage: string;
  model: string;
  isProduction?: boolean;
  referenceId?: string;
}): SanitizedChatError {
  const isProduction = params.isProduction ?? isProductionRuntime();
  const referenceId = params.referenceId ?? createErrorReferenceId();
  const lower = params.rawMessage.toLowerCase();

  let status = 502;
  let code = "UPSTREAM_ERROR";
  let userMessage = "Our AI service hit a temporary snag. Please try again in a moment.";

  if (
    params.upstreamStatus === 429 ||
    /rate limit|quota|too many requests|high demand|overloaded/.test(lower)
  ) {
    status = 429;
    code = "UPSTREAM_RATE_LIMIT";
    userMessage = "High demand right now. Please wait a moment and try again.";
  } else if (
    params.upstreamStatus === 408 ||
    params.upstreamStatus === 504 ||
    /timed out|timeout/.test(lower)
  ) {
    status = 504;
    code = "UPSTREAM_TIMEOUT";
    userMessage =
      "Generation took too long and timed out. Please try again or shorten your request.";
  } else if (
    params.upstreamStatus === 401 ||
    params.upstreamStatus === 403 ||
    params.upstreamStatus === 404 ||
    /not found|not supported|listmodels|invalid.*model|api key|unauthorized|forbidden/.test(lower)
  ) {
    status = 503;
    code = "AI_SERVICE_UNAVAILABLE";
    userMessage = "Code generation is temporarily unavailable. Please try again shortly.";
  }

  const error = isProduction
    ? `${userMessage} (Ref: ${referenceId})`
    : `${userMessage} — ${params.rawMessage} (model: ${params.model}, Ref: ${referenceId})`;

  return { status, body: { error, code, referenceId } };
}

export function buildUnexpectedErrorResponse(params: {
  rawMessage: string;
  isProduction?: boolean;
  referenceId?: string;
}): SanitizedChatError {
  const isProduction = params.isProduction ?? isProductionRuntime();
  const referenceId = params.referenceId ?? createErrorReferenceId();
  const isTimeout = /timed out after|timeout/i.test(params.rawMessage);

  const status = isTimeout ? 504 : 500;
  const code = isTimeout ? "UPSTREAM_TIMEOUT" : "INTERNAL_ERROR";
  const userMessage = isTimeout
    ? "Generation took too long and timed out. Please try again or shorten your request."
    : "Something went wrong while generating. Please try again.";

  const error = isProduction
    ? `${userMessage} (Ref: ${referenceId})`
    : `${userMessage} — ${params.rawMessage} (Ref: ${referenceId})`;

  return { status, body: { error, code, referenceId } };
}
