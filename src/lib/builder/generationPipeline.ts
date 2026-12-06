/**
 * src/lib/builder/generationPipeline.ts
 *
 * Core engine orchestrating the end-to-end AI file generation process.
 *
 * Components:
 * - Virtual FS Utilities: Helpers like `buildMountStructure` and `findFileContent` manage the in-memory representation.
 * - Incremental Processing: `processAction` applies real-time file updates to the UI's file tree without blocking execution.
 * - Finalization: `finalize` commits changes by merging `package.json`, mounting the virtual file tree to the WebContainer, and installing dependencies.
 * - Pipeline Entry: `generationPipeline` serves as the legacy entry point orchestrating parsing and finalization.
 */
import type { FileSystemTree } from "@webcontainer/api";
import { BuilderEvent } from "@/types/builderEvents";
import { ParsedAction } from "@/lib/ai/parser/incrementalParser";
import { parseAiResponse } from "@/lib/ai/parser/aiResponseParser";
import { isInfrastructureFile } from "@/lib/builder/infrastructureGuard";
import { mergeFileIntoTree } from "@/lib/utils/treeMerger";
import { declareImportedPackages, mergePackageJson, normalizeProjectPath } from "./packageMerger";
import { ChatMessage } from "@/types/chat";
import { FileItem } from "@/types/fileViewer";
import { Step, StepType } from "@/types/steps";
import { BuilderRuntime } from "@/types/runtime";

export interface PipelineContext {
  runtime: BuilderRuntime;
  setSteps: React.Dispatch<React.SetStateAction<Step[]>>;
  setFiles: React.Dispatch<React.SetStateAction<FileItem[]>>;
  setLlmMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onEvent: (event: BuilderEvent) => void;
}

interface ProjectFile {
  path: string;
  content: string;
}

function buildMountStructure(files: ProjectFile[]): FileSystemTree {
  const structure: FileSystemTree = {};

  for (const file of files) {
    const parts = file.path.split("/");
    let directory = structure;

    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index];
      const isFile = index === parts.length - 1;

      if (isFile) {
        directory[part] = { file: { contents: file.content } };
        continue;
      }

      const node = directory[part];
      if (!node || !("directory" in node)) {
        directory[part] = { directory: {} };
      }

      directory = (directory[part] as { directory: FileSystemTree }).directory;
    }
  }

  return structure;
}

function findFileContent(files: FileItem[], filePath: string): string | undefined {
  for (const file of files) {
    if (file.path === `/${filePath}`) return file.content;
    if (file.children) {
      const match = findFileContent(file.children, filePath);
      if (match !== undefined) return match;
    }
  }

  return undefined;
}

function addStep(
  setSteps: PipelineContext["setSteps"],
  title: string,
  filePath: string,
  content: string
) {
  setSteps((previous) => {
    const id = previous.reduce((max, step) => Math.max(max, step.id), 0) + 1;

    return [
      ...previous,
      {
        id,
        title,
        description: "",
        type: StepType.CreateFile,
        status: "completed",
        code: content,
        path: filePath,
      },
    ];
  });
}

function toProjectFiles(steps: Step[]): ProjectFile[] {
  const files = new Map<string, string>();

  for (const step of steps) {
    if (step.type !== StepType.CreateFile || !step.path || step.code === undefined) {
      continue;
    }

    const filePath = normalizeProjectPath(step.path);
    if (filePath === "package.json" || filePath === "package-lock.json") continue;
    if (isInfrastructureFile(filePath)) continue;

    files.set(filePath, step.code);
  }

  return Array.from(files, ([path, content]) => ({ path, content }));
}

async function syncPackageFiles(ctx: PipelineContext) {
  const packageJson = await ctx.runtime.readFile("package.json").catch(() => null);
  const packageLock = await ctx.runtime.readFile("package-lock.json").catch(() => null);

  ctx.setFiles((previous) => {
    let next = previous;
    if (packageJson) next = mergeFileIntoTree(next, "package.json", packageJson);
    if (packageLock) next = mergeFileIntoTree(next, "package-lock.json", packageLock);
    return next;
  });
}

export async function processAction(
  action: ParsedAction,
  writtenFiles: Set<string>,
  ctx: PipelineContext
): Promise<void> {
  if (action.type !== "file" || !action.filePath) {
    return;
  }

  const filePath = normalizeProjectPath(action.filePath);
  if (filePath === "package-lock.json" || isInfrastructureFile(filePath)) return;

  let content = action.content;

  if (filePath === "package.json") {
    ctx.setFiles((previous) => {
      const existing = findFileContent(previous, filePath) ?? "{}";

      try {
        content = mergePackageJson(existing, action.content).content;
      } catch (error) {
        console.warn("Ignoring invalid package.json update", error);
      }

      return mergeFileIntoTree(previous, filePath, content);
    });
  } else {
    ctx.setFiles((previous) => mergeFileIntoTree(previous, filePath, content));
  }

  addStep(ctx.setSteps, `Update ${filePath}`, filePath, content);
  writtenFiles.add(filePath);
  ctx.onEvent({ type: "file_created", timestamp: Date.now(), filePath });
}

export async function finalize(
  aiSteps: Step[],
  fullResponse: string,
  writtenFiles: Set<string>,
  ctx: PipelineContext
): Promise<void> {
  for (const step of aiSteps) {
    if (step.type !== StepType.CreateFile || !step.path) continue;

    const filePath = normalizeProjectPath(step.path);
    if (writtenFiles.has(filePath)) continue;

    await processAction(
      { type: "file", filePath, content: step.code ?? "" },
      writtenFiles,
      ctx
    );
  }

  const packageSteps = aiSteps.filter(
    (step) =>
      step.type === StepType.CreateFile &&
      step.path &&
      normalizeProjectPath(step.path) === "package.json" &&
      step.code !== undefined
  );
  const packageStep = packageSteps[packageSteps.length - 1];

  let packageJson: string | null = null;
  let dependenciesChanged = false;

  if (packageStep?.code !== undefined) {
    const existing = await ctx.runtime.readFile("package.json");
    const result = mergePackageJson(existing, packageStep.code);
    packageJson = result.content;
    dependenciesChanged = result.dependenciesChanged;
    ctx.setFiles((previous) => mergeFileIntoTree(previous, "package.json", packageJson!));
  }

  const files = toProjectFiles(aiSteps);

  // Dependency safety net: any package the generated code imports gets
  // declared in package.json BEFORE install, so the preview never hits
  // "Failed to resolve import".
  const baseManifest = packageJson ?? (await ctx.runtime.readFile("package.json").catch(() => null));
  if (baseManifest) {
    const declared = declareImportedPackages(baseManifest, files);
    if (declared.added.length > 0) {
      console.log("[Pipeline] auto-declared packages:", declared.added);
      packageJson = declared.content;
      dependenciesChanged = true;
      ctx.setFiles((previous) => mergeFileIntoTree(previous, "package.json", packageJson!));
    }
  }

  const filesWithoutPkg = files.filter((f) => f.path !== "package.json");
  files.length = 0;
  files.push(...filesWithoutPkg);
  if (packageJson) files.push({ path: "package.json", content: packageJson });

  const previewIsRunning = ctx.runtime.status === "ready";

  if (files.length > 0) {
    console.time("[Pipeline] mount");
    console.log("[Pipeline] mounting", files.length, "files");
    if (previewIsRunning && !dependenciesChanged && files.length <= 15) {
      // Write styles/hooks/lib modules before components/pages so Vite HMR
      // never resolves an import before a newly created module exists on disk.
      const rank = (p: string) => {
        if (/\.(css|scss)$/.test(p)) return 0;
        if (/(^|\/)(types|lib|utils|hooks|config|services|store)\//.test(p)) return 1;
        if (/(^|\/)components\//.test(p)) return 2;
        return 3;
      };
      const ordered = [...files].sort((a, b) => rank(a.path) - rank(b.path));
      for (const file of ordered) {
        await ctx.runtime.writeFile(file.path, file.content);
      }
    } else {
      const tree = buildMountStructure(files);
      await ctx.runtime.mount(tree);
    }
    console.timeEnd("[Pipeline] mount");
  }

  console.log(
    "[Pipeline] dependenciesChanged:",
    dependenciesChanged
  );
  console.log(
    "[Pipeline] runtime status:",
    ctx.runtime.status
  );

  if (!previewIsRunning || dependenciesChanged) {
    ctx.onEvent({ type: "shell_action", timestamp: Date.now(), command: "npm install" });
    await ctx.runtime.scheduleInstall();
    await syncPackageFiles(ctx);
  }

  ctx.setLlmMessages((previous) => [
    ...previous,
    { role: "assistant", content: fullResponse },
  ]);
  ctx.onEvent({ type: "generation_complete", timestamp: Date.now(), fileCount: files.length });
}

export interface GenerationPipelineParams {
  response: string;
  steps: Step[];
  runtime: BuilderRuntime;
  setSteps: React.Dispatch<React.SetStateAction<Step[]>>;
  setFiles: React.Dispatch<React.SetStateAction<FileItem[]>>;
  setLlmMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onEvent?: (event: BuilderEvent) => void;
}

export async function generationPipeline({
  response,
  steps,
  runtime,
  setSteps,
  setFiles,
  setLlmMessages,
  onEvent = () => {},
}: GenerationPipelineParams): Promise<void> {
  const writtenFiles = new Set<string>();
  const ctx: PipelineContext = {
    runtime,
    setSteps,
    setFiles,
    setLlmMessages,
    onEvent,
  };
  const { aiSteps } = parseAiResponse(response, steps);

  for (const step of aiSteps) {
    if (step.type !== StepType.CreateFile || !step.path) continue;
    await processAction(
      { type: "file", filePath: step.path, content: step.code ?? "" },
      writtenFiles,
      ctx
    );
  }

  await finalize(aiSteps, response, writtenFiles, ctx);
}
