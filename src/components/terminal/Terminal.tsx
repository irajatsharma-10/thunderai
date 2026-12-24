/**
 * src/components/terminal/Terminal.tsx
 *
 * Integrated WebContainer shell (`jsh`) styled to match Thunder's
 * Stormpaper (light) and Storm Night (dark) themes.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Terminal as XTerm, type ITheme } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import type { WebContainer, WebContainerProcess } from "@webcontainer/api";
import { BoltMark } from "@/components/ui/BoltMark";
import { buildTerminalFixPrompt, stripAnsiCodes } from "@/lib/webcontainer/filesystem/syncFileTree";

import "xterm/css/xterm.css";

interface TerminalProps {
  webContainer?: WebContainer;
  isVisible?: boolean;
  theme?: "light" | "dark";
  installLogs?: string;
  devLogs?: string;
  runtimeStatus?: string;
  runtimeError?: string | null;
  onAskAiToFix?: (prompt: string) => void;
  isGenerating?: boolean;
}

const LIGHT_XTERM_THEME: ITheme = {
  background: "#f8f7f2",
  foreground: "#1d2230",
  cursor: "#2e5bd8",
  cursorAccent: "#f8f7f2",
  selectionBackground: "rgba(227, 239, 54, 0.45)",
  selectionForeground: "#1d2230",
  black: "#1d2230",
  red: "#c2362b",
  green: "#15803d",
  yellow: "#a16207",
  blue: "#2e5bd8",
  magenta: "#7e22ce",
  cyan: "#0e7490",
  white: "#e7e5dc",
  brightBlack: "#646b7d",
  brightRed: "#dc2626",
  brightGreen: "#16a34a",
  brightYellow: "#ca8a04",
  brightBlue: "#3b82f6",
  brightMagenta: "#9333ea",
  brightCyan: "#0891b2",
  brightWhite: "#ffffff",
};

const DARK_XTERM_THEME: ITheme = {
  background: "#12141a",
  foreground: "#eceef4",
  cursor: "#e7f14b",
  cursorAccent: "#12141a",
  selectionBackground: "rgba(110, 168, 254, 0.28)",
  selectionForeground: "#f8fafc",
  black: "#1b1f29",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#facc15",
  blue: "#7ab0ff",
  magenta: "#c084fc",
  cyan: "#38bdf8",
  white: "#d5dae6",
  brightBlack: "#7b8498",
  brightRed: "#fca5a5",
  brightGreen: "#86efac",
  brightYellow: "#fde047",
  brightBlue: "#93c5fd",
  brightMagenta: "#d8b4fe",
  brightCyan: "#7dd3fc",
  brightWhite: "#ffffff",
};

/** Detects whether initial `jsh` startup output contains a real prompt line. */
function hasShellPrompt(rawChunk: string): boolean {
  const clean = stripAnsiCodes(rawChunk);
  return clean.includes("~") || /(?:^|\s)[>$#]\s*$/.test(clean);
}

/** Filters noisy single-character ASCII spinner glyphs (`|`, `/`, `-`, `\`). */
function isAsciiSpinnerChunk(rawChunk: string): boolean {
  const clean = stripAnsiCodes(rawChunk).replace(/[\r\n\s]/g, "");
  return clean.length > 0 && /^[|\\/-]+$/.test(clean);
}

function TerminalLoadingSvg() {
  return (
    <div className="relative flex h-12 w-12 items-center justify-center">
      <svg
        className="h-12 w-12 animate-spin text-st-line-strong"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.5" />
        <path
          d="M44 24a20 20 0 0 0-20-20"
          stroke="var(--st-volt-deep)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute flex h-7 w-7 items-center justify-center rounded-lg bg-st-volt-ink shadow-[2px_2px_0_var(--st-volt)]">
        <BoltMark className="h-3.5 w-3" />
      </div>
    </div>
  );
}

export default function Terminal({
  webContainer,
  isVisible = true,
  theme = "light",
  installLogs = "",
  devLogs = "",
  runtimeStatus = "idle",
  runtimeError = null,
  onAskAiToFix,
  isGenerating = false,
}: TerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const shellProcessRef = useRef<WebContainerProcess | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const themeRef = useRef(theme);
  const [shellState, setShellState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    themeRef.current = theme;
    if (terminalRef.current) {
      terminalRef.current.options.theme = theme === "dark" ? DARK_XTERM_THEME : LIGHT_XTERM_THEME;
    }
  }, [theme]);

  const errorLogs = useMemo(() => {
    const sections: string[] = [];
    const cleanInstall = stripAnsiCodes(installLogs).trim();
    const cleanDev = stripAnsiCodes(devLogs).trim();
    if (cleanInstall) sections.push(cleanInstall);
    if (cleanDev) sections.push(cleanDev);
    return sections.join("\n\n");
  }, [installLogs, devLogs]);

  // Refit xterm whenever the Terminal tab becomes visible or shell becomes ready.
  useEffect(() => {
    if (!isVisible) return;
    const id = window.setTimeout(() => {
      try {
        fitAddonRef.current?.fit();
        const cols = terminalRef.current?.cols;
        const rows = terminalRef.current?.rows;
        if (cols && rows && shellProcessRef.current) {
          shellProcessRef.current.resize({ cols, rows });
        }
        if (shellState === "ready") {
          terminalRef.current?.focus();
        }
      } catch {
        // ignore fit errors before container layout
      }
    }, 60);
    return () => window.clearTimeout(id);
  }, [isVisible, shellState]);

  useEffect(() => {
    if (!webContainer || !containerRef.current) {
      setShellState("loading");
      return;
    }
    const containerElement = containerRef.current;
    setShellState("loading");

    const terminal = new XTerm({
      cursorBlink: true,
      cursorStyle: "bar",
      cursorWidth: 2,
      convertEol: true,
      fontSize: 12.5,
      lineHeight: 1.45,
      fontFamily: '"JetBrains Mono", "Fira Code", Menlo, Monaco, Consolas, monospace',
      scrollback: 5000,
      theme: themeRef.current === "dark" ? DARK_XTERM_THEME : LIGHT_XTERM_THEME,
    });

    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(containerElement);

    let disposed = false;
    let promptSeen = false;
    let bufferedStartup = "";
    let dataDisposable: { dispose: () => void } | undefined;
    let resizeTimeout: ReturnType<typeof setTimeout>;
    const readyFallbackTimer = setTimeout(() => {
      if (disposed || promptSeen) return;
      promptSeen = true;
      setShellState("ready");
      if (bufferedStartup) {
        terminal.write(bufferedStartup);
        bufferedStartup = "";
      }
    }, 5000);
    const initialFitTimeout = setTimeout(() => {
      if (disposed) return;
      try {
        fitAddon.fit();
      } catch {
        // ignore fit errors before container layout
      }
    }, 50);

    terminalRef.current = terminal;
    fitAddonRef.current = fitAddon;

    const accentCode = themeRef.current === "dark" ? "\x1b[33m" : "\x1b[34m";
    terminal.writeln(`${accentCode}Thunder Terminal\x1b[0m \x1b[90m— WebContainer shell\x1b[0m`);
    terminal.writeln(
      "\x1b[90mFiles and folders created here sync automatically to the Code tab (run `ls` to view).\x1b[0m",
    );
    terminal.writeln("");

    const startShell = async () => {
      try {
        const shellProcess = await webContainer.spawn("jsh", {
          terminal: {
            cols: terminal.cols,
            rows: terminal.rows,
          },
        });

        if (disposed) {
          shellProcess.kill();
          return;
        }

        shellProcessRef.current = shellProcess;

        const pipePromise = shellProcess.output.pipeTo(
          new WritableStream({
            write(data) {
              if (disposed) return;
              if (!promptSeen) {
                if (isAsciiSpinnerChunk(data)) {
                  return;
                }
                bufferedStartup += data;
                if (hasShellPrompt(bufferedStartup)) {
                  promptSeen = true;
                  clearTimeout(readyFallbackTimer);
                  terminal.write(bufferedStartup);
                  bufferedStartup = "";
                  setShellState("ready");
                }
                return;
              }
              terminal.write(data);
            },
          }),
        );

        const writer = shellProcess.input.getWriter();

        dataDisposable = terminal.onData((data) => {
          writer.write(data);
        });

        shellProcess.exit.then((code: number) => {
          if (!disposed) {
            terminal.writeln("");
            terminal.writeln(`\x1b[33mShell exited with code ${code}\x1b[0m`);
          }
        });

        pipePromise.catch(() => {});
      } catch (error) {
        console.error(error);
        if (!disposed) {
          clearTimeout(readyFallbackTimer);
          setShellState("error");
          terminal.writeln("\x1b[31mFailed to start WebContainer shell.\x1b[0m");
        }
      }
    };

    startShell();

    resizeObserverRef.current = new ResizeObserver(() => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        if (disposed) return;
        try {
          fitAddon.fit();
          if (shellProcessRef.current) {
            shellProcessRef.current.resize({
              cols: terminal.cols,
              rows: terminal.rows,
            });
          }
        } catch {
          // ignore resize errors when hidden
        }
      }, 100);
    });

    resizeObserverRef.current.observe(containerElement);

    const handleFocus = () => terminal.focus();
    containerElement.addEventListener("click", handleFocus);

    return () => {
      disposed = true;
      clearTimeout(resizeTimeout);
      clearTimeout(initialFitTimeout);
      clearTimeout(readyFallbackTimer);
      dataDisposable?.dispose();
      resizeObserverRef.current?.disconnect();
      containerElement.removeEventListener("click", handleFocus);

      try {
        shellProcessRef.current?.kill();
      } catch {
        // ignore kill error on unmount
      }

      terminal.dispose();
      containerElement.innerHTML = "";

      terminalRef.current = null;
      fitAddonRef.current = null;
      shellProcessRef.current = null;
    };
  }, [webContainer]);

  const hasError = runtimeStatus === "error" || Boolean(runtimeError);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-st-paper text-st-ink">
      {/* Stormpaper / Storm Night header */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-st-line bg-st-sheet px-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-st-volt-ink shadow-[1.5px_1.5px_0_var(--st-volt)] shrink-0">
            <BoltMark className="h-2.5 w-2" />
          </div>
          <span className="text-xs font-semibold text-st-ink">Shell</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-st-line bg-st-paper-2 px-2 h-5 text-[10.5px] font-medium text-st-ink-soft">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                shellState === "error"
                  ? "bg-error"
                  : shellState === "ready"
                    ? "bg-success"
                    : "bg-st-volt-deep animate-pulse"
              }`}
            />
            {shellState === "error"
              ? "Unavailable"
              : shellState === "ready"
                ? "jsh ready"
                : "Starting"}
          </span>
        </div>

        {hasError && onAskAiToFix && (
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onAskAiToFix(buildTerminalFixPrompt(runtimeError, errorLogs))}
            className="inline-flex items-center gap-1.5 h-6 px-3 rounded-full bg-st-volt text-st-volt-ink border border-st-volt-ink/20 hover:shadow-[2px_2px_0_var(--st-ink)] text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-40"
          >
            <Sparkles className="w-3 h-3" />
            <span>Ask AI to Fix</span>
          </button>
        )}
      </div>

      {/* Terminal body */}
      <div className="relative flex-1 min-h-0 p-3">
        <div
          ref={containerRef}
          className={`h-full w-full transition-opacity duration-200 ${
            shellState === "ready" ? "opacity-100" : "opacity-0"
          }`}
        />

        {shellState === "loading" && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-st-paper text-center px-4"
          >
            <TerminalLoadingSvg />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-st-ink">Starting Thunder shell</p>
              <p className="text-[11px] text-st-ink-faint">
                Connecting to the in-browser WebContainer runtime…
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
