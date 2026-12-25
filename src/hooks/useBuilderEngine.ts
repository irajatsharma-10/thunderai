/**
 * src/hooks/useBuilderEngine.ts
 *
 * Engine orchestrating AI file generation and state updates.
 *
 * Components:
 * - Stream Management: `runGeneration` and `streamChat` handle streaming responses.
 * - Event Emitter: Emits specific `BuilderEvent` stages (thinking, planning, writing, ready).
 * - Parser Integration: Utilizes `IncrementalArtifactParser` to parse streaming output into actionable filesystem tasks.
 */
"use client";
import { useState, useRef, useCallback, useEffect } from "react";
import { BuilderEvent, GenerationStage } from "@/types/builderEvents";
import { parseAiResponse } from "@/lib/ai/parser/aiResponseParser";
import { streamChat } from "@/lib/ai/streaming/stream";
import { IncrementalArtifactParser } from "@/lib/ai/parser/incrementalParser";
import {
  processAction,
  finalize,
  PipelineContext,
  generationPipeline,
} from "@/lib/builder/generationPipeline";
import {
  markPendingStepsFailed,
  resetFailedStepsToPending,
} from "@/lib/builder/stepStatus";
import { Step } from "@/types/steps";
import { FileItem } from "@/types/fileViewer";
import { ChatMessage } from "@/types/chat";
import { BuilderRuntime } from "@/types/runtime";

/** Upper bound for the project-context payload sent with follow-up edits. */
const MAX_CONTEXT_CHARS = 150_000;

/** Files every follow-up needs regardless of the prompt (project wiring). */
const ALWAYS_INCLUDE = new Set([
  "package.json",
  "index.html",
  "src/App.tsx",
  "src/index.css",
  "src/main.tsx",
  "tailwind.config.js",
]);

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with",
  "it", "is", "are", "be", "this", "that", "make", "add", "change",
  "update", "fix", "page", "app", "please", "can", "you", "me", "my",
]);

/**
 * Scores a file's relevance to the user's prompt: path matches weigh most
 * (the user named the thing), then content matches. Used to send only the
 * files a follow-up edit actually needs instead of the whole tree.
 */
function scoreFile(path: string, content: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  const lowerPath = path.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (lowerPath.includes(term)) score += 10;
    const idx = content.toLowerCase().indexOf(term);
    if (idx !== -1) score += 2;
  }
  return score;
}

/**
 * Builds a system message that snapshots the CURRENT project state (including
 * manual editor edits) so follow-up requests edit the real on-disk state.
 * Instead of sending the whole tree, it always includes the project wiring
 * files and then the files most relevant to the user's prompt, up to a
 * budget — keeping follow-ups fast and cheap on large projects.
 */
export function buildProjectContextMessage(files: FileItem[], prompt: string): ChatMessage {
  interface FlatFile { path: string; content: string }
  const flat: FlatFile[] = [];

  const walk = (items: FileItem[]) => {
    for (const item of items) {
      if (item.type === "folder") {
        if (item.children) walk(item.children);
        continue;
      }
      const path = (item.path || item.name).replace(/^\/+/, "");
      if (!path || path === "package-lock.json") continue;
      flat.push({ path, content: item.content ?? "" });
    }
  };
  walk(files);

  const terms = prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const pinned = flat.filter((f) => ALWAYS_INCLUDE.has(f.path));
  const rest = flat
    .filter((f) => !ALWAYS_INCLUDE.has(f.path))
    .map((f) => ({ ...f, score: scoreFile(f.path, f.content, terms) }))
    .sort((a, b) => b.score - a.score);

  const parts: string[] = [];
  const includedPaths: string[] = [];
  let total = 0;

  const push = (f: FlatFile) => {
    const block = `<file path="/home/project/${f.path}">\n${f.content}\n</file>`;
    if (total + block.length > MAX_CONTEXT_CHARS) return false;
    parts.push(block);
    includedPaths.push(f.path);
    total += block.length;
    return true;
  };

  for (const f of pinned) push(f);
  for (const f of rest) {
    // Always keep files that matched the prompt; fill remaining budget with
    // the rest so small projects still send their full tree.
    if (f.score > 0 || total < MAX_CONTEXT_CHARS * 0.5) push(f);
  }

  const omitted = flat.length - includedPaths.length;
  const omissionNote =
    omitted > 0
      ? `\n\n${omitted} other file(s) exist but were omitted as irrelevant to this request. ` +
        `If you need one of them, say so and it will be provided.`
      : "";

  return {
    role: "system",
    content:
      `<project_files>\n` +
      `These are the CURRENT, ground-truth contents of the project files most relevant to the user's request, ` +
      `including every change you made and every manual edit the user made in the code editor. ` +
      `Treat them as the newest version of each file — newer than anything shown earlier in this conversation.\n\n` +
      parts.join("\n\n") +
      omissionNote +
      `\n</project_files>`,
  };
}

export interface BuilderEngineProps {
  steps: Step[];
  llmMessages: ChatMessage[];
  files: FileItem[];
  setSteps: React.Dispatch<React.SetStateAction<Step[]>>;
  setFiles: React.Dispatch<React.SetStateAction<FileItem[]>>;
  setLlmMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  runtime: BuilderRuntime;
}
export function useBuilderEngine({
  steps,
  llmMessages,
  files,
  setSteps,
  setFiles,
  setLlmMessages,
  runtime,
}: BuilderEngineProps) {
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [generationStage, setGenerationStage] = useState<GenerationStage>("idle");
  const [builderEvents, setBuilderEvents] = useState<BuilderEvent[]>([]);
  const parserRef = useRef(new IncrementalArtifactParser());
  const retryMessagesRef = useRef<ChatMessage[] | null>(null);
  const stepsRef = useRef(steps);
  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);
  const emitEvent = useCallback((event: BuilderEvent) => {
    setBuilderEvents((prev) => [...prev, event]);
  }, []);
  const generateResponse = useCallback(async (chatMessages: ChatMessage[], projectId: string): Promise<string> => {
    const fullResponse = await streamChat(chatMessages, projectId); // no streaming callbacks needed here
    if (!fullResponse) {
      throw new Error("EMPTY_RESPONSE");
    }
    if (!fullResponse.includes("<boltArtifact")) {
      console.log("[generateResponse] Conversational response detected.");
      return fullResponse;
    }
    return fullResponse;
  }, []);
  const applyGeneration = useCallback(
    async ({
      response,
      steps: stepsArg,
    }: {
      response: string;
      steps: Step[];
    }) => {
      await generationPipeline({
        response,
        steps: stepsArg,
        runtime,
        setSteps,
        setFiles,
        setLlmMessages,
      });
    },
    [runtime] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const runGeneration = useCallback(
    async (chatMessages: ChatMessage[], projectId: string, waitForInit?: Promise<void>) => {
      setGenerationError(null);
      setGenerating(true);
      setSteps(resetFailedStepsToPending);
      retryMessagesRef.current = chatMessages;
      setStreamingText("");
      setBuilderEvents([{ type: "thinking", timestamp: Date.now() }]);
      setGenerationStage("thinking");
      parserRef.current.reset();
      const pipelineCtx: PipelineContext = {
        runtime,
        setSteps,
        setFiles,
        setLlmMessages,
        onEvent: emitEvent,
      };
      const writtenFiles = new Set<string>();
      const pendingActions: Promise<void>[] = [];
      let hasSeenDesignReasoning = false;
      let hasSeenArtifact = false;
      try {
        const fullResponse = await streamChat(chatMessages, projectId, {
          onChunk: (chunk: string) => {
            setStreamingText((prev) => prev + chunk);
            const actions = parserRef.current.feed(chunk);
            const buffer = parserRef.current.getBuffer();
            if (!hasSeenDesignReasoning && buffer.includes("<design_reasoning>")) {
              hasSeenDesignReasoning = true;
              setGenerationStage("planning");
              emitEvent({ type: "planning", timestamp: Date.now() });
            }
            if (!hasSeenArtifact && buffer.includes("<boltArtifact")) {
              hasSeenArtifact = true;
              setGenerationStage("writing");
            }
            for (const action of actions) {
              if (!hasSeenArtifact) {
                hasSeenArtifact = true;
                setGenerationStage("writing");
              }
              pendingActions.push(
                processAction(action, writtenFiles, pipelineCtx)
              );
            }
          },
          onRepairing: () => {
            // Server found structural problems and is fixing them automatically.
            setGenerationStage("repairing");
          },
          onReplace: () => {
            // Repaired response incoming: reset the parser and streamed text so
            // the fixed version is parsed cleanly instead of the broken one.
            parserRef.current.reset();
            setStreamingText("");
            hasSeenDesignReasoning = false;
            hasSeenArtifact = false;
          },
        });
        if (!fullResponse) {
          throw new Error("EMPTY_RESPONSE");
        }
        if (!fullResponse.includes("<boltArtifact")) {
          console.log("[runGeneration] Conversational response detected (no boltArtifact).");
          setLlmMessages((prev) => [...prev, { role: "assistant", content: fullResponse }]);
          if (fullResponse.includes("<boltClarification>")) {
            console.log("[runGeneration] Clarification question detected — awaiting user reply.");
            setGenerationStage("clarifying");
          } else {
            setGenerationStage("ready");
          }
          setGenerating(false);
          return;
        }
        await Promise.all(pendingActions);
        if (waitForInit) {
          console.log("[runGeneration] waiting for WebContainer initialization to complete before finalizing...");
          setGenerationStage("installing");
          await waitForInit;
        } else {
          setGenerationStage("installing");
        }
        const { aiSteps } = parseAiResponse(
          fullResponse,
          stepsRef.current
        );
        await finalize(
          aiSteps,
          fullResponse,
          writtenFiles,
          pipelineCtx
        );
        setGenerationStage("ready");
        setGenerating(false);
      } catch (err: unknown) {
        console.error("Generation error:", err);
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === "EMPTY_RESPONSE") {
          setGenerationError("The AI returned an empty response. Please try again.");
        } else if (msg === "MISSING_ARTIFACT") {
          setGenerationError(
            "Generation incomplete — the AI response did not contain project files. Click Retry to try again."
          );
        } else if (msg.includes("429") || msg.includes("Rate limited")) {
          setGenerationError(
            "You've hit the API rate limit. Please wait a moment and click Retry — Thunder will resume automatically."
          );
        } else if (msg.includes("Failed to fetch") || msg.includes("network")) {
          setGenerationError("Network error. Check your connection and click Retry.");
        } else if (/please try again|\(Ref:\s*TH-/i.test(msg)) {
          setGenerationError(msg);
        } else {
          setGenerationError(`Generation failed: ${msg}. Click Retry to try again.`);
        }
        emitEvent({ type: "error", timestamp: Date.now(), message: msg });
        setSteps(markPendingStepsFailed);
        setGenerationStage("idle");
        setGenerating(false);
      }
    },
    [runtime, emitEvent] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const generateFollowUp = useCallback(
    async (userPrompt: string, projectId: string) => {
      if (!userPrompt.trim() || generating) return;
      const userMessage: ChatMessage = { role: "user", content: userPrompt };
      setLlmMessages((prev) => [...prev, userMessage]);
      const nextMessages: ChatMessage[] = [
        ...llmMessages,
        buildProjectContextMessage(files, userPrompt),
        userMessage,
      ];
      await runGeneration(nextMessages, projectId);
    },
    [generating, llmMessages, files, runGeneration, setLlmMessages]
  );
  const retry = useCallback(async (projectId: string) => {
    if (retryMessagesRef.current) {
      await runGeneration(retryMessagesRef.current, projectId);
      return;
    }
    if (llmMessages.length > 0) {
      const lastUser = [...llmMessages].reverse().find((m) => m.role === "user")?.content ?? "";
      const nextMessages: ChatMessage[] = files.length > 0
        ? [...llmMessages, buildProjectContextMessage(files, lastUser)]
        : llmMessages;
      await runGeneration(nextMessages, projectId);
    }
  }, [runGeneration, llmMessages, files]);
  const startGenerationUI = useCallback(() => {
    setGenerationError(null);
    setGenerating(true);
    setStreamingText("");
    setBuilderEvents([{ type: "thinking", timestamp: Date.now() }]);
    setGenerationStage("thinking");
  }, []);
  const stopGenerationUI = useCallback((errorMessage?: string) => {
    if (errorMessage) {
      setGenerationError(errorMessage);
      setSteps(markPendingStepsFailed);
      emitEvent({ type: "error", timestamp: Date.now(), message: errorMessage });
    }
    setGenerationStage("idle");
    setGenerating(false);
  }, [emitEvent]);
  return {
    generating,
    generationError,
    generateResponse,
    applyGeneration,
    runGeneration,
    generateFollowUp,
    retry,
    setGenerationError,
    startGenerationUI,
    stopGenerationUI,
    streamingText,
    generationStage,
    builderEvents,
  };
}
