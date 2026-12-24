/**
 * src/hooks/useWebContainerRuntime.ts
 *
 * Runtime manager for WebContainer lifecycles.
 *
 * Components:
 * - Lifecycle Engine: Manages booting, dependency installation, and server startup bounds.
 * - Process Manager: Handles starting/stopping npm dev servers and scheduling dirty dependency installs.
 * - Synchronization: Coordinates with `PreviewChannel` to relay runtime states across tabs.
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type FileSystemTree,
  type WebContainerProcess,
} from "@webcontainer/api";
import { useWebContainerBoot } from "./useWebContainer";
import { captureOutput, waitForExit, withTimeout, MAX_LOG_LENGTH } from "../lib/webcontainer/ProcessManager";
import * as FileSystem from "@/lib/webcontainer/filesystem/containerFileSystem";
import { usePreviewHost } from "@/lib/preview/PreviewChannel";
import {
  detectInstallStage,
  diffAddedPackages,
  INITIAL_INSTALL_TELEMETRY,
  INSTALL_TIMEOUT_MS,
  MAX_DIAGNOSTIC_LOG_LENGTH,
  parseInstallError,
  SLOW_INSTALL_THRESHOLD_MS,
  type InstallStage,
  type InstallTelemetry,
} from "@/lib/webcontainer/installDiagnostics";
import {
  deleteCachedPackageSnapshot,
  loadCachedPackageSnapshot,
  saveCachedPackageSnapshot,
} from "@/lib/webcontainer/packageCache";


export type RuntimeStatus =
  | "idle"
  | "booting"
  | "installing"
  | "starting"
  | "ready"
  | "error";

const DEV_SERVER_TIMEOUT_MS = 60_000;
const STOP_TIMEOUT_MS = 5_000;

const toAbsolute = (path: string) => (path.startsWith("/") ? path : `/${path}`);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function generateDependencyFingerprint(packageJsonContent: string): string {
  try {
    const pkg = JSON.parse(packageJsonContent);
    const deps = pkg.dependencies || {};
    const devDeps = pkg.devDependencies || {};

    const serialize = (obj: Record<string, unknown>) =>
      Object.keys(obj)
        .sort()
        .map((key) => `${key}@${obj[key]}`)
        .join(",");

    return `deps:${serialize(deps)}|devDeps:${serialize(devDeps)}`;
  } catch {
    return `invalid-${Date.now()}`;
  }
}
export function useWebContainerRuntime(projectId: string | null) {
  const { webcontainer, error: bootError } = useWebContainerBoot();
  const webcontainerRef = useRef(webcontainer);

  useEffect(() => {
    webcontainerRef.current = webcontainer;
  }, [webcontainer]);

  const [status, setStatus] = useState<RuntimeStatus>("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [devLogs, setDevLogs] = useState("");
  const [installTelemetry, setInstallTelemetry] = useState<InstallTelemetry>(INITIAL_INSTALL_TELEMETRY);
  usePreviewHost(projectId, { status, previewUrl, error: runtimeError });

  // A failed boot must never leave the preview spinning on "Booting".
  useEffect(() => {
    if (!bootError) return;
    setRuntimeError(bootError);
    setStatus("error");
  }, [bootError]);

  const hasInitializedRef = useRef(false);
  const dependencyDirtyRef = useRef(false);
  const lastFingerprintRef = useRef<string | null>(null);
  const lastGoodPackageJsonRef = useRef<string | null>(null);
  const installPromiseRef = useRef<Promise<void> | null>(null);
  const devProcessRef = useRef<WebContainerProcess | null>(null);
  const installProcessRef = useRef<WebContainerProcess | null>(null);

  // Persist lightweight project health so /dashboard reflects real build/dependency status
  useEffect(() => {
    if (!projectId || typeof window === "undefined") return;
    try {
      const health =
        status === "ready"
          ? "ready"
          : status === "error"
            ? installTelemetry.stage === "error"
              ? "dep_error"
              : "needs_attention"
            : null;
      if (health) {
        window.localStorage.setItem(
          `thunder:project-health:${projectId}`,
          JSON.stringify({ status: health, updatedAt: Date.now() })
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [projectId, status, installTelemetry.stage]);

  // Elapsed time & slow-network ticker while installing
  useEffect(() => {
    if (status !== "installing") return;
    const interval = setInterval(() => {
      setInstallTelemetry((prev) => {
        if (!prev.startedAt) return prev;
        const elapsedMs = Date.now() - prev.startedAt;
        return {
          ...prev,
          elapsedMs,
          isSlow: elapsedMs >= SLOW_INSTALL_THRESHOLD_MS,
        };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [status]);

  const initQueueRef = useRef<FileSystemTree | null>(null);
  const initOptionsRef = useRef<{ deferInstallAndStart?: boolean } | undefined>(undefined);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const initResolveRef = useRef<(() => void) | null>(null);

  const resolveInit = useCallback(() => {
    initResolveRef.current?.();
    initResolveRef.current = null;
    initPromiseRef.current = null;
  }, []);

  const mount = useCallback(async (tree: FileSystemTree) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");

    await container.mount(tree);
  }, []);

  const stopDevServer = useCallback(async () => {
    const process = devProcessRef.current;
    if (!process) return;

    devProcessRef.current = null;
    process.kill();

    await Promise.race([
      process.exit.catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, STOP_TIMEOUT_MS)),
    ]);
  }, []);

  const restoreCachedDependencies = useCallback(
    async (
      container: NonNullable<typeof webcontainer>,
      snapshot: Uint8Array,
      packageLockJson?: string
    ) => {
      await container.fs.mkdir("/node_modules", { recursive: true });
      await container.mount(snapshot.slice(), { mountPoint: "node_modules" });

      if (packageLockJson) {
        const hasLock = await container.fs
          .readFile("/package-lock.json", "utf-8")
          .then(() => true)
          .catch(() => false);
        if (!hasLock) {
          await container.fs.writeFile("/package-lock.json", packageLockJson);
        }
      }

      const chmodProc = await container.spawn("jsh", [
        "-c",
        "chmod +x node_modules/.bin/* 2>/dev/null || true",
      ]);
      await chmodProc.exit.catch(() => undefined);

      const entries = await container.fs.readdir("/node_modules");
      if (entries.length === 0) {
        throw new Error("Cached node_modules snapshot was empty");
      }
    },
    []
  );

  const startDevServer = useCallback(
    async (
      container: NonNullable<typeof webcontainer>,
      options?: { preservePreviewUrl?: boolean }
    ) => {
      setStatus("starting");
      setDevLogs("");
      if (!options?.preservePreviewUrl) {
        previewUrlRef.current = null;
        setPreviewUrl(null);
      }

      let unsubscribe = () => {};
      let resolveServerReady: ((url: string) => void) | null = null;
      const serverReady = new Promise<string>((resolve) => {
        resolveServerReady = resolve;
      });

      unsubscribe = container.on("server-ready", (_port, url) => {
        resolveServerReady?.(url);
        resolveServerReady = null;
      });

      try {
        const process = await container.spawn("npm", ["run", "dev"]);
        devProcessRef.current = process;

        let output = "";
        let lastLogEmitAt = 0;
        const logs = {
          done: process.output.pipeTo(
            new WritableStream({
              write(chunk) {
                output = `${output}${chunk}`.slice(-MAX_LOG_LENGTH);
                const now = Date.now();
                if (now - lastLogEmitAt > 200 || output.length < 400) {
                  lastLogEmitAt = now;
                  const snapshot = output.slice(-MAX_DIAGNOSTIC_LOG_LENGTH);
                  setDevLogs(snapshot);
                }
              },
            })
          ),
          output: () => output.trim(),
        };

        const exitedBeforeReady = process.exit.then((code) => {
          const finalOutput = logs.output();
          setDevLogs(finalOutput.slice(-MAX_DIAGNOSTIC_LOG_LENGTH));
          throw new Error(
            `npm run dev exited with code ${code}.${finalOutput ? `\n\nLast output:\n${finalOutput}` : ""}`
          );
        });

        void process.exit.then((code) => {
          if (devProcessRef.current !== process) return;

          setDevLogs(logs.output().slice(-MAX_DIAGNOSTIC_LOG_LENGTH));
          devProcessRef.current = null;
          setRuntimeError(`Development server exited with code ${code}.`);
          setStatus("error");
        });

        const url = await withTimeout(
          Promise.race([serverReady, exitedBeforeReady]),
          DEV_SERVER_TIMEOUT_MS,
          () => process.kill(),
          () => {
            const output = logs.output();
            return new Error(
              `The development server did not expose a preview URL within ${Math.round(
                DEV_SERVER_TIMEOUT_MS / 1000
              )} seconds.${output ? `\n\nLast output:\n${output}` : ""}`
            );
          }
        );

        previewUrlRef.current = url;
        setPreviewUrl(url);
        setStatus("ready");
      } finally {
        unsubscribe();
      }
    },
    []
  );

  const runInstallAndStart = useCallback(async (allowCacheRetry = true) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");

    let devServerNeedsRestart = false;
    let restoredFromExactCacheFingerprint: string | null = null;

    do {
      dependencyDirtyRef.current = false;

      let currentFingerprint = `unknown-${Date.now()}`;
      let currentPkgJson = "";
      try {
        currentPkgJson = await container.fs.readFile("/package.json", "utf-8");
        currentFingerprint = generateDependencyFingerprint(currentPkgJson);
      } catch (error) {
        console.warn("[Install] Failed to read package.json for fingerprinting", error);
      }

      if (currentFingerprint === lastFingerprintRef.current) {
        break;
      }

      devServerNeedsRestart = true;
      // Keep any running dev server alive while extra packages install so the
      // live preview never goes blank during a follow-up install.

      const addedPackages = currentPkgJson
        ? diffAddedPackages(lastGoodPackageJsonRef.current, currentPkgJson)
        : [];
      const startedAt = Date.now();

      setStatus("installing");
      setRuntimeError(null);
      setInstallTelemetry({
        stage: "resolving",
        startedAt,
        lastUpdatedAt: startedAt,
        elapsedMs: 0,
        isSlow: false,
        addedPackages,
        rawLogs: "",
        error: null,
        canRollback: Boolean(lastGoodPackageJsonRef.current),
      });

      const cached =
        allowCacheRetry && currentPkgJson
          ? await loadCachedPackageSnapshot(currentFingerprint, currentPkgJson).catch(() => null)
          : null;

      if (cached?.kind === "exact") {
        try {
          setInstallTelemetry((prev) => ({
            ...prev,
            stage: "linking",
            lastUpdatedAt: Date.now(),
            rawLogs: "Restoring cached packages from browser storage…",
          }));
          await restoreCachedDependencies(
            container,
            cached.entry.snapshot,
            cached.entry.packageLockJson
          );
          restoredFromExactCacheFingerprint = currentFingerprint;
          lastFingerprintRef.current = currentFingerprint;
          if (currentPkgJson) {
            lastGoodPackageJsonRef.current = currentPkgJson;
          }
          setInstallTelemetry((prev) => ({
            ...prev,
            stage: "ready",
            lastUpdatedAt: Date.now(),
            isSlow: false,
            rawLogs: "Restored packages from browser cache.",
            error: null,
            canRollback: false,
          }));
          continue;
        } catch (cacheErr) {
          console.warn("[Install] Cached snapshot restore failed; falling back to npm install", cacheErr);
          await deleteCachedPackageSnapshot(currentFingerprint).catch(() => undefined);
        }
      } else if (cached?.kind === "base") {
        try {
          setInstallTelemetry((prev) => ({
            ...prev,
            stage: "linking",
            lastUpdatedAt: Date.now(),
            rawLogs: "Seeding starter packages from browser cache…",
          }));
          await restoreCachedDependencies(container, cached.entry.snapshot);
        } catch (baseErr) {
          console.warn("[Install] Base snapshot restore failed; running full npm install", baseErr);
        }
      }

      const process = await container.spawn("npm", [
        "install",
        "--no-audit",
        "--no-fund",
        "--prefer-offline",
        "--legacy-peer-deps",
        "--no-progress",
      ]);
      installProcessRef.current = process;

      let output = "";
      let currentStage: InstallStage = "resolving";
      let lastEmitAt = 0;

      const logs = {
        done: process.output.pipeTo(
          new WritableStream({
            write(chunk) {
              output = `${output}${chunk}`.slice(-MAX_DIAGNOSTIC_LOG_LENGTH);
              const nextStage = detectInstallStage(chunk, currentStage);
              const now = Date.now();
              if (nextStage !== currentStage || now - lastEmitAt > 400) {
                currentStage = nextStage;
                lastEmitAt = now;
                const snapshot = output;
                setInstallTelemetry((prev) => ({
                  ...prev,
                  stage: nextStage,
                  lastUpdatedAt: now,
                  elapsedMs: prev.startedAt ? now - prev.startedAt : 0,
                  isSlow: prev.startedAt ? now - prev.startedAt >= SLOW_INSTALL_THRESHOLD_MS : false,
                  rawLogs: snapshot,
                }));
              }
            }
          })
        ),
        output: () => output.trim()
      };

      try {
        const exitCode = await waitForExit(
          process,
          INSTALL_TIMEOUT_MS,
          "Dependency installation",
          logs.output
        );
        await logs.done.catch(() => undefined);

        if (exitCode !== 0) {
          const parsedError = parseInstallError(logs.output(), exitCode, false);
          setInstallTelemetry((prev) => ({
            ...prev,
            stage: "error",
            lastUpdatedAt: Date.now(),
            rawLogs: logs.output(),
            error: parsedError,
            canRollback: Boolean(lastGoodPackageJsonRef.current),
          }));
          throw new Error(parsedError.summary);
        }

        lastFingerprintRef.current = currentFingerprint;
        if (currentPkgJson) {
          lastGoodPackageJsonRef.current = currentPkgJson;
          try {
            const [snapshot, lockJson] = await Promise.all([
              container.export("node_modules", { format: "binary", excludes: [".vite/**"] }),
              container.fs.readFile("/package-lock.json", "utf-8").catch(() => undefined),
            ]);
            void saveCachedPackageSnapshot(currentFingerprint, currentPkgJson, snapshot, lockJson);
          } catch {
            // Best-effort browser cache persistence
          }
        }
        restoredFromExactCacheFingerprint = null;
        setInstallTelemetry((prev) => ({
          ...prev,
          stage: "ready",
          lastUpdatedAt: Date.now(),
          isSlow: false,
          rawLogs: logs.output(),
          error: null,
          canRollback: false,
        }));
      } catch (err) {
        const msg = errorMessage(err);
        const timedOut = msg.toLowerCase().includes("timed out");
        if (timedOut) {
          const parsedError = parseInstallError(logs.output(), undefined, true);
          setInstallTelemetry((prev) => ({
            ...prev,
            stage: "error",
            lastUpdatedAt: Date.now(),
            rawLogs: logs.output(),
            error: parsedError,
            canRollback: Boolean(lastGoodPackageJsonRef.current),
          }));
        }
        throw err;
      } finally {
        if (installProcessRef.current === process) {
          installProcessRef.current = null;
        }
      }
    } while (dependencyDirtyRef.current);

    if (devServerNeedsRestart || !devProcessRef.current) {
      const preservePreviewUrl = Boolean(previewUrlRef.current);
      if (devProcessRef.current) {
        await stopDevServer();
      }
      try {
        await startDevServer(container, { preservePreviewUrl });
      } catch (startErr) {
        if (restoredFromExactCacheFingerprint && allowCacheRetry) {
          await deleteCachedPackageSnapshot(restoredFromExactCacheFingerprint).catch(() => undefined);
          lastFingerprintRef.current = null;
          await stopDevServer();
          await runInstallAndStart(false);
          return;
        }
        throw startErr;
      }
    }
  }, [restoreCachedDependencies, startDevServer, stopDevServer]);

  const scheduleInstall = useCallback((): Promise<void> => {
    if (installPromiseRef.current) {
      dependencyDirtyRef.current = true;
      return installPromiseRef.current;
    }

    const operation = runInstallAndStart()
      .catch((error: unknown) => {
        const message = errorMessage(error);
        setRuntimeError(message);
        setStatus("error");
        throw error;
      })
      .finally(() => {
        installPromiseRef.current = null;
      });

    installPromiseRef.current = operation;
    return operation;
  }, [runInstallAndStart]);

  const retryInstall = useCallback(async (): Promise<void> => {
    if (installProcessRef.current) {
      installProcessRef.current.kill();
      installProcessRef.current = null;
    }
    installPromiseRef.current = null;
    lastFingerprintRef.current = null;
    dependencyDirtyRef.current = false;
    setRuntimeError(null);
    await scheduleInstall();
  }, [scheduleInstall]);

  const rollbackDependencies = useCallback(async (): Promise<void> => {
    const container = webcontainerRef.current;
    const previousPkg = lastGoodPackageJsonRef.current;
    if (!container || !previousPkg) return;
    await FileSystem.writeFile(container, "/package.json", previousPkg);
    await retryInstall();
  }, [retryInstall]);

  const initialize = useCallback(
    async (initialFiles: FileSystemTree, options?: { deferInstallAndStart?: boolean }) => {
      if (hasInitializedRef.current) return;

      const container = webcontainerRef.current;

      if (!container) {
        initQueueRef.current = initialFiles;
        initOptionsRef.current = options;
        setStatus("booting");

        if (!initPromiseRef.current) {
          initPromiseRef.current = new Promise<void>((resolve) => {
            initResolveRef.current = resolve;
          });
        }

        return initPromiseRef.current;
      }

      hasInitializedRef.current = true;
      initQueueRef.current = null;
      initOptionsRef.current = undefined;
      setRuntimeError(null);

      try {
        await mount(initialFiles);

        if (options?.deferInstallAndStart) {
          setStatus("idle");
          return;
        }

        await scheduleInstall();
      } catch (error) {
        hasInitializedRef.current = false;
        throw error;
      } finally {
        resolveInit();
      }
    },
    [mount, resolveInit, scheduleInstall]
  );

  useEffect(() => {
    if (!webcontainer || !initQueueRef.current) return;

    const queuedFiles = initQueueRef.current;
    const queuedOptions = initOptionsRef.current;
    initQueueRef.current = null;

    void initialize(queuedFiles, queuedOptions);
  }, [initialize, webcontainer]);

  const runShell = useCallback(async (command: string): Promise<void> => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");

    const process = await container.spawn("jsh", ["-c", command]);
    const logs = captureOutput(process);
    const exitCode = await process.exit;
    await logs.done.catch(() => undefined);

    if (exitCode !== 0) {
      throw new Error(`Command failed: ${command}\n\n${logs.output()}`);
    }
  }, []);

  const writeFile = useCallback(async (filePath: string, content: string) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");
    await FileSystem.writeFile(container, toAbsolute(filePath), content);
  }, []);

  const deleteFile = useCallback(async (filePath: string) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");
    await FileSystem.deleteFile(container, toAbsolute(filePath));
  }, []);

  const createDirectory = useCallback(async (dirPath: string) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");
    await FileSystem.createDirectory(container, toAbsolute(dirPath));
  }, []);

  const renameFile = useCallback(async (oldPath: string, newPath: string) => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");
    await FileSystem.renameEntry(container, toAbsolute(oldPath), toAbsolute(newPath));
  }, []);

  const readFile = useCallback(async (filePath: string): Promise<string> => {
    const container = webcontainerRef.current;
    if (!container) throw new Error("WebContainer is not ready.");
    return container.fs.readFile(toAbsolute(filePath), "utf-8");
  }, []);

  return {
    status,
    previewUrl,
    error: runtimeError,
    devLogs,
    installTelemetry,
    webcontainer,
    initialize,
    readFile,
    writeFile,
    deleteFile,
    createDirectory,
    renameFile,
    runShell,
    scheduleInstall,
    retryInstall,
    rollbackDependencies,
    mount,
  };
}
