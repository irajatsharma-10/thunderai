/**
 * POST /api/chat — streaming AI code generation.
 *
 * Verifies the caller's Supabase bearer token, enforces a daily token budget
 * via the `ai_usage` table, expands starter templates, streams from the
 * configured AI provider, and relays tokens as SSE.
 */
import { createFileRoute } from "@tanstack/react-router";
import { isAbortError } from "@/lib/error-capture";
import { buildSystemPrompt } from "@/lib/ai/prompts/buildSystemPrompt";
import { classifyRequest, selectGenerationModel, STRONG_GENERATION_MODEL } from "@/lib/ai/prompts/intent";
import { resolveAiProviderConfig } from "@/lib/ai/provider";
import { callUpstreamWithRetry } from "@/lib/ai/upstreamRetry";
import {
  buildUnexpectedErrorResponse,
  buildUpstreamErrorResponse,
  createErrorReferenceId,
} from "@/lib/ai/chatErrors";
import { nodeStarterTemplate } from "@/config/templates/nodeStarterTemplate";
import { reactStarterTemplate } from "@/config/templates/reactStarterTemplate";
import type { ChatMessage } from "@/types/chat";

const DAILY_TOKEN_BUDGET = 300_000;
const REQUEST_TOKEN_ESTIMATE = 5_000;

function extractUpstreamError(rawText: string, status: number): string {
  const fallback = `Upstream AI provider error (HTTP ${status})`;
  if (!rawText.trim()) return fallback;
  try {
    const parsed = JSON.parse(rawText) as unknown;
    const item = Array.isArray(parsed) ? parsed[0] : parsed;
    if (item && typeof item === "object") {
      const obj = item as { message?: unknown; error?: unknown };
      if (typeof obj.message === "string" && obj.message.trim()) return obj.message.trim();
      if (typeof obj.error === "string" && obj.error.trim()) return obj.error.trim();
      if (obj.error && typeof obj.error === "object") {
        const nested = (obj.error as { message?: unknown }).message;
        if (typeof nested === "string" && nested.trim()) return nested.trim();
      }
    }
  } catch {
    // non-JSON body
  }
  return rawText.trim().slice(0, 300) || fallback;
}

function compactOldArtifact(content: string): string {
  const paths = Array.from(
    content.matchAll(/<boltAction[^>]*filePath="([^"]+)"[^>]*>/g),
    (m) => m[1]
  ).filter(Boolean);
  const stripped = content
    .replace(/<boltArtifact[^>]*>[\s\S]*?<\/boltArtifact>/g, paths.length ? `[Applied files: ${paths.join(", ")}]` : "[Applied project files]")
    .replace(/<(?:engineering_and_)?design_reasoning[^>]*>[\s\S]*?<\/(?:engineering_and_)?design_reasoning>/g, "")
    .trim();
  return stripped || (paths.length ? `[Applied files: ${paths.join(", ")}]` : "Updated project files.");
}

function coalesceMessages(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const msg of messages) {
    if (!msg.content?.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === msg.role && msg.role !== "system") {
      prev.content = `${prev.content}\n\n${msg.content}`;
    } else {
      out.push({ role: msg.role, content: msg.content });
    }
  }
  return out;
}

function jsonError(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function getUsageToday(
  supabaseUrl: string,
  publishableKey: string,
  token: string,
  userId: string
): Promise<number> {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/ai_usage?select=tokens_used&user_id=eq.${userId}&usage_date=eq.${today()}`,
    { headers: { apikey: publishableKey, Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) return 0;
  const rows = (await res.json()) as { tokens_used?: number }[];
  return rows?.[0]?.tokens_used ?? 0;
}

async function recordUsage(
  supabaseUrl: string,
  publishableKey: string,
  token: string,
  additionalTokens: number
): Promise<void> {
  // Atomic server-side increment (Postgres RPC). auth.uid() is derived from
  // the caller's bearer token, so concurrent requests never overwrite counts.
  await fetch(
    `${supabaseUrl}/rest/v1/rpc/increment_ai_usage`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_tokens: Math.max(0, Math.round(additionalTokens)),
        p_requests: 1,
      }),
    }
  );
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
          const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
          const provider = resolveAiProviderConfig();
          if (!supabaseUrl || !publishableKey || !provider) {
            const missing = [
              !supabaseUrl && "SUPABASE_URL",
              !publishableKey && "SUPABASE_PUBLISHABLE_KEY",
              !provider && "AI provider key (GEMINI_API_KEY, OPENROUTER_API_KEY, OPENAI_API_KEY, or AI_API_KEY)",
            ].filter(Boolean);
            console.error("[/api/chat] Missing environment configuration:", missing.join(", "));
            return jsonError(500, { error: "Server configuration error" });
          }

          const authHeader = request.headers.get("Authorization") ?? "";
          const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
          if (!token) {
            return jsonError(401, { error: "Unauthorized" });
          }

          // Verify the bearer against Cloud Auth (server-side boundary).
          let userId: string | null = null;
          try {
            const verifyRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
              headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
            });
            if (verifyRes.ok) {
              const userData = (await verifyRes.json()) as { id?: string };
              userId = userData.id ?? null;
            }
          } catch {
            userId = null;
          }
          if (!userId) {
            return jsonError(401, { error: "Unauthorized" });
          }

          // Daily token budget (RLS scopes rows to the caller).
          const usedToday = await getUsageToday(supabaseUrl, publishableKey, token, userId);
          if (usedToday + REQUEST_TOKEN_ESTIMATE > DAILY_TOKEN_BUDGET) {
            return jsonError(403, { error: "Daily token limit exceeded" });
          }

          let body: { messages?: ChatMessage[]; projectId?: string };
          try {
            body = await request.json();
          } catch {
            return jsonError(400, { error: "Invalid JSON body" });
          }

          const { messages, projectId } = body;
          if (!projectId) {
            return jsonError(400, { error: "projectId is required for orchestration" });
          }
          if (!Array.isArray(messages) || messages.length === 0) {
            return jsonError(400, { error: "Messages array is required" });
          }

          // Guardrail: cap payload and drop arbitrary client-authored system messages
          // (only template markers and <project_files> snapshots are honoured).
          const MAX_MESSAGES = 60;
          const MAX_CHARS = 400_000;
          const safeMessages = messages
            .slice(-MAX_MESSAGES)
            .filter(
              (m) =>
                m &&
                typeof m.content === "string" &&
                (m.role === "user" ||
                  m.role === "assistant" ||
                  (m.role === "system" &&
                    (m.content.startsWith("template:") || m.content.startsWith("<project_files>"))))
            );
          const totalChars = safeMessages.reduce((n, m) => n + m.content.length, 0);
          if (totalChars > MAX_CHARS) {
            return jsonError(413, { error: "Conversation too long. Start a new project or shorten the request." });
          }
          const lastUser = [...safeMessages].reverse().find((m) => m.role === "user");
          const hasExistingProject = safeMessages.some(
            (m) => m.role === "assistant" && m.content.includes("<boltArtifact")
          );
          const intent = classifyRequest(lastUser?.content ?? "", hasExistingProject);
          const generationModel = selectGenerationModel(intent);
          const modelRole = generationModel === STRONG_GENERATION_MODEL ? "strong" : "fast";
          const resolvedModel = provider.resolveModel(generationModel, modelRole);

          const hasProjectFilesSnapshot = safeMessages.some(
            (m) => m.role === "system" && m.content.startsWith("<project_files>")
          );

          const finalMessages: ChatMessage[] = [];
          finalMessages.push({ role: "system", content: buildSystemPrompt(intent) });

          for (const msg of safeMessages) {
            if (
              msg.role === "system" &&
              typeof msg.content === "string" &&
              msg.content.startsWith("template:")
            ) {
              const templateId = msg.content.split(":")[1];
              if (hasProjectFilesSnapshot) {
                finalMessages.push({
                  role: "user",
                  content:
                    templateId === "node"
                      ? "Workspace template: Node.js backend project (current files are provided below)."
                      : "Workspace template: React + Vite + Tailwind CSS project (current files are provided below).",
                });
              } else if (templateId === "node") {
                finalMessages.push({
                  role: "user",
                  content: `Here is the current project mounted in the workspace.\n\n${nodeStarterTemplate}\n\nThis template is already mounted in the WebContainer.\n\nIf you need additional dependencies beyond what's in package.json, add them to the existing package.json first — do NOT regenerate the entire file, only add the new dependencies. Always emit dependency changes BEFORE emitting code files that import them.\n\nDo not regenerate unchanged structural files.\n`,
                });
              } else {
                finalMessages.push({
                  role: "user",
                  content: `Here is the starter project already mounted and running in the workspace:\n\n${reactStarterTemplate}\n\nBuild the request on top of it following the system rules: restyle via the :root tokens in src/index.css, update index.html (title, fonts), write src/App.tsx and its pages/components. Do not re-emit unchanged starter files. Never emit shell actions; installs and the dev server are automatic.\n`,
                });
              }
            } else if (
              msg.role === "system" &&
              typeof msg.content === "string" &&
              msg.content.startsWith("<project_files>")
            ) {
              // Pass current file snapshot as a user message so providers that allow
              // only a single leading system prompt accept follow-up context cleanly.
              finalMessages.push({ role: "user", content: msg.content });
            } else if (msg.role === "assistant" && hasProjectFilesSnapshot) {
              finalMessages.push({ role: "assistant", content: compactOldArtifact(msg.content) });
            } else {
              finalMessages.push(msg);
            }
          }

          const requestMessages = coalesceMessages(finalMessages);
          const requestPayload: Record<string, unknown> = {
            model: resolvedModel,
            stream: true,
            temperature: intent.intent === "build" ? 0.5 : 0.2,
            messages: requestMessages,
          };
          if (provider.provider === "gemini") {
            requestPayload.reasoning_effort =
              intent.intent === "build" && intent.complexity === "complex" ? "medium" : "low";
          }
          const callGateway = (model: string, signal: AbortSignal) =>
            fetch(provider.endpoint, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${provider.apiKey}`,
              },
              body: JSON.stringify({ ...requestPayload, model }),
              signal,
            });

          // Retry retryable provider errors with backoff, then an optional
          // fallback model; each attempt is bounded by a timeout.
          const upstream = await callUpstreamWithRetry({
            call: callGateway,
            model: resolvedModel,
            fallbackModel: process.env.AI_FALLBACK_MODEL?.trim() || undefined,
            signal: request.signal,
          });
          const gatewayRes = upstream.response;

          if (!gatewayRes.ok) {
            const rawMessage = extractUpstreamError(upstream.errorText ?? "", gatewayRes.status);
            const referenceId = createErrorReferenceId();
            console.error(
              `[/api/chat] [${referenceId}] Upstream ${gatewayRes.status} (${provider.provider}, model=${upstream.model}):`,
              rawMessage
            );
            const safeError = buildUpstreamErrorResponse({
              upstreamStatus: gatewayRes.status,
              rawMessage,
              model: upstream.model,
              referenceId,
            });
            return jsonError(safeError.status, safeError.body);
          }

          if (!gatewayRes.body) {
            const referenceId = createErrorReferenceId();
            console.error(
              `[/api/chat] [${referenceId}] Empty upstream response stream (${provider.provider}, model=${upstream.model})`
            );
            return jsonError(502, {
              error: `Our AI service returned an empty response. Please try again. (Ref: ${referenceId})`,
              code: "UPSTREAM_EMPTY_STREAM",
              referenceId,
            });
          }

          const encoder = new TextEncoder();
          const decoder = new TextDecoder();
          let tokensUsed = REQUEST_TOKEN_ESTIMATE;
          let tail = "";

          const sseStream = gatewayRes.body.pipeThrough(
            new TransformStream({
              transform: (chunk, controller) => {
                tail += decoder.decode(chunk, { stream: true });
                const lines = tail.split("\n");
                tail = lines.pop() ?? "";

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith("data:")) continue;
                  const payload = trimmed.slice(5).trim();
                  if (payload === "[DONE]") {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
                    continue;
                  }
                  try {
                    const json = JSON.parse(payload) as {
                      choices?: { delta?: { content?: string } }[];
                    };
                    const content = json.choices?.[0]?.delta?.content;
                    if (typeof content === "string" && content) {
                      tokensUsed += content.length / 4;
                      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
                    }
                  } catch {
                    // ignore malformed frames
                  }
                }
              },
              flush: async (controller) => {
                const trimmed = tail.trim();
                if (trimmed.startsWith("data:")) {
                  const payload = trimmed.slice(5).trim();
                  if (payload !== "[DONE]") {
                    try {
                      const json = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
                      const content = json.choices?.[0]?.delta?.content;
                      if (typeof content === "string" && content) {
                        tokensUsed += content.length / 4;
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
                      }
                    } catch {
                      // ignore
                    }
                  }
                }
                await recordUsage(supabaseUrl, publishableKey, token, tokensUsed).catch(() => undefined);
              },
            })
          );

          return new Response(sseStream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache, no-store",
            },
          });
        } catch (error) {
          if (request.signal.aborted || isAbortError(error)) {
            return new Response(null, { status: 499 });
          }
          const referenceId = createErrorReferenceId();
          console.error(`[/api/chat] [${referenceId}] Chat endpoint error:`, error);
          const msg = error instanceof Error ? error.message : "Generation failed";
          const causeMsg =
            error instanceof Error && error.cause instanceof Error
              ? error.cause.message
              : undefined;
          const detail = causeMsg && causeMsg !== msg ? `${msg} (${causeMsg})` : msg;
          const safeError = buildUnexpectedErrorResponse({
            rawMessage: detail || "Generation failed",
            referenceId,
          });
          return jsonError(safeError.status, safeError.body);
        }
      },
    },
  },
});

