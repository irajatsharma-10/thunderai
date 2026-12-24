/**
 * Pure deployment helpers and shared types for publishing Thunder projects.
 */
import type { FileItem } from "@/types/fileViewer";

export type DeploymentState =
  "QUEUED" | "INITIALIZING" | "ANALYZING" | "BUILDING" | "READY" | "ERROR" | "CANCELED";

export interface DomainVerificationRecord {
  type: string;
  domain: string;
  value: string;
  reason?: string;
}

export interface ProjectDeployment {
  provider: "vercel";
  deploymentId: string;
  vercelProjectId?: string;
  vercelProjectName: string;
  deploymentUrl: string;
  liveUrl: string;
  customDomain?: string;
  customDomainVerified?: boolean;
  customDomainError?: string;
  domainVerification?: DomainVerificationRecord[];
  subdomain?: string;
  state: DeploymentState;
  inspectorUrl?: string;
  errorMessage?: string;
  createdAt: string;
  readyAt?: string;
}

export interface DeployConfigStatus {
  configured: boolean;
  baseDomain?: string;
  hasTeamId: boolean;
}

export interface DeployableFile {
  file: string;
  data: string;
}

export interface DeployProjectSettings {
  framework: "vite" | null;
  buildCommand: string | null;
  outputDirectory: string | null;
}

export interface PreparedDeployPayload {
  kind: "vite" | "node" | "static";
  files: DeployableFile[];
  projectSettings: DeployProjectSettings;
}

export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "thunder",
  "api",
  "app",
  "apps",
  "site",
  "sites",
  "admin",
  "mail",
  "email",
  "smtp",
  "imap",
  "pop",
  "ftp",
  "ns1",
  "ns2",
  "dns",
  "cdn",
  "static",
  "assets",
  "media",
  "auth",
  "login",
  "logout",
  "signup",
  "dashboard",
  "builder",
  "preview",
  "status",
  "docs",
  "blog",
  "help",
  "support",
  "billing",
  "vercel",
  "supabase",
  "staging",
  "prod",
  "production",
  "dev",
]);

const SUBDOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const HOSTNAME_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

const IGNORED_SEGMENTS = new Set(["node_modules", ".git", "dist", ".vite"]);
const IGNORED_FILENAMES = new Set([".DS_Store", "Thumbs.db", ".env"]);

export function normalizeBaseDomain(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  let value = raw.trim().toLowerCase();
  value = value.replace(/^https?:\/\//, "");
  value = value.replace(/\/.*$/, "");
  value = value.replace(/^\*\./, "");
  value = value.replace(/^\.+|\.+$/g, "");
  if (!value || !HOSTNAME_RE.test(value)) return undefined;
  return value;
}

export function sanitizeSubdomain(raw: string, fallback = "thunder-app"): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const truncated = cleaned.slice(0, 63).replace(/-+$/g, "");
  return truncated || fallback;
}

export function buildDefaultSubdomain(title: string, projectId: string): string {
  const shortId =
    projectId
      .replace(/[^a-z0-9]/gi, "")
      .toLowerCase()
      .slice(0, 6) || "site";
  const base = sanitizeSubdomain(title, "app").slice(0, 32).replace(/-+$/g, "") || "app";
  const candidate = `${base}-${shortId}`;
  return RESERVED_SUBDOMAINS.has(candidate) ? `site-${shortId}` : candidate;
}

export function validateSubdomain(label: string): string | null {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return "Enter a subdomain name.";
  if (normalized.length < 3) return "Subdomain must be at least 3 characters.";
  if (normalized.length > 63) return "Subdomain must be 63 characters or fewer.";
  if (!SUBDOMAIN_LABEL_RE.test(normalized)) {
    return "Use only lowercase letters, numbers, and hyphens (cannot start or end with a hyphen).";
  }
  if (RESERVED_SUBDOMAINS.has(normalized)) {
    return `"${normalized}" is reserved. Pick a different subdomain.`;
  }
  return null;
}

export function isValidSubdomain(label: string): boolean {
  return validateSubdomain(label) === null;
}

export function buildCustomDomain(subdomain: string, baseDomain?: string): string | undefined {
  const normalizedBase = normalizeBaseDomain(baseDomain);
  if (!normalizedBase) return undefined;
  const normalizedLabel = subdomain.trim().toLowerCase();
  if (!isValidSubdomain(normalizedLabel)) return undefined;
  return `${normalizedLabel}.${normalizedBase}`;
}

export function normalizeHttpsUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed;
  return `https://${trimmed}`;
}

function shouldSkipPath(posixPath: string): boolean {
  const parts = posixPath.split("/").filter(Boolean);
  if (parts.length === 0) return true;
  if (parts.some((seg) => IGNORED_SEGMENTS.has(seg))) return true;
  const fileName = parts[parts.length - 1];
  if (IGNORED_FILENAMES.has(fileName)) return true;
  // Never leak local env secret files into public deployments.
  if (fileName.startsWith(".env.") && fileName !== ".env.example") return true;
  return false;
}

export function flattenProjectFilesForDeploy(files: FileItem[]): DeployableFile[] {
  const out: DeployableFile[] = [];

  const walk = (items: FileItem[], prefix: string) => {
    for (const item of items) {
      const normalizedName = item.name.replace(/^\/+|\/+$/g, "");
      if (!normalizedName) continue;
      const nextPath = prefix ? `${prefix}/${normalizedName}` : normalizedName;
      if (item.type === "folder") {
        if (!IGNORED_SEGMENTS.has(normalizedName) && item.children?.length) {
          walk(item.children, nextPath);
        }
        continue;
      }
      if (shouldSkipPath(nextPath)) continue;
      out.push({ file: nextPath, data: item.content ?? "" });
    }
  };

  walk(files, "");
  return out;
}

function readPackageJson(files: DeployableFile[]): Record<string, unknown> | null {
  const pkg = files.find((f) => f.file === "package.json");
  if (!pkg) return null;
  try {
    const parsed = JSON.parse(pkg.data) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function getAllDependencies(pkg: Record<string, unknown> | null): Record<string, string> {
  if (!pkg) return {};
  const deps =
    pkg.dependencies && typeof pkg.dependencies === "object"
      ? (pkg.dependencies as Record<string, string>)
      : {};
  const devDeps =
    pkg.devDependencies && typeof pkg.devDependencies === "object"
      ? (pkg.devDependencies as Record<string, string>)
      : {};
  return { ...devDeps, ...deps };
}

function adaptExpressEntryForVercel(source: string): string {
  // Already exports a default handler/app.
  if (/\bexport\s+default\b/.test(source) || /\bmodule\.exports\b/.test(source)) {
    return source;
  }
  const hasExpressApp = /\b(?:const|let|var)\s+app\s*=\s*express\s*\(/.test(source);
  if (!hasExpressApp) return source;

  let adapted = source;
  // Guard unconditional app.listen(...) so Vercel's serverless runtime imports the app cleanly.
  const listenMatch = adapted.match(/\bapp\.listen\s*\(/);
  if (listenMatch && listenMatch.index !== undefined && !/\bprocess\.env\.VERCEL\b/.test(adapted)) {
    const start = listenMatch.index;
    const lineStart = adapted.lastIndexOf("\n", start - 1) + 1;
    const tail = adapted.slice(start);
    const closeIdx = findClosingCallEnd(tail);
    if (closeIdx !== -1) {
      const end = start + closeIdx;
      const before = adapted.slice(0, lineStart);
      const callBlock = adapted.slice(lineStart, end);
      const after = adapted.slice(end);
      adapted = `${before}if (!process.env.VERCEL) {\n${callBlock}\n}${after}`;
    }
  }

  return `${adapted.trimEnd()}\n\nexport default app;\n`;
}

function findClosingCallEnd(sourceFromCall: string): number {
  const openParen = sourceFromCall.indexOf("(");
  if (openParen === -1) return -1;
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let i = openParen; i < sourceFromCall.length; i++) {
    const ch = sourceFromCall[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return sourceFromCall[i + 1] === ";" ? i + 2 : i + 1;
      }
    }
  }
  return -1;
}

export function prepareDeployFiles(files: FileItem[]): PreparedDeployPayload {
  const flattened = flattenProjectFilesForDeploy(files);
  const pkg = readPackageJson(flattened);
  const deps = getAllDependencies(pkg);
  const hasVercelJson = flattened.some((f) => f.file === "vercel.json");
  const scripts =
    pkg?.scripts && typeof pkg.scripts === "object" ? (pkg.scripts as Record<string, string>) : {};

  if ("vite" in deps) {
    const nextFiles = hasVercelJson
      ? flattened
      : [
          ...flattened,
          {
            file: "vercel.json",
            data: JSON.stringify(
              { rewrites: [{ source: "/(.*)", destination: "/index.html" }] },
              null,
              2,
            ),
          },
        ];
    return {
      kind: "vite",
      files: nextFiles,
      projectSettings: {
        framework: "vite",
        buildCommand: scripts.build ? "npm run build" : null,
        outputDirectory: "dist",
      },
    };
  }

  const expressEntryCandidates = [
    "src/server.js",
    "server.js",
    "src/index.js",
    "index.js",
    "src/app.js",
    "app.js",
  ];
  const hasExpress = "express" in deps;
  const entryFile = expressEntryCandidates.find((p) => flattened.some((f) => f.file === p));

  if (hasExpress && entryFile) {
    const nextFiles = flattened.map((f) =>
      f.file === entryFile ? { ...f, data: adaptExpressEntryForVercel(f.data) } : f,
    );
    return {
      kind: "node",
      files: nextFiles,
      projectSettings: {
        framework: null,
        buildCommand: scripts.build ? "npm run build" : null,
        outputDirectory: null,
      },
    };
  }

  const nextFiles = hasVercelJson
    ? flattened
    : [
        ...flattened,
        {
          file: "vercel.json",
          data: JSON.stringify(
            { rewrites: [{ source: "/(.*)", destination: "/index.html" }] },
            null,
            2,
          ),
        },
      ];

  return {
    kind: "static",
    files: nextFiles,
    projectSettings: {
      framework: null,
      buildCommand: scripts.build ? "npm run build" : null,
      outputDirectory: scripts.build ? "dist" : ".",
    },
  };
}

export function normalizeVercelState(raw?: string): DeploymentState {
  switch ((raw || "").toUpperCase()) {
    case "READY":
      return "READY";
    case "ERROR":
      return "ERROR";
    case "CANCELED":
    case "CANCELLED":
      return "CANCELED";
    case "BUILDING":
      return "BUILDING";
    case "INITIALIZING":
      return "INITIALIZING";
    case "ANALYZING":
      return "ANALYZING";
    default:
      return "QUEUED";
  }
}

export function isTerminalDeploymentState(state: DeploymentState): boolean {
  return state === "READY" || state === "ERROR" || state === "CANCELED";
}

export function isMissingDeploymentColumnError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("deployment") && (msg.includes("column") || msg.includes("schema cache"));
}
