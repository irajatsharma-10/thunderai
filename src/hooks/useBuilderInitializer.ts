/**
 * src/hooks/useBuilderInitializer.ts
 *
 * Initialization workflow for new projects from templates.
 * Template scaffolding now comes from the classifyTemplate server function.
 */
import { useRef, useCallback } from "react";
import { selectStarterTemplate } from "@/lib/builder/templateSelector";
import { nodeStarterTemplate } from "@/config/templates/nodeStarterTemplate";
import { reactStarterTemplate } from "@/config/templates/reactStarterTemplate";
import reactStarterLock from "@/config/templates/react-starter-lock.json";
import { parseXml } from "@/lib/builder/stepExecutor";
import { buildFileTree, toMountStructure } from "@/lib/utils/fileUtils";
import type { FileSystemTree } from "@webcontainer/api";
import { Step, StepType } from "@/types/steps";
import { ChatMessage } from "@/types/chat";

interface Deps {
  setSteps:          (steps: Step[]) => void;
  setFiles:          (files: ReturnType<typeof buildFileTree>) => void;
  setLlmMessages:    (msgs: ChatMessage[]) => void;
  initRuntime:       (files: FileSystemTree, options?: { deferInstallAndStart?: boolean }) => Promise<void>;
  scheduleInstall:   () => Promise<void>;
  createProject:     (prompt: string, steps: Step[]) => Promise<{ id: string }>;
  runGeneration:     (msgs: ChatMessage[], projectId: string, waitForInit?: Promise<void>) => Promise<void>;
  startGenerationUI: () => void;
  stopGenerationUI:  (errorMessage?: string) => void;
  setError:          (msg: string | null) => void;
}

function formatInitError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes("could not find the table") || lower.includes("relation") || lower.includes("projects")) {
    return `Database table missing (${raw}). Run drizzle/migrations/0000_migration.sql in Supabase SQL Editor, then click Retry.`;
  }
  if (lower.includes("missing supabase environment variable")) {
    return `${raw} Restart your dev server after updating .env.`;
  }
  if (lower.includes("unauthorized")) {
    return "Your session expired or is unauthorized. Sign in again or click Retry.";
  }
  return raw ? `Initialisation failed: ${raw}` : "Initialisation failed. Click Retry to try again.";
}

export function useBuilderInitializer(deps: Deps) {
  const calledRef = useRef(false);
  const lastInitRef = useRef<{ prompt: string; existingProjectId?: string } | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const initialize = useCallback(async (prompt: string, existingProjectId?: string) => {
    if (calledRef.current || !prompt) return;
    calledRef.current = true;
    lastInitRef.current = { prompt, existingProjectId };

    const {
      setSteps, setFiles, setLlmMessages,
      initRuntime, scheduleInstall, createProject,
      runGeneration,
      startGenerationUI,
      stopGenerationUI,
    } = depsRef.current;

    try {
      startGenerationUI();

      const templateId = selectStarterTemplate(prompt);
      const starterTemplate = templateId === "node" ? nodeStarterTemplate : reactStarterTemplate;

      const steps: Step[] = parseXml(starterTemplate).map((s: Step) => ({
        ...s,
        status: "pending" as const,
      }));
      // A pinned lockfile lets npm skip dependency resolution entirely — the
      // slowest part of an in-browser install — so the starter is ready in seconds.
      if (templateId !== "node") {
        steps.push({
          id: steps.length + 1,
          title: "Create package-lock.json",
          description: "",
          type: StepType.CreateFile,
          status: "pending",
          path: "package-lock.json",
          code: JSON.stringify(reactStarterLock, null, 2),
        });
      }
      const files = buildFileTree(
        steps.filter((s) => s.type === StepType.CreateFile && s.path)
      );

      setSteps(steps);
      setFiles(files);

      const chatMessages = [
        { role: "system" as const, content: `template:${templateId}` },
        { role: "user" as const, content: prompt },
      ];
      setLlmMessages(chatMessages);

      const runtimePromise = initRuntime(toMountStructure(files), { deferInstallAndStart: true });
      void runtimePromise
        .then(() => scheduleInstall())
        .catch((error: unknown) => {
          console.warn("Starter warm-up failed; generation finalization will retry installation.", error);
        });

      const project = existingProjectId
        ? { id: existingProjectId }
        : await createProject(prompt, steps);

      setLlmMessages(chatMessages);

      syncUrlParam("id", project.id);
      syncUrlParam("prompt", null);

      await runGeneration(chatMessages, project.id, runtimePromise);
    } catch (err: unknown) {
      console.error("Builder initialization failed:", err);
      // Keep calledRef.current = true so useEffect never auto-loops on failure;
      // explicit user Retry resets it via retry().
      stopGenerationUI(formatInitError(err));
    }
  }, []);

  const retry = useCallback(async () => {
    const last = lastInitRef.current;
    if (!last) return;
    depsRef.current.setError(null);
    calledRef.current = false;
    await initialize(last.prompt, last.existingProjectId);
  }, [initialize]);

  return { initialize, retry };
}

function syncUrlParam(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (value === null) {
    url.searchParams.delete(key);
  } else {
    url.searchParams.set(key, value);
  }
  window.history.replaceState({}, "", url.toString());
}
