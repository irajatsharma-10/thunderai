export type InstallStage =
  | "idle"
  | "resolving"
  | "fetching"
  | "linking"
  | "verifying"
  | "ready"
  | "error";

export interface InstallErrorPayload {
  summary: string;
  failingPackage?: string;
  failingCommand?: string;
  rawLogs: string;
  timestamp: number;
}

export interface InstallTelemetry {
  stage: InstallStage;
  startedAt: number | null;
  lastUpdatedAt: number | null;
  elapsedMs: number;
  isSlow: boolean;
  addedPackages: string[];
  rawLogs: string;
  error: InstallErrorPayload | null;
  canRollback: boolean;
}

export const SLOW_INSTALL_THRESHOLD_MS = 20_000;
export const INSTALL_TIMEOUT_MS = 120_000;
export const MAX_DIAGNOSTIC_LOG_LENGTH = 12_000;

export const INITIAL_INSTALL_TELEMETRY: InstallTelemetry = {
  stage: "idle",
  startedAt: null,
  lastUpdatedAt: null,
  elapsedMs: 0,
  isSlow: false,
  addedPackages: [],
  rawLogs: "",
  error: null,
  canRollback: false,
};

export function formatInstallStageLabel(stage: InstallStage): string {
  switch (stage) {
    case "resolving":
      return "Installing packages";
    case "fetching":
      return "Fetching packages";
    case "linking":
      return "Linking node_modules";
    case "verifying":
      return "Verifying installation";
    case "ready":
      return "Dependencies ready";
    case "error":
      return "Installation failed";
    default:
      return "Idle";
  }
}

export function detectInstallStage(chunk: string, current: InstallStage): InstallStage {
  const text = chunk.toLowerCase();
  if (text.includes("added ") && text.includes("package")) return "verifying";
  if (text.includes("reify:") || text.includes("unpack") || text.includes("link")) return "linking";
  if (text.includes("http fetch") || text.includes("tarball") || text.includes("download")) return "fetching";
  if (text.includes("idealtree") || text.includes("resolv") || text.includes("sill")) {
    return current === "idle" ? "resolving" : current;
  }
  return current === "idle" ? "resolving" : current;
}

export function diffAddedPackages(prevPkgJson: string | null, nextPkgJson: string): string[] {
  try {
    const next = JSON.parse(nextPkgJson) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const prev = prevPkgJson
      ? (JSON.parse(prevPkgJson) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        })
      : {};

    const prevAll: Record<string, string> = {
      ...(prev.dependencies ?? {}),
      ...(prev.devDependencies ?? {}),
    };
    const nextAll: Record<string, string> = {
      ...(next.dependencies ?? {}),
      ...(next.devDependencies ?? {}),
    };

    return Object.entries(nextAll)
      .filter(([name, version]) => prevAll[name] !== version)
      .map(([name, version]) => `${name}@${version}`);
  } catch {
    return [];
  }
}

export function parseInstallError(
  rawLogs: string,
  exitCode?: number,
  timedOut?: boolean
): InstallErrorPayload {
  const timestamp = Date.now();
  const trimmed = rawLogs.trim();

  if (timedOut) {
    return {
      summary: `Dependency installation timed out after ${Math.round(INSTALL_TIMEOUT_MS / 1000)}s. The registry or network may be stalled.`,
      failingCommand: "npm install",
      rawLogs: trimmed,
      timestamp,
    };
  }

  // E404: package not found
  const e404Match = trimmed.match(/404\s+Not Found\s*-\s*GET\s+https?:\/\/registry\.npmjs\.org\/([^\s/]+(?:%2f[^\s/]+)?)/i)
    ?? trimmed.match(/npm\s+(?:ERR!|error)\s+404\s+'([^']+)'\s+is not in this registry/i);
  if (e404Match?.[1]) {
    const pkg = decodeURIComponent(e404Match[1]);
    return {
      summary: `Package "${pkg}" was not found on npm. Check the package name or version in package.json.`,
      failingPackage: pkg,
      failingCommand: "npm install",
      rawLogs: trimmed,
      timestamp,
    };
  }

  // ERESOLVE: peer dependency conflict
  const eresolveMatch = trimmed.match(/ERESOLVE[\s\S]*?(?:Could not resolve dependency|unable to resolve dependency tree)/i);
  if (eresolveMatch) {
    const pkgMatch = trimmed.match(/peer\s+([^\s]+)\s+from\s+([^\s]+)/i);
    const failingPackage = pkgMatch?.[2] ?? pkgMatch?.[1];
    const payload: InstallErrorPayload = {
      summary: failingPackage
        ? `Dependency version conflict involving "${failingPackage}". Adjust the version range or roll back package.json.`
        : "Dependency version conflict (ERESOLVE). Adjust conflicting versions in package.json.",
      failingCommand: "npm install",
      rawLogs: trimmed,
      timestamp,
    };
    if (failingPackage) payload.failingPackage = failingPackage;
    return payload;
  }

  // ETARGET: version not found
  const etargetMatch = trimmed.match(/No matching version found for\s+([^\s.]+)/i);
  if (etargetMatch?.[1]) {
    return {
      summary: `No matching version found for "${etargetMatch[1]}". Update its version in package.json.`,
      failingPackage: etargetMatch[1],
      failingCommand: "npm install",
      rawLogs: trimmed,
      timestamp,
    };
  }

  // Network / timeout errors
  if (/ETIMEDOUT|ECONNRESET|ENOTFOUND|network|fetch failed/i.test(trimmed)) {
    return {
      summary: "Network error while fetching packages from npm. Retry the installation.",
      failingCommand: "npm install",
      rawLogs: trimmed,
      timestamp,
    };
  }

  return {
    summary:
      exitCode !== undefined
        ? `Dependency installation failed (exit code ${exitCode}). Inspect the logs below for details.`
        : "Dependency installation failed. Inspect the logs below for details.",
    failingCommand: "npm install",
    rawLogs: trimmed,
    timestamp,
  };
}