/**
 * src/hooks/useProjectStore.ts
 *
 * Hook managing project persistence and loading state.
 * Uses TanStack Start server functions backed by Supabase.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import {
  getProject,
  createProject as createProjectApi,
  updateProject as updateProjectApi,
} from "@/lib/api/projects.functions";
import { Step } from "@/types/steps";
import { FileItem } from "@/types/fileViewer";
import { ChatMessage } from "@/types/chat";
import type { ProjectDeployment } from "@/lib/deploy/deployHelpers";

export function useProjectStore({
  files,
  steps,
  llmMessages,
  setFiles,
  setSteps,
  setLlmMessages,
  initialProjectId,
}: {
  files: FileItem[];
  steps: Step[];
  llmMessages: ChatMessage[];
  setFiles: (f: FileItem[]) => void;
  setSteps: (s: Step[]) => void;
  setLlmMessages: (m: ChatMessage[]) => void;
  initialProjectId: string | null;
}) {
  const [projectId, setProjectId] = useState<string | null>(initialProjectId);
  const [projectTitle, setProjectTitle] = useState("");
  const [deployment, setDeployment] = useState<ProjectDeployment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const lastSavedFilesRef = useRef("");
  const projectIdRef = useRef<string | null>(initialProjectId);

  useEffect(() => {
    projectIdRef.current = projectId;
  }, [projectId]);

  const loadProject = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        let data: Awaited<ReturnType<typeof getProject>> = null;
        try {
          data = await getProject({ data: { id } });
        } catch (firstErr) {
          // Transient network failure (e.g. dev-server module reload): retry once.
          console.warn("Project load failed, retrying once…", firstErr);
          await new Promise((r) => setTimeout(r, 1500));
          data = await getProject({ data: { id } });
        }
        if (!data) throw new Error("Project not found");

        const loadedSteps: Step[] = (data.steps || []).map(
          (s: Partial<Step>, i: number) => ({ ...s, id: i + 1 }) as Step
        );
        const loadedFiles: FileItem[] = data.files || [];
        const loadedMessages: ChatMessage[] = data.llmMessages?.length
          ? data.llmMessages
          : data.prompt
            ? [{ role: "user" as const, content: data.prompt }]
            : [];

        setSteps(loadedSteps);
        setFiles(loadedFiles);
        setLlmMessages(loadedMessages);
        setProjectTitle(data.title || "Untitled Project");
        setDeployment(data.deployment ?? null);
        setProjectId(id);

        lastSavedFilesRef.current = JSON.stringify(loadedFiles);
      } catch (err) {
        console.error("Failed to load project:", err);
        setError("Failed to load project. Please refresh the page.");
      } finally {
        setLoading(false);
      }
    },
    [setFiles, setSteps, setLlmMessages]
  );

  const createProject = useCallback(
    async (prompt: string, initialSteps: Step[]) => {
      setLoading(true);
      setError(null);
      try {
        const titleSlug = prompt.split(" ").slice(0, 6).join(" ") || "Untitled Project";
        const created = await createProjectApi({
          data: {
            title: titleSlug,
            prompt,
            files: [],
            steps: initialSteps,
          },
        });

        setProjectId(created.id);
        setProjectTitle(titleSlug);
        setSteps(initialSteps);
        setLlmMessages([{ role: "user", content: prompt }]);
        lastSavedFilesRef.current = JSON.stringify([]);

        return created;
      } catch (err) {
        console.error("Failed to create project:", err);
        setError("Failed to create project.");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [setSteps, setLlmMessages]
  );

  const saveProject = useCallback(async () => {
    const currentId = projectIdRef.current;
    if (!currentId || files.length === 0) return;

    setSaveStatus("saving");
    try {
      await updateProjectApi({
        data: {
          id: currentId,
          files,
          steps,
          llmMessages,
          ...(projectTitle ? { title: projectTitle } : {}),
        },
      });
      lastSavedFilesRef.current = JSON.stringify(files);
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2000);
    } catch (err) {
      console.error("Failed to save project:", err);
      setSaveStatus("error");
      setTimeout(() => setSaveStatus("idle"), 3000);
    }
  }, [files, steps, llmMessages, projectTitle]);

  useEffect(() => {
    if (!projectId || files.length === 0 || loading) return;

    const serialized = JSON.stringify(files);
    if (serialized === lastSavedFilesRef.current) return;

    const timer = setTimeout(async () => {
      if (serialized === lastSavedFilesRef.current) return;
      setSaveStatus("saving");
      try {
        await updateProjectApi({
          data: {
            id: projectId,
            files,
            steps,
            llmMessages,
          },
        });
        lastSavedFilesRef.current = serialized;
        setSaveStatus("saved");
        setTimeout(() => setSaveStatus("idle"), 2000);
      } catch (err) {
        console.error("Autosave failed:", err);
        setSaveStatus("error");
        setTimeout(() => setSaveStatus("idle"), 3000);
      }
    }, 4000);

    return () => clearTimeout(timer);
  }, [files, steps, llmMessages, projectTitle, loading, projectId]);

  return {
    projectId,
    projectTitle,
    setProjectTitle,
    deployment,
    setDeployment,
    saveStatus,
    loading,
    error,
    loadProject,
    createProject,
    saveProject,
  };
}
