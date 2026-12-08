/**
 * src/components/preview/PreviewFrame.tsx
 *
 * Renders the interactive preview environment of the generated app.
 *
 * Components:
 * - Frame Render: Uses iframe to present the dev server URL.
 * - Loading States: Manages visual loading transitions before ready.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle, AlertTriangle, ExternalLink, Monitor, RefreshCw,
  RotateCcw, Smartphone, Sparkles, Tablet, Terminal as TerminalIcon,
} from "lucide-react";
import { BoltMark } from "@/components/ui/BoltMark";
import { formatInstallStageLabel, type InstallTelemetry } from "@/lib/webcontainer/installDiagnostics";
import { ISOLATION_ERROR } from "@/hooks/useWebContainer";

type DeviceViewport = "desktop" | "tablet" | "mobile";

interface PreviewFrameProps {
  status: "idle" | "booting" | "installing" | "starting" | "ready" | "error" | "executing";
  url: string | null;
  projectId?: string | null;
  error?: string | null;
  isGeneratingInitial?: boolean;
  generationError?: string | null;
  hasGeneratedArtifact?: boolean;
  installTelemetry?: InstallTelemetry;
  onRetryGeneration?: () => void;
  onRetryInstall?: () => void;
  onRollback?: () => void;
  onInspectLogs?: () => void;
  onAskAiToFix?: (prompt: string) => void;
}

const PREVIEW_STAGES = [
  { status: "booting" as const, label: "Booting container" },
  { status: "installing" as const, label: "Installing dependencies" },
  { status: "starting" as const, label: "Starting dev server" },
  { status: "ready" as const, label: "Preview ready" },
];

const STATUS_ORDER: Record<string, number> = {
  idle: -1,
  booting: 0,
  installing: 1,
  executing: 1,
  starting: 2,
  ready: 3,
  error: -1,
};

export function PreviewFrame({
  status,
  url,
  projectId,
  error,
  isGeneratingInitial = false,
  generationError = null,
  hasGeneratedArtifact = true,
  installTelemetry,
  onRetryGeneration,
  onRetryInstall,
  onRollback,
  onInspectLogs,
  onAskAiToFix,
}: PreviewFrameProps) {
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [device, setDevice] = useState<DeviceViewport>("desktop");
  const [routeInput, setRouteInput] = useState("/");
  const [activeRoute, setActiveRoute] = useState("/");
  const prevStatusRef = useRef(status);
  const hadUrlRef = useRef(Boolean(url));

  useEffect(() => {
    const wasUpdating =
      prevStatusRef.current === "installing" ||
      prevStatusRef.current === "executing" ||
      prevStatusRef.current === "starting";
    if (url && hadUrlRef.current && wasUpdating && status === "ready") {
      setIframeLoaded(false);
      setIframeKey((prev) => prev + 1);
    }
    prevStatusRef.current = status;
    hadUrlRef.current = Boolean(url);
  }, [status, url]);

  const handleRefresh = () => {
    setIframeLoaded(false);
    setIframeKey((prev) => prev + 1);
  };

  const handleRouteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = routeInput.trim().startsWith("/") ? routeInput.trim() : `/${routeInput.trim()}`;
    setRouteInput(normalized);
    setActiveRoute(normalized);
    setIframeLoaded(false);
    setIframeKey((prev) => prev + 1);
  };

  const resolvedUrl = url
    ? `${url.replace(/\/$/, "")}${activeRoute === "/" ? "" : activeRoute}`
    : null;

  if (status === "error" && error === ISOLATION_ERROR) {
    return (
      <div className="h-full flex items-center justify-center bg-st-paper p-6">
        <div className="text-center max-w-sm w-full bg-st-sheet border border-st-line rounded-2xl p-6 shadow-workspace">
          <div className="w-10 h-10 rounded-xl bg-storm-soft flex items-center justify-center mx-auto mb-3">
            <ExternalLink className="w-5 h-5 text-storm" />
          </div>
          <p className="mb-1.5 text-sm font-semibold text-st-ink">Open the workspace in its own tab</p>
          <p className="text-xs text-st-ink-soft leading-relaxed mb-4">
            The live preview runs your app inside the browser, which needs a full tab. Your project is saved.
          </p>
          <button
            onClick={() => window.open(window.location.href, "_blank", "noopener")}
            className="st-btn h-8 px-4 text-xs cursor-pointer mx-auto"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
          </button>
        </div>
      </div>
    );
  }

  if (status === "error") {
    const summary = installTelemetry?.error?.summary || error || "Preview failed to load. Check the logs for details.";
    const failingPkg = installTelemetry?.error?.failingPackage;
    const fixPrompt = failingPkg
      ? `Fix the dependency installation error for package "${failingPkg}": ${summary}`
      : `Fix the preview startup error: ${summary}`;

    return (
      <div className="h-full flex items-center justify-center bg-st-paper p-6">
        <div className="text-center max-w-md w-full bg-st-sheet border border-st-line rounded-2xl p-6 shadow-workspace">
          <div className="w-10 h-10 rounded-xl bg-error/10 border border-error/20 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-5 h-5 text-error" />
          </div>
          <p className="mb-1.5 text-sm font-semibold text-st-ink">
            {installTelemetry?.stage === "error" ? "Dependency installation failed" : "Preview failed to start"}
          </p>
          {failingPkg && (
            <p className="mb-2">
              <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-error/12 border border-error/25 text-error">
                {failingPkg}
              </span>
            </p>
          )}
          <p className="text-xs text-st-ink-soft leading-relaxed mb-4">{summary}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onAskAiToFix && (
              <button
                onClick={() => onAskAiToFix(fixPrompt)}
                className="flex items-center gap-1.5 px-3.5 h-8 rounded-full bg-st-volt hover:bg-st-volt-deep border border-st-volt-ink/20 text-st-volt-ink text-xs font-medium transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Fix with AI
              </button>
            )}
            {onRetryInstall && (
              <button
                onClick={onRetryInstall}
                className="st-btn h-8 px-3.5 text-xs cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry install
              </button>
            )}
            {onRollback && installTelemetry?.canRollback && (
              <button
                onClick={onRollback}
                className="flex items-center gap-1.5 px-3 h-8 rounded-full bg-st-paper-2 hover:bg-st-volt border border-st-line text-st-ink hover:text-st-volt-ink text-xs font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Rollback deps
              </button>
            )}
            {onInspectLogs && (
              <button
                onClick={onInspectLogs}
                className="flex items-center gap-1.5 px-3 h-8 rounded-full bg-st-sheet hover:bg-st-paper-2 border border-st-line text-st-ink-soft hover:text-st-ink text-xs transition-colors cursor-pointer"
              >
                <TerminalIcon className="w-3.5 h-3.5" /> View logs
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (generationError && !hasGeneratedArtifact) {
    return (
      <div className="h-full flex items-center justify-center bg-st-paper p-6">
        <div className="text-center max-w-md w-full bg-st-sheet border border-st-line rounded-2xl p-6 shadow-workspace">
          <div className="w-10 h-10 rounded-xl bg-error/10 border border-error/20 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-5 h-5 text-error" />
          </div>
          <p className="mb-1.5 text-sm font-semibold text-st-ink">Generation failed</p>
          <p className="text-xs text-st-ink-soft leading-relaxed mb-4">{generationError}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRetryGeneration && (
              <button
                onClick={onRetryGeneration}
                className="st-btn h-8 px-3.5 text-xs cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry generation
              </button>
            )}
            {onInspectLogs && (
              <button
                onClick={onInspectLogs}
                className="flex items-center gap-1.5 px-3 h-8 rounded-full bg-st-paper-2 hover:bg-st-paper-3 border border-st-line text-st-ink-soft hover:text-st-ink text-xs transition-colors cursor-pointer"
              >
                <TerminalIcon className="w-3.5 h-3.5" /> View logs
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isBackgroundUpdating =
    Boolean(url) && (status === "installing" || status === "executing" || status === "starting");
  const isSlow = (status === "installing" || status === "executing") && installTelemetry?.isSlow;
  const elapsedSecs = installTelemetry?.elapsedMs ? Math.floor(installTelemetry.elapsedMs / 1000) : 0;

  if (!url || isGeneratingInitial) {
    const currentIndex = STATUS_ORDER[status] ?? -1;

    return (
      <div className="h-full relative overflow-hidden flex items-center justify-center text-st-ink-soft bg-st-paper p-6">
        <div aria-hidden className="st-sky absolute inset-0 opacity-50 pointer-events-none" />
        <div aria-hidden className="grid-bg absolute inset-0 opacity-45 pointer-events-none" />

        <div className="relative text-center max-w-[360px] w-full rounded-2xl bg-st-sheet/95 backdrop-blur-sm border border-st-line-strong shadow-workspace px-6 py-7">
          <div className="w-11 h-11 rounded-xl bg-st-volt-ink border border-st-line-strong flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_var(--st-volt)]">
            <BoltMark className="w-4 h-5 animate-pulse" />
          </div>

          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-st-ink-faint mb-1">
            Preparing live preview
          </p>
          <h2 className="text-xl font-medium tracking-tight text-st-ink mb-2">
            {isSlow ? (
              <>Still installing <span className="font-serif italic font-normal st-highlight">dependencies.</span></>
            ) : isGeneratingInitial ? (
              <>Striking your <span className="font-serif italic font-normal st-highlight">app together.</span></>
            ) : (
              <>Charging your <span className="font-serif italic font-normal st-highlight">workspace.</span></>
            )}
          </h2>

          <p className="mb-5 text-xs font-medium text-st-ink-soft flex items-center justify-center gap-2">
            <span className="w-3 h-3 rounded-full border-2 border-st-line-strong border-t-st-ink animate-spin shrink-0" />
            <span>
              {isGeneratingInitial && status === "ready"
                ? "Writing your app code…"
                : (
                  <>
                    {status === "idle" && "Waiting for files…"}
                    {status === "booting" && "Booting container environment…"}
                    {(status === "installing" || status === "executing") &&
                      `${formatInstallStageLabel(installTelemetry?.stage ?? "resolving")}…${elapsedSecs > 0 ? ` (${elapsedSecs}s)` : ""}`}
                    {status === "starting" && "Starting dev server…"}
                  </>
                )}
            </span>
          </p>

          {isSlow && (
            <div className="mb-4 p-2.5 rounded-xl bg-warning/10 border border-warning/25 text-[11px] text-warning flex flex-col items-center gap-2">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Network or package resolution is taking longer than usual.
              </span>
              <div className="flex items-center gap-2">
                {onInspectLogs && (
                  <button
                    onClick={onInspectLogs}
                    className="px-2.5 py-1 rounded-full bg-st-sheet border border-st-line text-st-ink cursor-pointer"
                  >
                    Inspect logs
                  </button>
                )}
                {onRetryInstall && (
                  <button
                    onClick={onRetryInstall}
                    className="px-2.5 py-1 rounded-full bg-st-volt border border-st-volt-ink/20 text-st-volt-ink cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5">
            {PREVIEW_STAGES.map((stage, i) => {
              const stageIndex = STATUS_ORDER[stage.status];
              const isDone = currentIndex > stageIndex;
              const isActive = currentIndex === stageIndex;

              return (
                <div key={stage.status} className="flex items-center gap-1.5">
                  <div
                    className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${isDone
                        ? "bg-success scale-100"
                        : isActive
                          ? "bg-st-volt border border-st-volt-ink scale-110 animate-pulse"
                          : "bg-st-paper-2 border border-st-line-strong scale-100"
                      }`}
                    title={stage.label}
                  />
                  {i < PREVIEW_STAGES.length - 1 && (
                    <div
                      className={`w-5 h-px transition-colors duration-300 ${isDone ? "bg-success/60" : "bg-st-line"
                        }`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-2.5">
            <p className="text-[10.5px] text-st-ink-faint">
              {PREVIEW_STAGES.map((s) => s.label).join(" → ")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const viewportWidthClass =
    device === "mobile" ? "w-[390px] max-w-full" : device === "tablet" ? "w-[768px] max-w-full" : "w-full";

  return (
    <div className="h-full flex flex-col bg-st-paper">
      {/* Preview Toolbar: Device Switcher, Route Bar, Reload & Open */}
      <div className="h-10 px-2 sm:px-3 bg-st-sheet border-b border-st-line flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center gap-0.5 bg-st-paper-2 p-0.5 rounded-full border border-st-line shrink-0">
          {([
            { id: "desktop" as const, label: "Desktop", icon: Monitor },
            { id: "tablet" as const, label: "Tablet", icon: Tablet },
            { id: "mobile" as const, label: "Mobile", icon: Smartphone },
          ]).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setDevice(id)}
              title={label}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                device === id
                  ? "bg-st-sheet text-st-ink shadow-xs"
                  : "text-st-ink-soft hover:text-st-ink"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>

        <form onSubmit={handleRouteSubmit} className="flex-1 min-w-0 max-w-sm">
          <input
            type="text"
            value={routeInput}
            onChange={(e) => setRouteInput(e.target.value)}
            aria-label="Preview route"
            className="w-full h-7 px-2 sm:px-3 rounded-full bg-st-paper-2 border border-st-line text-xs font-mono text-st-ink placeholder:text-st-ink-faint focus:outline-none focus:border-st-ink text-center"
          />
        </form>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleRefresh}
            className="p-1.5 rounded-full text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer"
            title="Reload preview"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              window.open(projectId ? `/preview?id=${projectId}` : "/preview", "_blank");
            }}
            className="p-1.5 rounded-full text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer"
            title="Open in new tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 bg-st-paper relative flex justify-center overflow-auto">
        {!iframeLoaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-st-paper z-10 animate-fadeIn">
            <div className="flex items-center gap-2 text-xs text-st-ink-soft">
              <div className="w-3.5 h-3.5 border border-st-line border-t-st-ink rounded-full animate-spin" />
              <span>Connecting preview…</span>
            </div>
          </div>
        )}
        {isBackgroundUpdating && (
          <div
            role="status"
            aria-live="polite"
            className={`absolute bottom-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full border shadow-workspace text-xs font-medium backdrop-blur-md ${
              isSlow
                ? "bg-st-sheet/95 border-warning/40 text-warning"
                : "bg-st-sheet/95 border-st-line text-st-ink"
            }`}
          >
            <div className="w-3 h-3 border border-current/30 border-t-current rounded-full animate-spin shrink-0" />
            <span>
              {status === "starting"
                ? "Updating preview…"
                : `${formatInstallStageLabel(installTelemetry?.stage ?? "resolving")}…${elapsedSecs > 0 ? ` (${elapsedSecs}s)` : ""}`}
            </span>
            {isSlow && onInspectLogs && (
              <button
                type="button"
                onClick={onInspectLogs}
                className="ml-1 underline underline-offset-2 text-[11px] text-st-ink cursor-pointer"
              >
                Logs
              </button>
            )}
          </div>
        )}
        <div className={`${viewportWidthClass} transition-all duration-200 ${device !== "desktop" ? "my-3 h-[calc(100%-1.5rem)] border border-st-line rounded-xl overflow-hidden shadow-workspace bg-st-sheet" : "h-full"}`}>
          <iframe
            key={iframeKey}
            width="100%"
            height="100%"
            src={resolvedUrl ?? url}
            title="Preview"
            className={`w-full h-full border-0 transition-opacity duration-300 ${iframeLoaded ? "opacity-100" : "opacity-0"}`}
            onLoad={() => setIframeLoaded(true)}
          />
        </div>
      </div>
    </div>
  );
}
