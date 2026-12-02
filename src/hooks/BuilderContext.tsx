/**
 * src/hooks/BuilderContext.tsx
 *
 * React Context provider bundling all builder-related custom hooks.
 *
 * Components:
 * - Global Store: Aggregates `useBuilderState`, `useProjectStore`, `useWebContainerRuntime`, `useBuilderEngine`, and `useBuilderInitializer` into a single provider.
 */
"use client";

import { createContext, useContext, ReactNode } from "react";
import { useBuilderState } from "@/hooks/useBuilderState";
import { useProjectStore } from "@/hooks/useProjectStore";
import { useWebContainerRuntime } from "@/hooks/useWebContainerRuntime";
import { useBuilderEngine } from "@/hooks/useBuilderEngine";
import { useBuilderInitializer } from "@/hooks/useBuilderInitializer";

type BuilderContextType = {
  state: ReturnType<typeof useBuilderState>;
  project: ReturnType<typeof useProjectStore>;
  runtime: ReturnType<typeof useWebContainerRuntime>;
  engine: ReturnType<typeof useBuilderEngine>;
  initializer: ReturnType<typeof useBuilderInitializer>;
};

const BuilderContext = createContext<BuilderContextType | null>(null);

export function BuilderProvider({
  children,
  initialProjectId
}: {
  children: ReactNode;
  initialProjectId: string | null;
}) {
  const state = useBuilderState();
  const project = useProjectStore({
    files: state.files, steps: state.steps, llmMessages: state.llmMessages,
    setFiles: state.setFiles, setSteps: state.setSteps, setLlmMessages: state.setLlmMessages,
    initialProjectId: initialProjectId,
  });
  const runtime = useWebContainerRuntime(project.projectId);
  const engine = useBuilderEngine({
    steps: state.steps,
    llmMessages: state.llmMessages,
    files: state.files,
    setSteps: state.setSteps, setFiles: state.setFiles, setLlmMessages: state.setLlmMessages,
    runtime: runtime,
  });
  const initializer = useBuilderInitializer({
    setSteps: state.setSteps,
    setFiles: state.setFiles,
    setLlmMessages: state.setLlmMessages,
    initRuntime: runtime.initialize,
    scheduleInstall: runtime.scheduleInstall,
    createProject: project.createProject,
    runGeneration: engine.runGeneration,
    startGenerationUI: engine.startGenerationUI,
    stopGenerationUI: engine.stopGenerationUI,
    setError: engine.setGenerationError,
  });

  return (
    <BuilderContext.Provider value={{ state, project, runtime, engine, initializer }}>
      {children}
    </BuilderContext.Provider>
  );
}

export function useBuilderContext() {
  const context = useContext(BuilderContext);
  if (!context) {
    throw new Error("useBuilderContext must be used within a BuilderProvider");
  }
  return context;
}
