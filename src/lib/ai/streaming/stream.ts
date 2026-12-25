/**
 * src/lib/ai/streaming/stream.ts
 *
 * Client-side utilities for managing Server-Sent Events (SSE) streaming from the AI endpoint.
 *
 * Components:
 * - Stream Fetching: Exports `fetchStream` to manage the HTTP request, retries, exponential backoff, and SSE parsing via `TextDecoder`.
 * - Continuation Logic: Exports `streamChat` to automatically detect truncated artifacts and append a continuation prompt until complete.
 * - Clarification Halt: Immediately halts continuation if a `<boltClarification>` block is detected.
 */

import { CONTINUE_PROMPT } from "@/lib/ai/prompts/buildSystemPrompt";
import { ChatMessage } from "@/types/chat";
import { supabase } from "@/integrations/supabase/client";

const MAX_CONTINUATIONS = 3;
const RETRY_DELAYS_MS = [1500, 3000, 6000];

export interface StreamCallbacks {
  onChunk?: (chunk: string) => void;
  /** Server detected structural problems and is running an auto-repair pass. */
  onRepairing?: () => void;
  /** Server is replacing the streamed response with a repaired version — reset buffers/parsers. */
  onReplace?: () => void;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchStream(
  messages: ChatMessage[],
  projectId: string,
  callbacks?: StreamCallbacks
): Promise<string> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) {
      const delay = RETRY_DELAYS_MS[attempt - 1];
      console.warn(
        `Rate limited — retrying in ${delay}ms (attempt ${attempt}/${RETRY_DELAYS_MS.length})`
      );
      await sleep(delay);
    }

    let res: Response;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ messages, projectId }),
      });
    } catch (err) {
      lastError =
        err instanceof Error ? err : new Error(String(err));
      continue;
    }

    if (res.status === 429) {
      let msg = "High demand right now. Please wait a moment and try again.";
      try {
        const errData = (await res.json()) as { error?: string };
        if (errData?.error?.trim()) msg = errData.error.trim();
      } catch {
        // ignore non-JSON error body
      }
      lastError = new Error(msg);
      continue;
    }

    if (!res.ok) {
      try {
        const errData = (await res.json()) as { error?: string };
        if (errData?.error?.trim()) {
          throw new Error(errData.error.trim());
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && !(parseErr instanceof SyntaxError)) {
          throw parseErr;
        }
      }
      throw new Error(`Chat request failed (${res.status})`);
    }

    const reader = res.body?.getReader();

    if (!reader) {
      return "";
    }

    const decoder = new TextDecoder();
    let result = "";
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, {
        stream: true,
      });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine.startsWith("data: ")) continue;

        let data: {
          content?: unknown;
          done?: unknown;
          error?: unknown;
          repairing?: unknown;
          replace?: unknown;
        };

        try {
          data = JSON.parse(trimmedLine.slice(6));
        } catch {
          console.warn("Ignoring malformed SSE event");
          continue;
        }

        if (typeof data.error === "string") {
          throw new Error(data.error);
        }

        if (data.repairing) {
          callbacks?.onRepairing?.();
          continue;
        }

        if (data.replace) {
          result = "";
          callbacks?.onReplace?.();
          continue;
        }

        if (data.done) {
          return result;
        }

        if (typeof data.content === "string") {
          result += data.content;
          callbacks?.onChunk?.(data.content);
        }
      }
    }

    return result;
  }

  throw lastError ?? new Error("Max retries exceeded");
}

export async function streamChat(
  messages: ChatMessage[],
  projectId: string,
  callbacks?: StreamCallbacks
): Promise<string> {
  let fullResponse = await fetchStream(messages, projectId, callbacks);

  if (
    fullResponse &&
    fullResponse.includes("<boltClarification>") &&
    !fullResponse.includes("<boltArtifact")
  ) {
    return fullResponse;
  }

  for (
    let i = 0;
    i < MAX_CONTINUATIONS &&
    fullResponse &&
    !fullResponse.includes("</boltArtifact>");
    i++
  ) {
    console.warn(
      `Response truncated — continuation ${i + 1}/${MAX_CONTINUATIONS}`
    );

    const continuation = await fetchStream(
      [
        ...messages,
        {
          role: "assistant",
          content: fullResponse,
        },
        {
          role: "user",
          content: CONTINUE_PROMPT,
        },
      ],
      projectId,
      callbacks
    );

    fullResponse += continuation;
  }

  return fullResponse;
}
