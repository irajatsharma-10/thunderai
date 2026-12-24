/**
 * Pure helpers for safely renaming files and folders inside the project tree.
 */
import type { FileItem } from "@/types/fileViewer";

function normalisePath(p: string): string {
  const withSlash = p.startsWith("/") ? p : `/${p}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash;
}

export function validateEntryName(rawName: string): string | null {
  const name = rawName.trim();
  if (!name) return "Name cannot be empty.";
  if (name === "." || name === "..") return "Choose a valid file or folder name.";
  if (name.includes("/") || name.includes("\\") || name.includes("\0")) {
    return "Name cannot contain slashes.";
  }
  return null;
}

export function computeRenamedPath(oldPath: string, rawNewName: string): string {
  const normalizedOld = normalisePath(oldPath);
  const newName = rawNewName.trim();
  const lastSlash = normalizedOld.lastIndexOf("/");
  const parentDir = lastSlash > 0 ? normalizedOld.slice(0, lastSlash) : "";
  return `${parentDir}/${newName}`;
}

export function rebasePath(targetPath: string, oldPath: string, nextPath: string): string | null {
  const normalizedTarget = normalisePath(targetPath);
  const normalizedOld = normalisePath(oldPath);
  const normalizedNext = normalisePath(nextPath);

  if (normalizedTarget === normalizedOld) return normalizedNext;
  if (normalizedTarget.startsWith(`${normalizedOld}/`)) {
    return `${normalizedNext}${normalizedTarget.slice(normalizedOld.length)}`;
  }
  return null;
}

function findNode(items: FileItem[], targetPath: string): FileItem | null {
  const normalized = normalisePath(targetPath);
  for (const item of items) {
    if (normalisePath(item.path) === normalized) return item;
    if (item.children) {
      const found = findNode(item.children, normalized);
      if (found) return found;
    }
  }
  return null;
}

function rebaseSubtree(item: FileItem, oldPrefix: string, nextPrefix: string): FileItem {
  const updatedPath = rebasePath(item.path, oldPrefix, nextPrefix) ?? item.path;
  if (item.type === "folder") {
    return {
      ...item,
      path: updatedPath,
      children: (item.children ?? []).map((child) => rebaseSubtree(child, oldPrefix, nextPrefix)),
    };
  }
  return { ...item, path: updatedPath };
}

export function renamePathInTree(
  items: FileItem[],
  oldPath: string,
  rawNewName: string,
): { nextTree: FileItem[]; nextPath: string } | null {
  if (validateEntryName(rawNewName) !== null) return null;
  const newName = rawNewName.trim();
  const normalizedOld = normalisePath(oldPath);
  const nextPath = computeRenamedPath(normalizedOld, newName);

  if (nextPath === normalizedOld) return null;
  // Prevent clobbering an existing sibling with the same path.
  if (findNode(items, nextPath)) return null;

  let renamed = false;
  const visit = (nodes: FileItem[]): FileItem[] =>
    nodes.map((node) => {
      if (normalisePath(node.path) === normalizedOld) {
        renamed = true;
        const updatedNode = rebaseSubtree(node, normalizedOld, nextPath);
        return { ...updatedNode, name: newName };
      }
      if (node.type === "folder" && node.children) {
        return { ...node, children: visit(node.children) };
      }
      return node;
    });

  const nextTree = visit(items);
  return renamed ? { nextTree, nextPath } : null;
}
