/**
 * Helpers for synchronizing the live WebContainer filesystem back into Thunder's
 * FileItem tree (so `mkdir`, `touch`, `rm`, `npm install`, etc. appear in Code,
 * persist to Supabase, and ship with Deploy).
 */
import type { WebContainer } from "@webcontainer/api";
import type { FileItem } from "@/types/fileViewer";

export const IGNORED_SYNC_DIRS = new Set(["node_modules", ".git", ".vite", "dist"]);
const IGNORED_SYNC_FILES = new Set([".DS_Store", "Thumbs.db"]);
const MAX_SYNC_FILE_BYTES = 512 * 1024;

// Matches common ANSI escape sequences (colors, cursor movement, OSC titles).
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07]*\x07)/g;

export function stripAnsiCodes(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, "");
}

export function sortFileTree(items: FileItem[]): FileItem[] {
  return [...items]
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map((item) =>
      item.type === "folder" ? { ...item, children: sortFileTree(item.children ?? []) } : item,
    );
}

export function areFileTreesEqual(a: FileItem[], b: FileItem[]): boolean {
  const sortedA = sortFileTree(a);
  const sortedB = sortFileTree(b);
  if (sortedA.length !== sortedB.length) return false;
  for (let i = 0; i < sortedA.length; i++) {
    const left = sortedA[i];
    const right = sortedB[i];
    if (left.name !== right.name || left.type !== right.type || left.path !== right.path) {
      return false;
    }
    if (left.type === "file") {
      if ((left.content ?? "") !== (right.content ?? "")) return false;
    } else if (!areFileTreesEqual(left.children ?? [], right.children ?? [])) {
      return false;
    }
  }
  return true;
}

export function findFileByPath(items: FileItem[], targetPath: string): FileItem | null {
  const normalized = targetPath.startsWith("/") ? targetPath : `/${targetPath}`;
  for (const item of items) {
    if (item.path === normalized) return item;
    if (item.type === "folder" && item.children?.length) {
      const found = findFileByPath(item.children, normalized);
      if (found) return found;
    }
  }
  return null;
}

function preserveContentMap(
  items: FileItem[],
  map = new Map<string, string>(),
): Map<string, string> {
  for (const item of items) {
    if (item.type === "file" && item.content !== undefined) {
      map.set(item.path, item.content);
    } else if (item.type === "folder" && item.children?.length) {
      preserveContentMap(item.children, map);
    }
  }
  return map;
}

function isLikelyBinaryBytes(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 512);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) return true;
  }
  return false;
}

export async function readWebContainerTree(
  container: WebContainer,
  existingFiles: FileItem[] = [],
  dir = "/",
): Promise<FileItem[]> {
  const fallbackContent =
    dir === "/" ? preserveContentMap(existingFiles) : new Map<string, string>();
  const entries = await container.fs.readdir(dir, { withFileTypes: true });
  const result: FileItem[] = [];

  for (const entry of entries) {
    const name = entry.name;
    if (!name) continue;
    const itemPath = dir === "/" ? `/${name}` : `${dir}/${name}`;

    if (entry.isDirectory()) {
      if (IGNORED_SYNC_DIRS.has(name)) continue;
      let children: FileItem[] = [];
      try {
        children = await readWebContainerTree(container, existingFiles, itemPath);
      } catch {
        children = [];
      }
      result.push({ name, type: "folder", path: itemPath, children });
      continue;
    }

    if (IGNORED_SYNC_FILES.has(name)) continue;

    let content = fallbackContent.get(itemPath) ?? "";
    try {
      const rawBytes = await container.fs.readFile(itemPath);
      if (rawBytes.byteLength <= MAX_SYNC_FILE_BYTES && !isLikelyBinaryBytes(rawBytes)) {
        content = new TextDecoder("utf-8").decode(rawBytes);
      }
    } catch {
      // Keep fallback content if a file is temporarily mid-write.
    }

    result.push({ name, type: "file", path: itemPath, content });
  }

  return sortFileTree(result);
}

export function buildTerminalFixPrompt(
  runtimeError: string | null | undefined,
  outputLogs: string,
): string {
  const cleanLogs = stripAnsiCodes(outputLogs).trim().slice(-2500);
  const summary = runtimeError?.trim() || "The app hit an error in the terminal/runtime.";
  return [
    "Fix this runtime/terminal error in my project:",
    summary,
    ...(cleanLogs ? ["", "Recent terminal output:", "```", cleanLogs, "```"] : []),
  ].join("\n");
}
