/**
 * Builder — the in-browser IDE (chat, editor, preview, terminal).
 * Ported from the Next.js /builder page.
 */
import JSZip from "jszip";
import { useEffect, useState, useRef, useCallback, Suspense, lazy } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileExplorer } from "@/components/editor/FileExplorer";
import {
  areFileTreesEqual,
  findFileByPath,
  readWebContainerTree,
} from "@/lib/webcontainer/filesystem/syncFileTree";
import { rebasePath } from "@/lib/utils/treeRename";
import { resizeTextarea } from "@/lib/utils";
import { toMountStructure } from "@/lib/utils/fileUtils";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { Loader } from "@/components/ui/Loader";
import {
  ArrowLeft, Check, AlertCircle, ArrowUp, FileCode2,
  Save, RefreshCw, Download, Eye, Code2, Terminal as TerminalIcon,
  PanelLeft, Pencil, Sun, Moon, FileJson, LogOut, Rocket,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { BoltMark } from "@/components/ui/BoltMark";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import { downloadRunLog } from "@/lib/builder/exportRunLog";

import { BuilderProvider, useBuilderContext } from "@/hooks/BuilderContext";
import { FileItem } from "@/types/fileViewer";
import { DeployDialog } from "@/components/builder/DeployDialog";

const CodeEditor = lazy(() => import("@/components/editor/CodeEditor"));
const Terminal = lazy(() => import("@/components/terminal/Terminal"));

export const Route = createFileRoute("/_authenticated/builder")({
  validateSearch: (search: Record<string, unknown>) => ({
    prompt: typeof search.prompt === "string" ? search.prompt : undefined,
    id: typeof search.id === "string" ? search.id : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Builder — Thunder AI" },
      { name: "description", content: "Build your app with the Thunder AI in-browser IDE." },
      { property: "og:title", content: "Builder — Thunder AI" },
      { property: "og:description", content: "Build your app with the Thunder AI in-browser IDE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BuilderPage,
});

function SaveStatusIndicator({ status }: { status: "idle" | "saving" | "saved" | "error" }) {
  if (status === "saving") return (
    <span className="flex items-center gap-1.5 text-xs text-text-tertiary">
      <span className="w-3 h-3 rounded-full border border-text-tertiary/40 border-t-text-secondary animate-spin" />
      Saving…
    </span>
  );
  if (status === "saved") return (
    <span className="flex items-center gap-1.5 text-xs text-success animate-fadeIn">
      <Check className="w-3 h-3" /> Saved
    </span>
  );
  if (status === "error") return (
    <span className="flex items-center gap-1.5 text-xs text-error">
      <AlertCircle className="w-3 h-3" /> Save failed
    </span>
  );
  return null;
}

function GenerationError({
  message,
  onRetry,
  onExportLog,
}: {
  message: string;
  onRetry: () => void;
  onExportLog?: () => void;
}) {
  return (
    <div className="mx-3 mt-2.5 mb-0 flex items-center gap-2.5 bg-st-sheet border border-error/35 rounded-xl px-3.5 py-2.5 text-xs shadow-xs">
      <div className="w-6 h-6 rounded-full bg-error/12 border border-error/25 flex items-center justify-center shrink-0">
        <AlertCircle className="w-3.5 h-3.5 text-error" />
      </div>
      <span className="text-st-ink flex-1 leading-relaxed">{message}</span>
      {onExportLog && (
        <button
          onClick={onExportLog}
          className="flex items-center gap-1.5 px-3 h-7 rounded-full bg-st-paper-2 hover:bg-st-paper-3 border border-st-line text-st-ink text-xs font-medium transition-colors shrink-0 cursor-pointer"
          title="Export run log JSON for debugging"
        >
          <FileJson className="w-3 h-3" /> Export log
        </button>
      )}
      <button
        onClick={onRetry}
        className="flex items-center gap-1.5 px-3 h-7 rounded-full bg-st-ink text-st-paper hover:shadow-[2px_2px_0_var(--st-volt-deep)] text-xs font-medium transition-all shrink-0 cursor-pointer"
      >
        <RefreshCw className="w-3 h-3" /> Retry
      </button>
    </div>
  );
}

function WorkspaceStateBadge({
  generating,
  runtimeStatus,
  isSlow,
  elapsedMs,
  hasError,
}: {
  generating: boolean;
  runtimeStatus: string;
  isSlow: boolean;
  elapsedMs: number;
  hasError: boolean;
}) {
  if (hasError || runtimeStatus === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-error/12 border border-error/30 text-xs font-medium text-error">
        <AlertCircle className="w-3 h-3" /> Error
      </span>
    );
  }
  if (generating) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-[var(--ide-accent-soft)] border border-[var(--ide-accent-border)] text-xs font-medium text-[var(--ide-accent-text)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--ide-accent-text)] animate-pulse" />
        Generating
      </span>
    );
  }
  if (runtimeStatus === "installing") {
    const secs = Math.floor(elapsedMs / 1000);
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full border text-xs font-medium ${
          isSlow
            ? "bg-warning/15 border-warning/35 text-warning"
            : "bg-st-paper-2 border-st-line text-st-ink-soft"
        }`}
      >
        <span className="w-2.5 h-2.5 rounded-full border border-current border-t-transparent animate-spin" />
        {isSlow ? `Slow install · ${secs}s` : `Installing deps${secs > 0 ? ` · ${secs}s` : ""}`}
      </span>
    );
  }
  if (runtimeStatus === "booting" || runtimeStatus === "starting") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-st-paper-2 border border-st-line text-xs font-medium text-st-ink-soft">
        <span className="w-2.5 h-2.5 rounded-full border border-st-ink/30 border-t-st-ink animate-spin" />
        {runtimeStatus === "booting" ? "Booting" : "Starting"}
      </span>
    );
  }
  if (runtimeStatus === "ready") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-full bg-success/12 border border-success/25 text-xs font-medium text-success">
        <span className="w-1.5 h-1.5 rounded-full bg-success" />
        Ready
      </span>
    );
  }
  return null;
}

function BuilderContent() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const search = Route.useSearch();
  const prompt = search.prompt || "";

  const { state, project, runtime, engine, initializer } = useBuilderContext();

  const [activeTab, setActiveTab] = useState<"code" | "preview" | "terminal">("preview");
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [showFileExplorer, setShowFileExplorer] = useState(true);
  const [userPrompt, setUserPrompt] = useState("");
  const [templateReady, setTemplateReady] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [leftPanePct, setLeftPanePct] = useState(32);
  const [isChatCollapsed, setIsChatCollapsed] = useState(false);
  const [deployDialogOpen, setDeployDialogOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"chat" | "workspace">("workspace");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    return window.localStorage.getItem("thunder:builder-theme") === "dark" ? "dark" : "light";
  });
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem("thunder:builder-theme", next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingSplit = useRef(false);

  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const loadedProjectIdRef = useRef<string | null>(null);
  const filesRef = useRef<FileItem[]>(state.files);
  const syncingFsRef = useRef(false);

  useEffect(() => {
    filesRef.current = state.files;
  }, [state.files]);

  useEffect(() => {
    if (!prompt && !project.projectId) navigate({ to: "/dashboard", replace: true });
  }, [prompt, project.projectId, navigate]);

  useEffect(() => {
    if (
      project.projectId &&
      !state.files.length &&
      !project.loading &&
      loadedProjectIdRef.current !== project.projectId
    ) {
      loadedProjectIdRef.current = project.projectId;
      project.loadProject(project.projectId);
    }
  }, [project.projectId, state.files.length, project.loading, project.loadProject]);

  useEffect(() => {
    if (
      project.projectId &&
      !project.loading &&
      state.files.length > 0 &&
      runtime.status === "idle"
    ) {
      runtime.initialize(toMountStructure(state.files));
      setTemplateReady(true);
    }
  }, [project.projectId, project.loading, state.files, runtime.status, runtime.initialize]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!project.projectId && prompt) {
      initializer.initialize(prompt).then(() => setTemplateReady(true));
    }
  }, [prompt, project.projectId, initializer.initialize]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (
      project.projectId &&
      loadedProjectIdRef.current === project.projectId &&
      !project.loading &&
      state.files.length === 0 &&
      state.llmMessages.length > 0 &&
      !templateReady &&
      !engine.generating
    ) {
      const fallbackUserPrompt = state.llmMessages.find(m => m.role === "user" && !m.content.startsWith("template:"))?.content;
      const initialPrompt = fallbackUserPrompt || state.llmMessages[0].content;
      initializer.initialize(initialPrompt, project.projectId).then(() => setTemplateReady(true));
    }
  }, [project.projectId, project.loading, state.files.length, state.llmMessages, templateReady, engine.generating, initializer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingSplit.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.min(60, Math.max(18, pct)));
    };
    const handleMouseUp = () => {
      if (isDraggingSplit.current) {
        isDraggingSplit.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  useEffect(() => {
    if (runtime.status === "ready" && !engine.generating && !engine.generationError) {
      setActiveTab("preview");
    }
  }, [runtime.status, engine.generating, engine.generationError]);

  const syncFromWebContainer = useCallback(async () => {
    const wc = runtime.webcontainer;
    if (
      !wc ||
      engine.generating ||
      (runtime.status !== "ready" && runtime.status !== "error") ||
      syncingFsRef.current
    ) {
      return;
    }

    syncingFsRef.current = true;
    try {
      const nextFiles = await readWebContainerTree(wc, filesRef.current);
      if (!areFileTreesEqual(filesRef.current, nextFiles)) {
        filesRef.current = nextFiles;
        state.setFiles(nextFiles);
        setSelectedFile((prev) => {
          if (!prev) return null;
          const match = findFileByPath(nextFiles, prev.path);
          if (!match || match.type !== "file") return null;
          return match.content !== prev.content ? match : prev;
        });
      }
    } catch {
      // Ignore transient filesystem reads while shell commands mutate folders.
    } finally {
      syncingFsRef.current = false;
    }
  }, [runtime.webcontainer, runtime.status, engine.generating, state.setFiles]);

  // Keep React file tree (Code explorer, autosave, Deploy) synced with terminal edits.
  useEffect(() => {
    if (runtime.status !== "ready" && runtime.status !== "error") return;
    if (!runtime.webcontainer || engine.generating) return;

    const interval = setInterval(() => {
      void syncFromWebContainer();
    }, 1500);

    return () => clearInterval(interval);
  }, [runtime.status, runtime.webcontainer, engine.generating, syncFromWebContainer]);

  useEffect(() => {
    if (activeTab === "code") {
      void syncFromWebContainer();
    }
  }, [activeTab, syncFromWebContainer]);

  const handleSendFollowUp = useCallback(() => {
    if (!userPrompt.trim() || engine.generating || !project.projectId) return;
    engine.generateFollowUp(userPrompt, project.projectId);
    setUserPrompt("");
    if (chatInputRef.current) chatInputRef.current.style.height = "auto";
  }, [userPrompt, engine, project.projectId]);

  const handleAskAiToFix = useCallback(
    (fixPrompt: string) => {
      if (engine.generating || !project.projectId) return;
      setMobilePane("chat");
      engine.generateFollowUp(fixPrompt, project.projectId);
    },
    [engine, project.projectId]
  );

  const handleFileContentChange = useCallback(
    (filePath: string, newContent: string) => {
      state.updateFileContent(filePath, newContent);
      runtime.writeFile(filePath, newContent);
      setSelectedFile((prev) => prev?.path === filePath ? { ...prev, content: newContent } : prev);
    },
    [state, runtime]
  );

  const handleRenameEntry = useCallback(
    (oldPath: string, newName: string): boolean => {
      const outcome = state.renameEntry(oldPath, newName);
      if (!outcome) return false;

      const { oldPath: normalizedOld, nextPath } = outcome;
      setSelectedFile((prev) => {
        if (!prev) return null;
        const rebased = rebasePath(prev.path, normalizedOld, nextPath);
        if (!rebased) return prev;
        return {
          ...prev,
          path: rebased,
          name: rebased.split("/").pop() || prev.name,
        };
      });

      if (runtime.webcontainer) {
        void runtime.renameFile(normalizedOld, nextPath).catch(() => {
          void syncFromWebContainer();
        });
      }
      return true;
    },
    [state, runtime, syncFromWebContainer]
  );

  const handleDownload = async () => {
    const zip = new JSZip();

    const addFilesToZip = (files: FileItem[], folder: JSZip) => {
      files.forEach((file) => {
        if (file.type === "folder") {
          const subFolder = folder.folder(file.name);
          if (subFolder && file.children) {
            addFilesToZip(file.children, subFolder);
          }
        } else {
          folder.file(file.name, file.content || "");
        }
      });
    };

    addFilesToZip(state.files, zip);

    try {
      const fallbackPrompt = state.llmMessages.find(m => m.role === "user" && !m.content.startsWith("template:"))?.content || prompt;
      const displayTitle = project.projectTitle || fallbackPrompt.split(" ").slice(0, 5).join(" ") || "Untitled";
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${displayTitle.replace(/\s+/g, "_")}_code.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error generating zip file", error);
    }
  };

  if (!prompt && !project.projectId) return null;

  const isLoading = project.loading || engine.generating;
  const fallbackPrompt = state.llmMessages.find(m => m.role === "user" && !m.content.startsWith("template:"))?.content || prompt;
  const displayTitle = project.projectTitle || fallbackPrompt.split(" ").slice(0, 5).join(" ") || "Untitled";

  const handleExportRunLog = useCallback(() => {
    downloadRunLog({
      projectId: project.projectId,
      projectTitle: displayTitle,
      prompt: fallbackPrompt,
      generationError: engine.generationError,
      runtimeStatus: runtime.status,
      runtimeError: runtime.error,
      installTelemetry: runtime.installTelemetry,
      builderEvents: engine.builderEvents,
      steps: state.steps,
      files: state.files,
      llmMessages: state.llmMessages,
    });
  }, [
    project.projectId,
    displayTitle,
    fallbackPrompt,
    engine.generationError,
    engine.builderEvents,
    runtime.status,
    runtime.error,
    runtime.installTelemetry,
    state.steps,
    state.files,
    state.llmMessages,
  ]);
  const isProjectReady = templateReady || (Boolean(project.projectId) && !project.loading && state.files.length > 0);
  const canSend = !!userPrompt.trim() && !isLoading && isProjectReady;
  const hasGeneratedArtifact = state.llmMessages.some(
    (m) => m.role === "assistant" && m.content.includes("<boltArtifact")
  );
  const handleRetryGeneration = () => {
    if (project.projectId) {
      void engine.retry(project.projectId);
    } else {
      void initializer.retry();
    }
  };

  const isDark = theme === "dark";

  return (
    <div className={`storm-workspace ${isDark ? "ide-dark" : ""} h-dvh min-h-0 bg-st-paper flex flex-col text-st-ink overflow-hidden select-none`}>
      <header className="h-13 bg-st-sheet/95 backdrop-blur-md border-b border-st-line flex items-center px-2.5 sm:px-3.5 gap-1.5 sm:gap-2.5 shrink-0 z-50">
        <button
          onClick={() => navigate({ to: "/dashboard" })}
          className="p-1.5 rounded-full text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer shrink-0"
          title="Back to workspace"
          aria-label="Back to workspace"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setIsChatCollapsed((v) => !v)}
          className={`hidden md:flex p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
            isChatCollapsed
              ? "bg-st-volt text-st-volt-ink border border-st-volt-ink/20"
              : "text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2"
          }`}
          title={isChatCollapsed ? "Show chat sidebar" : "Collapse chat sidebar"}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-2 shrink-0 border-r border-st-line pr-2 sm:pr-3 mr-0 sm:mr-0.5">
          <div className="w-7 h-7 rounded-lg bg-st-volt-ink border border-st-line-strong flex items-center justify-center shadow-[2px_2px_0_var(--st-volt)]">
            <BoltMark className="w-3 h-3.5" />
          </div>
          <span className="hidden sm:inline text-[15px] font-semibold text-st-ink tracking-tight">thunder</span>
          <span className="hidden sm:inline-flex items-center px-2 h-5 rounded-full bg-st-volt border border-st-volt-ink/20 text-[10px] font-semibold tracking-wide uppercase text-st-volt-ink">
            Studio
          </span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 flex-1 text-xs">
          {isEditingTitle ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                const trimmed = titleDraft.trim();
                if (trimmed) project.setProjectTitle(trimmed);
                setIsEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const trimmed = titleDraft.trim();
                  if (trimmed) project.setProjectTitle(trimmed);
                  setIsEditingTitle(false);
                } else if (e.key === "Escape") {
                  setIsEditingTitle(false);
                }
              }}
              autoFocus
              className="h-7 px-2.5 rounded-full bg-st-paper-2 border border-st-ink text-xs font-semibold text-st-ink outline-none max-w-[220px]"
            />
          ) : (
            <button
              onClick={() => {
                setTitleDraft(displayTitle);
                setIsEditingTitle(true);
              }}
              className="group flex items-center gap-1.5 text-st-ink font-semibold truncate max-w-[340px] hover:bg-st-paper-2 px-2 py-1 rounded-full transition-colors cursor-pointer"
              title="Rename project"
            >
              <span className="truncate">{displayTitle}</span>
              <Pencil className="w-3 h-3 text-st-ink-faint opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Stormpaper Segmented View Switcher */}
          <div className="hidden md:flex items-center gap-0.5 bg-st-paper-2 p-0.5 rounded-full border border-st-line mr-1">
            {(
              [
                { id: "preview" as const, label: "Preview", icon: Eye },
                { id: "code" as const, label: "Code", icon: Code2 },
              ]
            ).map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-1.5 px-3 h-7 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? "bg-st-ink text-st-paper shadow-xs"
                      : "text-st-ink-soft hover:text-st-ink"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              onClick={() => setActiveTab((prev) => (prev === "terminal" ? "preview" : "terminal"))}
              className={`flex items-center gap-1.5 px-3 h-7 rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeTab === "terminal"
                  ? "bg-st-ink text-st-paper shadow-xs"
                  : "text-st-ink-soft hover:text-st-ink"
              }`}
              title="Toggle terminal"
            >
              <TerminalIcon className="w-3 h-3" />
              <span>Terminal</span>
              {(runtime.status === "error" || runtime.installTelemetry.isSlow) && (
                <span className={`w-1.5 h-1.5 rounded-full ${runtime.status === "error" ? "bg-error" : "bg-warning"}`} />
              )}
            </button>
          </div>

          <WorkspaceStateBadge
            generating={engine.generating}
            runtimeStatus={runtime.status}
            isSlow={runtime.installTelemetry.isSlow}
            elapsedMs={runtime.installTelemetry.elapsedMs}
            hasError={Boolean(engine.generationError)}
          />
          {!engine.generating && <SaveStatusIndicator status={project.saveStatus} />}

          <button
            type="button"
            onClick={toggleTheme}
            className="w-8 h-8 rounded-full flex items-center justify-center text-st-ink-soft hover:text-st-ink bg-st-paper-2 hover:bg-st-paper-3 border border-st-line transition-colors cursor-pointer"
            title={isDark ? "Switch to Stormpaper Light theme" : "Switch to Storm Night Dark theme"}
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-st-volt" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleExportRunLog}
            disabled={!state.llmMessages.length && !state.files.length && !engine.generationError}
            className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-st-ink-soft hover:text-st-ink bg-st-paper-2 hover:bg-st-paper-3 border border-st-line disabled:opacity-35 disabled:cursor-not-allowed px-3 h-8 rounded-full transition-colors cursor-pointer"
            title="Export run trace JSON (prompt, files, events, errors)"
          >
            <FileJson className="w-3 h-3" /> Log
          </button>

          <button
            onClick={handleDownload}
            disabled={!state.files.length}
            title="Download ZIP"
            aria-label="Download ZIP"
            className="flex items-center justify-center gap-1.5 text-xs font-medium text-st-ink-soft hover:text-st-ink bg-st-paper-2 hover:bg-st-paper-3 border border-st-line disabled:opacity-35 disabled:cursor-not-allowed w-8 sm:w-auto px-0 sm:px-3 h-8 rounded-full transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            <span className="hidden sm:inline">Download</span>
          </button>

          <button
            onClick={project.saveProject}
            disabled={!state.files.length || project.saveStatus === "saving"}
            title="Save project"
            aria-label="Save project"
            className="flex items-center justify-center gap-1.5 text-xs font-medium text-st-ink-soft hover:text-st-ink bg-st-paper-2 hover:bg-st-paper-3 border border-st-line disabled:opacity-35 disabled:cursor-not-allowed w-8 sm:w-auto px-0 sm:px-3 h-8 rounded-full transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            type="button"
            onClick={() => setDeployDialogOpen(true)}
            disabled={!state.files.length || !project.projectId || engine.generating}
            title={
              project.deployment?.state === "READY"
                ? `Live at ${project.deployment.liveUrl}`
                : "Deploy website"
            }
            aria-label="Deploy website"
            className={`flex items-center justify-center gap-1.5 text-xs font-semibold disabled:opacity-35 disabled:cursor-not-allowed w-8 sm:w-auto px-0 sm:px-3.5 h-8 rounded-full transition-all cursor-pointer ${
              isDark
                ? "bg-st-volt text-st-volt-ink hover:shadow-[2px_2px_0_var(--st-storm)]"
                : "bg-st-ink text-st-paper hover:shadow-[2px_2px_0_var(--st-volt-deep)]"
            }`}
          >
            <Rocket className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            <span className="hidden sm:inline">
              {project.deployment?.state === "READY" ? "Deployed" : "Deploy"}
            </span>
            {project.deployment?.state === "READY" && (
              <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden />
            )}
          </button>

          <DeployDialog
            open={deployDialogOpen}
            onOpenChange={setDeployDialogOpen}
            projectId={project.projectId}
            projectTitle={displayTitle}
            files={state.files}
            deployment={project.deployment}
            onDeploymentChange={project.setDeployment}
            onSaveBeforeDeploy={async () => {
              await syncFromWebContainer();
              await project.saveProject();
            }}
            isDark={isDark}
          />

          <button
            type="button"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="w-8 h-8 rounded-full flex items-center justify-center text-st-ink-soft hover:text-st-ink bg-st-paper-2 hover:bg-st-paper-3 border border-st-line transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {engine.generationError && (
        <GenerationError
          message={engine.generationError}
          onExportLog={handleExportRunLog}
          onRetry={handleRetryGeneration}
        />
      )}

      {/* Mobile pane switcher (visible only on small screens) */}
      <div className="md:hidden flex items-center gap-1 px-2.5 py-1.5 bg-st-sheet border-b border-st-line shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane("chat")}
          className={`flex-1 h-7 px-1.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
            mobilePane === "chat"
              ? "bg-st-volt text-st-volt-ink border border-st-volt-ink/20"
              : "text-st-ink-soft hover:text-st-ink"
          }`}
        >
          Chat
        </button>
        {(
          [
            { id: "preview" as const, label: "Preview", icon: Eye },
            { id: "code" as const, label: "Code", icon: Code2 },
            { id: "terminal" as const, label: "Terminal", icon: TerminalIcon },
          ]
        ).map(({ id, label, icon: Icon }) => {
          const isActive = mobilePane === "workspace" && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setMobilePane("workspace");
              }}
              className={`flex-1 h-7 px-1.5 rounded-full text-[11.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive
                  ? "bg-st-volt text-st-volt-ink border border-st-volt-ink/20"
                  : "text-st-ink-soft hover:text-st-ink"
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
              {id === "terminal" && (runtime.status === "error" || runtime.installTelemetry.isSlow) && (
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${runtime.status === "error" ? "bg-error" : "bg-warning"}`} />
              )}
            </button>
          );
        })}
      </div>

      <div ref={splitContainerRef} className="flex-1 min-h-0 flex overflow-hidden relative bg-st-paper">
        {/* Left Rail — Chat-First Stream & Integrated Prompt Composer */}
        {!isChatCollapsed && (
          <aside
            style={{ "--left-pane-width": `${leftPanePct}%` } as React.CSSProperties}
            className={`${mobilePane === "chat" ? "flex w-full" : "hidden"} md:flex basis-full md:basis-[var(--left-pane-width)] md:w-auto min-w-0 md:min-w-[240px] md:max-w-[60%] shrink-0 grow-0 bg-st-paper flex-col overflow-hidden min-h-0`}
          >
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <ChatPanel
              messages={state.llmMessages}
              streamingText={engine.streamingText}
              generating={engine.generating}
              generationStage={engine.generationStage}
              builderEvents={engine.builderEvents}
              onOptionSelect={(option) => {
                if (project.projectId && !engine.generating) {
                  engine.generateFollowUp(option, project.projectId);
                }
              }}
            />
          </div>

          {/* Integrated Prompt Composer (Thunder Stormpaper, anchored in left column) */}
          <div className="shrink-0 p-3 pt-2">
            <div className={`
              flex flex-col gap-1.5 bg-st-sheet border rounded-2xl px-3.5 py-2.5 shadow-workspace
              transition-all duration-150
              ${engine.generationError
                ? "border-error/45 ring-1 ring-error/15"
                : "border-st-line-strong focus-within:border-st-ink"
              }
            `}>
              <div className="flex items-end gap-2">
                <textarea
                  ref={chatInputRef}
                  value={userPrompt}
                  onChange={(e) => {
                    setUserPrompt(e.target.value);
                    resizeTextarea(e.target, 120);
                  }}
                  placeholder={
                    isLoading ? "Generating…"
                      : !isProjectReady ? "Initializing project…"
                        : engine.generationError ? "Fix the error above, then continue…"
                          : "Ask Thunder to change or add anything…"
                  }
                  disabled={isLoading || !isProjectReady}
                  rows={1}
                  className="flex-1 bg-transparent text-sm text-st-ink placeholder:text-st-ink-faint outline-none resize-none max-h-[120px] overflow-y-auto overscroll-contain select-text disabled:opacity-40 leading-relaxed min-h-[24px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendFollowUp(); }
                  }}
                />

                <button
                  onClick={handleSendFollowUp}
                  disabled={!canSend}
                  className={`
                    w-8 h-8 rounded-full flex items-center justify-center shrink-0 self-end
                    transition-all duration-150 cursor-pointer
                    ${canSend
                      ? isDark
                        ? "bg-st-volt text-st-volt-ink hover:shadow-[2px_2px_0_var(--st-storm)] active:scale-95"
                        : "bg-st-ink text-st-paper hover:shadow-[2px_2px_0_var(--st-volt-deep)] active:scale-95"
                      : "bg-st-paper-2 text-st-ink-faint cursor-not-allowed opacity-60"
                    }
                  `}
                  title="Send (Enter)"
                >
                  {isLoading
                    ? <span className={`w-3 h-3 border rounded-full animate-spin ${isDark ? "border-st-volt-ink/30 border-t-st-volt-ink" : "border-st-ink/30 border-t-st-ink"}`} />
                    : <ArrowUp className="w-3.5 h-3.5" />
                  }
                </button>
              </div>
              <div className="flex items-center justify-between text-[10.5px] text-st-ink-faint pt-0.5">
                <span>Enter to strike · Shift + Enter for newline</span>
              </div>
            </div>
          </div>
          </aside>
        )}

        {/* Draggable Split Handle (desktop, double-click resets width) */}
        {!isChatCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize chat and preview panes"
            title="Drag to resize · Double-click to reset"
            onDoubleClick={() => setLeftPanePct(30)}
            onMouseDown={() => {
              isDraggingSplit.current = true;
              document.body.style.cursor = "col-resize";
              document.body.style.userSelect = "none";
            }}
            className="hidden md:flex w-3 shrink-0 cursor-col-resize items-center justify-center group relative"
          >
            <div className="w-px h-full bg-st-line/60 group-hover:bg-st-ink/40 transition-colors" />
            <div className="absolute w-1 h-8 rounded-full bg-st-line-strong opacity-0 group-hover:opacity-100 group-hover:bg-st-ink transition-all" />
          </div>
        )}

        {/* Right Canvas — Framed Workspace Window */}
        <div className={`${mobilePane === "workspace" ? "flex" : "hidden"} md:flex flex-1 min-w-0 min-h-0 p-2 md:p-2.5 ${isChatCollapsed ? "" : "md:pl-0"} flex-col overflow-hidden`}>
          <main className="flex-1 bg-st-sheet border border-st-line rounded-2xl shadow-workspace flex flex-col overflow-hidden min-w-0">
          {/* Secondary bar shown in Code/Terminal */}
          {activeTab !== "preview" && (
            <div className="h-9 bg-st-sheet border-b border-st-line px-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {activeTab === "code" && (
                  <button
                    type="button"
                    onClick={() => setShowFileExplorer((v) => !v)}
                    className={`flex items-center gap-1.5 px-2 h-6 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                      showFileExplorer
                        ? "bg-st-paper-2 text-st-ink"
                        : "text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2"
                    }`}
                    title="Toggle file explorer"
                  >
                    <PanelLeft className="w-3.5 h-3.5" />
                    <span className="md:hidden">Files</span>
                  </button>
                )}
                <span className="text-xs font-medium text-st-ink-soft truncate">
                  {activeTab === "terminal"
                    ? "Terminal"
                    : selectedFile
                      ? selectedFile.name
                      : "Code"}
                </span>
              </div>
            </div>
          )}

          <div className="flex-1 flex overflow-hidden relative min-h-0">
            {activeTab === "code" && showFileExplorer && (
              <>
                <div
                  onClick={() => setShowFileExplorer(false)}
                  className="md:hidden absolute inset-0 z-10 bg-st-ink/20 backdrop-blur-[1px]"
                  aria-hidden="true"
                />
                <aside className="absolute inset-y-0 left-0 z-20 w-64 max-w-[85%] bg-st-sheet border-r border-st-line shadow-lg flex flex-col overflow-hidden md:static md:z-auto md:w-56 md:max-w-none md:shrink-0 md:bg-st-paper/60 md:shadow-none">
                  <FileExplorer
                    files={state.files}
                    onFileSelect={(file) => {
                      setSelectedFile(file);
                      setActiveTab("code");
                      if (typeof window !== "undefined" && window.innerWidth < 768) {
                        setShowFileExplorer(false);
                      }
                    }}
                    selectedFilePath={selectedFile?.path}
                    onCreateFile={(name) => { state.createFile(name); runtime.writeFile(name, ""); }}
                    onCreateFolder={(name) => { state.createFolder(name); runtime.createDirectory(name); }}
                    onDeleteFile={(path) => {
                      state.deleteFile(path);
                      runtime.deleteFile(path);
                      setSelectedFile((prev) => prev?.path === path ? null : prev);
                    }}
                    onRename={handleRenameEntry}
                  />
                </aside>
              </>
            )}
            <div className="flex-1 overflow-hidden relative min-w-0">
            <div
              className={`absolute inset-0 transition-opacity duration-200 ${activeTab === "code"
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
                }`}
            >
              {selectedFile ? (
                <Suspense fallback={
                  <div className="h-full flex items-center justify-center text-text-tertiary">
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-text-tertiary/20 border-t-accent" />
                  </div>
                }>
                  <CodeEditor file={selectedFile} allFiles={state.files} onContentChange={handleFileContentChange} theme={theme} />
                </Suspense>
              ) : (
                <div className="h-full flex flex-col items-center justify-center gap-3 bg-st-paper text-st-ink-faint px-4">
                  <div className="w-10 h-10 rounded-xl bg-st-sheet border border-st-line flex items-center justify-center shadow-xs">
                    <FileCode2 className="w-4.5 h-4.5 text-st-ink-soft" />
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-medium text-st-ink-soft">No file selected</p>
                    <p className="text-[11px] text-st-ink-faint mt-0.5">Pick a file from the explorer</p>
                  </div>
                  {!showFileExplorer && (
                    <button
                      type="button"
                      onClick={() => setShowFileExplorer(true)}
                      className="md:hidden h-8 px-3.5 rounded-full bg-st-sheet border border-st-line text-xs font-medium text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer"
                    >
                      Browse files
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              className={`absolute inset-0 transition-opacity duration-200 ${activeTab === "preview"
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
                }`}
            >
              <PreviewFrame
                status={runtime.status}
                url={runtime.previewUrl}
                projectId={project.projectId}
                error={runtime.error}
                isGeneratingInitial={engine.generating && !hasGeneratedArtifact}
                generationError={engine.generationError}
                hasGeneratedArtifact={hasGeneratedArtifact}
                installTelemetry={runtime.installTelemetry}
                onRetryGeneration={handleRetryGeneration}
                onRetryInstall={() => { void runtime.retryInstall(); }}
                onRollback={() => { void runtime.rollbackDependencies(); }}
                onInspectLogs={() => setActiveTab("terminal")}
                onAskAiToFix={project.projectId ? handleAskAiToFix : undefined}
              />
            </div>

            <div
              className={`absolute inset-0 transition-opacity duration-200 ${activeTab === "terminal"
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
                }`}
            >
              <div className="h-full min-h-0">
              <Suspense fallback={
                <div className="h-full flex items-center justify-center bg-st-paper">
                  <Loader />
                </div>
              }>
                <Terminal
                  webContainer={runtime.webcontainer}
                  isVisible={activeTab === "terminal"}
                  theme={theme}
                  installLogs={runtime.installTelemetry.rawLogs}
                  devLogs={runtime.devLogs}
                  runtimeStatus={runtime.status}
                  runtimeError={runtime.error}
                  onAskAiToFix={project.projectId ? handleAskAiToFix : undefined}
                  isGenerating={engine.generating}
                />
              </Suspense>
              </div>
            </div>
            </div>
          </div>
        </main>
        </div>

      </div>
    </div>
  );
}

function BuilderProviderWrapper() {
  const search = Route.useSearch();
  const urlProjectId = search.id || null;

  return (
    <BuilderProvider initialProjectId={urlProjectId}>
      <BuilderContent />
    </BuilderProvider>
  );
}

function BuilderPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-st-paper flex items-center justify-center">
        <Loader />
      </div>
    }>
      <BuilderProviderWrapper />
    </Suspense>
  );
}
