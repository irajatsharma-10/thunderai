/**
 * Builds and downloads a structured JSON trace of a Thunder builder run
 * (prompt, messages, generated files, evals, and runtime/generation errors)
 * for debugging and post-mortem analysis (e.g. Rokan).
 */
import { evaluateResponse, failures, passes, type EvalFinding } from "@/lib/ai/evals/responseEvals";
import type { BuilderEvent } from "@/types/builderEvents";
import type { ChatMessage } from "@/types/chat";
import type { FileItem } from "@/types/fileViewer";
import type { InstallTelemetry } from "@/lib/webcontainer/installDiagnostics";
import type { Step } from "@/types/steps";

export interface RunLogInput {
  projectId: string | null;
  projectTitle: string;
  prompt: string;
  generationError: string | null;
  runtimeStatus: string;
  runtimeError: string | null;
  installTelemetry: InstallTelemetry;
  builderEvents: BuilderEvent[];
  steps: Step[];
  files: FileItem[];
  llmMessages: ChatMessage[];
}

export interface RunLogEvalTurn {
  turnIndex: number;
  passed: boolean;
  failures: EvalFinding[];
}

export interface RunLogPayload {
  schemaVersion: "thunder-run-v1";
  exportedAt: string;
  project: {
    id: string | null;
    title: string;
    prompt: string;
  };
  outcome: {
    generationError: string | null;
    runtimeStatus: string;
    runtimeError: string | null;
    installTelemetry: InstallTelemetry;
  };
  evals: RunLogEvalTurn[];
  builderEvents: BuilderEvent[];
  steps: Array<Pick<Step, "id" | "title" | "type" | "status" | "path">>;
  files: Array<{ path: string; content: string }>;
  llmMessages: ChatMessage[];
}

function flattenFiles(items: FileItem[]): Array<{ path: string; content: string }> {
  const out: Array<{ path: string; content: string }> = [];
  const walk = (nodes: FileItem[]) => {
    for (const node of nodes) {
      if (node.type === "folder") {
        if (node.children) walk(node.children);
        continue;
      }
      out.push({
        path: (node.path || node.name).replace(/^\/+/, ""),
        content: node.content ?? "",
      });
    }
  };
  walk(items);
  return out;
}

export function buildRunLogPayload(input: RunLogInput): RunLogPayload {
  const flatFiles = flattenFiles(input.files);
  const existingPaths = flatFiles.map((f) => f.path);

  let assistantTurn = 0;
  const evals: RunLogEvalTurn[] = [];
  for (const msg of input.llmMessages) {
    if (msg.role !== "assistant") continue;
    const intent = assistantTurn === 0 ? "build" : "edit";
    const findings = evaluateResponse(msg.content, intent, existingPaths);
    evals.push({
      turnIndex: assistantTurn,
      passed: passes(findings),
      failures: failures(findings),
    });
    assistantTurn += 1;
  }

  return {
    schemaVersion: "thunder-run-v1",
    exportedAt: new Date().toISOString(),
    project: {
      id: input.projectId,
      title: input.projectTitle,
      prompt: input.prompt,
    },
    outcome: {
      generationError: input.generationError,
      runtimeStatus: input.runtimeStatus,
      runtimeError: input.runtimeError,
      installTelemetry: input.installTelemetry,
    },
    evals,
    builderEvents: input.builderEvents,
    steps: input.steps.map(({ id, title, type, status, path }) => ({
      id,
      title,
      type,
      status,
      ...(path ? { path } : {}),
    })),
    files: flatFiles,
    llmMessages: input.llmMessages,
  };
}

export function downloadRunLog(input: RunLogInput): void {
  const payload = buildRunLogPayload(input);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const slug = (input.projectTitle || "thunder-run")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "thunder_run";
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}_run_log.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
