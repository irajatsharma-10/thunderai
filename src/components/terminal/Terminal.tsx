/**
 * src/components/terminal/Terminal.tsx
 *
 * Integrated shell environment using XTerm.js.
 *
 * Components:
 * - Terminal Emulator: Attaches XTerm to a WebContainer process.
 */
"use client";

import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import type { WebContainer, WebContainerProcess } from "@webcontainer/api";

import "xterm/css/xterm.css";

interface TerminalProps {
  webContainer?: WebContainer;
}

export default function Terminal({ webContainer }: TerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const terminalRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  const shellProcessRef = useRef<WebContainerProcess | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    if (!webContainer || !containerRef.current) return;
    const containerElement = containerRef.current;

    const terminal = new XTerm({
      cursorBlink: true,
      cursorStyle: "block",
      convertEol: true,

      fontSize: 13,
      lineHeight: 1.3,
      fontFamily:
        'JetBrains Mono, Fira Code, Menlo, Monaco, Consolas, monospace',

      scrollback: 5000,
      allowTransparency: true,

      theme: {
        background: "#020617",
        foreground: "#e2e8f0",

        cursor: "#38bdf8",

        black: "#0f172a",
        red: "#ef4444",
        green: "#22c55e",
        yellow: "#eab308",
        blue: "#3b82f6",
        magenta: "#d946ef",
        cyan: "#06b6d4",
        white: "#f8fafc",

        brightBlack: "#334155",
        brightRed: "#f87171",
        brightGreen: "#4ade80",
        brightYellow: "#facc15",
        brightBlue: "#60a5fa",
        brightMagenta: "#e879f9",
        brightCyan: "#22d3ee",
        brightWhite: "#ffffff",
      },
    });

    const fitAddon = new FitAddon();

    terminal.loadAddon(fitAddon);

    terminal.open(containerRef.current);

    let disposed = false;
    let dataDisposable: { dispose: () => void } | undefined;
    let resizeTimeout: NodeJS.Timeout;
    const initialFitTimeout = setTimeout(() => {
      if (disposed) return;
      try {
        fitAddon.fit();
      } catch (e) {
        console.warn("Failed to fit terminal:", e);
      }
    }, 50);

    terminal.focus();

    terminalRef.current = terminal;
    fitAddonRef.current = fitAddon;

    terminal.writeln("");
    terminal.writeln(
      "\x1b[36m⚡ Thunder Terminal — WebContainer Ready\x1b[0m"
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
              terminal.write(data);
            },
          })
        );

        const writer = shellProcess.input.getWriter();

        dataDisposable = terminal.onData((data) => {
          writer.write(data);
        });

        shellProcess.exit.then((code: number) => {
          if (!disposed) {
            terminal.writeln("");
            terminal.writeln(
              `\x1b[33mShell exited with code ${code}\x1b[0m`
            );
          }
        });

        pipePromise.catch(() => { });
      } catch (error) {
        console.error(error);

        terminal.writeln("");
        terminal.writeln(
          "\x1b[31mFailed to start WebContainer shell.\x1b[0m"
        );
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
        } catch { }
      }, 100);
    });

    resizeObserverRef.current.observe(containerRef.current);

    const handleFocus = () => terminal.focus();

    containerRef.current.addEventListener("click", handleFocus);

    return () => {
      disposed = true;

      clearTimeout(resizeTimeout);
      clearTimeout(initialFitTimeout);

      dataDisposable?.dispose();

      resizeObserverRef.current?.disconnect();

      containerElement?.removeEventListener(
        "click",
        handleFocus
      );

      try {
        shellProcessRef.current?.kill();
      } catch { }

      terminal.dispose();

      if (containerElement) {
        containerElement.innerHTML = "";
      }

      terminalRef.current = null;
      fitAddonRef.current = null;
      shellProcessRef.current = null;
    };
  }, [webContainer]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <div className="absolute inset-x-0 top-0 flex h-8 items-center border-b border-slate-800 bg-slate-900 px-3">
        <div className="mr-2 h-3 w-3 rounded-full bg-red-500" />
        <div className="mr-2 h-3 w-3 rounded-full bg-yellow-500" />
        <div className="mr-2 h-3 w-3 rounded-full bg-green-500" />
        <span className="ml-2 text-xs text-slate-400">
          Terminal
        </span>
      </div>

      <div
        ref={containerRef}
        className="h-full w-full pt-8"
      />
    </div>
  );
}