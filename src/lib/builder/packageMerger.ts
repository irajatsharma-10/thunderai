/**
 * src/lib/builder/packageMerger.ts
 *
 * Dependency merging utilities for package.json updates.
 *
 * Components:
 * - JSON Parsing: Safely reads and validates existing vs. incoming manifests.
 * - Dependency Reconciliation: Exports `mergePackageJson` to strictly apply only additive dependency changes (ignoring scripts/config to protect the preview environment).
 * - Path Normalization: Exports `normalizeProjectPath` to sanitize file paths.
 */
type DependencyMap = Record<string, string>;

interface PackageManifest {
  dependencies?: DependencyMap;
  devDependencies?: DependencyMap;
  [key: string]: unknown;
}

export interface PackageMergeResult {
  content: string;
  dependenciesChanged: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readManifest(content: string): PackageManifest {
  const parsed: unknown = JSON.parse(content);

  if (!isRecord(parsed)) {
    throw new Error("package.json must contain a JSON object.");
  }

  return parsed;
}

function readDependencies(value: unknown): DependencyMap {
  if (!isRecord(value)) return {};

  return Object.fromEntries(
    Object.entries(value).filter(([, version]) => typeof version === "string")
  ) as DependencyMap;
}

/**
 * Packages the live preview never needs. They are large (TypeScript alone is
 * ~20MB) and only slow the in-browser install down, so they are dropped when
 * the AI asks for them. Vite compiles TS/TSX on its own.
 */
export function isPreviewOnlyBloat(name: string): boolean {
  return (
    name === "typescript" ||
    name.startsWith("@types/") ||
    name === "autoprefixer" ||
    name === "eslint" ||
    name.startsWith("eslint-") ||
    name.startsWith("@eslint/") ||
    name.startsWith("typescript-eslint") ||
    name === "prettier"
  );
}

/**
 * Fixed versions for common add-on packages so npm never has to resolve
 * "latest" tags over the network and versions stay compatible with React 19.
 */
export const COMMON_PACKAGE_VERSIONS: Record<string, string> = {
  // Starter & core UI
  "clsx": "2.1.1",
  "framer-motion": "11.18.2",
  "lucide-react": "0.473.0",
  "react": "19.2.0",
  "react-dom": "19.2.0",
  "react-router-dom": "7.9.4",
  "sonner": "2.0.7",
  "tailwind-merge": "2.6.0",
  "class-variance-authority": "0.7.1",

  // Forms, validation, state & data
  "zod": "3.24.2",
  "zustand": "5.0.3",
  "react-hook-form": "7.54.2",
  "@hookform/resolvers": "4.1.3",
  "@tanstack/react-query": "5.101.1",
  "@tanstack/react-table": "8.21.2",
  "axios": "1.8.4",

  // Charts, dates, markdown & rich UI
  "recharts": "2.15.4",
  "chart.js": "4.4.8",
  "react-chartjs-2": "5.3.0",
  "date-fns": "4.1.0",
  "canvas-confetti": "1.9.4",
  "cmdk": "1.1.1",
  "vaul": "1.1.2",
  "embla-carousel-react": "8.6.0",
  "react-day-picker": "9.14.0",
  "input-otp": "1.4.2",
  "react-markdown": "10.1.0",
  "marked": "15.0.7",
  "dompurify": "3.2.4",
  "@dnd-kit/core": "6.3.1",
  "@dnd-kit/sortable": "10.0.0",

  // 3D, motion & utilities
  "three": "0.172.0",
  "@react-three/fiber": "9.0.4",
  "@react-three/drei": "10.0.4",
  "gsap": "3.12.7",
  "lenis": "1.3.28",
  "nanoid": "5.1.2",
  "uuid": "11.1.0",
  "jszip": "3.10.2",
  "papaparse": "5.5.2",
  "dexie": "4.0.11",
  "idb": "8.0.2",

  // Backend / Node
  "@supabase/supabase-js": "2.49.4",
  "express": "5.2.1",
  "cors": "2.8.5",
  "dotenv": "16.4.7",
};

const FLOATING_TAGS = new Set(["", "*", "latest", "next"]);

export function resolvePackageVersion(name: string, requestedVersion?: string): string {
  const trimmed = requestedVersion?.trim() ?? "";
  if (FLOATING_TAGS.has(trimmed)) {
    return COMMON_PACKAGE_VERSIONS[name] ?? "latest";
  }
  return trimmed;
}

/**
 * Only packages that are not installed yet count as new. Re-declaring an
 * already-installed package with a different version range keeps the
 * installed one, so a follow-up prompt never triggers a full reinstall.
 * Floating tags ("latest", "*") on common add-on packages are pinned to
 * known fixed versions.
 */
function addNewDependencies(existing: DependencyMap, incoming: DependencyMap) {
  const merged: DependencyMap = { ...existing };
  let added = false;
  for (const [name, version] of Object.entries(incoming)) {
    if (isPreviewOnlyBloat(name) || name in merged) continue;
    merged[name] = resolvePackageVersion(name, version);
    added = true;
  }
  return { merged, added };
}

export function mergePackageJson(
  existingContent: string,
  incomingContent: string
): PackageMergeResult {
  const existing = readManifest(existingContent);
  const incoming = readManifest(incomingContent);

  const deps = addNewDependencies(
    readDependencies(existing.dependencies),
    readDependencies(incoming.dependencies)
  );
  const devDeps = addNewDependencies(
    readDependencies(existing.devDependencies),
    readDependencies(incoming.devDependencies)
  );

  const merged: PackageManifest = {
    ...existing,
    ...(Object.keys(deps.merged).length > 0 ? { dependencies: deps.merged } : {}),
    ...(Object.keys(devDeps.merged).length > 0 ? { devDependencies: devDeps.merged } : {}),
  };

  return {
    content: `${JSON.stringify(merged, null, 2)}\n`,
    dependenciesChanged: deps.added || devDeps.added,
  };
}

export function normalizeProjectPath(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);

  if (parts.length === 0 || parts.some((part) => part === "." || part === "..")) {
    throw new Error(`Invalid project file path: ${filePath}`);
  }

  return parts.join("/");
}

const NODE_BUILTINS = new Set([
  "fs","path","os","url","util","crypto","stream","events","http","https","child_process",
  "buffer","process","assert","zlib","net","tls","querystring","readline","worker_threads",
]);

/** Bare package name from an import specifier, or null for local/virtual imports. */
export function packageNameFromSpecifier(spec: string): string | null {
  if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("@/") || spec.startsWith("~/")) return null;
  if (spec.startsWith("node:") || spec.startsWith("virtual:") || spec.startsWith("http")) return null;
  const parts = spec.split("/");
  const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
  if (NODE_BUILTINS.has(name) || isPreviewOnlyBloat(name)) return null;
  if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i.test(name)) return null;
  return name;
}

const IMPORT_RE = /(?:import\s+(?:[^'"]*?\s+from\s+)?|export\s+[^'"]*?\s+from\s+|import\(\s*|require\(\s*)['"]([^'"]+)['"]/g;

/**
 * Every package the code imports must be declared in package.json before the
 * install runs — otherwise the preview fails with "Failed to resolve import".
 * Uses fixed versions for common add-on packages, falling back to "latest"
 * only for unrecognized packages.
 */
export function declareImportedPackages(
  packageJson: string,
  files: { path: string; content: string }[]
): { content: string; added: string[] } {
  const manifest = readManifest(packageJson);
  const deps = readDependencies(manifest.dependencies);
  const devDeps = readDependencies(manifest.devDependencies);
  const added: string[] = [];
  for (const file of files) {
    if (!/\.(m?[jt]sx?)$/.test(file.path) || file.path.includes("node_modules")) continue;
    for (const match of file.content.matchAll(IMPORT_RE)) {
      const name = packageNameFromSpecifier(match[1] ?? "");
      if (!name || name in deps || name in devDeps || added.includes(name)) continue;
      added.push(name);
    }
  }
  if (added.length === 0) return { content: packageJson, added };
  for (const name of added) deps[name] = resolvePackageVersion(name);
  const merged: PackageManifest = { ...manifest, dependencies: deps };
  return { content: `${JSON.stringify(merged, null, 2)}\n`, added };
}
