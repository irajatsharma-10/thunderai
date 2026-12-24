/**
 * src/lib/webcontainer/filesystem/containerFileSystem.ts
 *
 * File system operations for the WebContainer environment.
 *
 * Components:
 * - Directory Creation: `ensureParentDirs` and `createDirectory` recursively manage folder structures.
 * - File Writing: `writeFile` safely normalizes paths and ensures directories exist before writing.
 * - File Deletion: `deleteFile` safely removes files/folders via normalized paths.
 */

import type { WebContainer } from "@webcontainer/api";

async function ensureParentDirs(container: WebContainer, filePath: string): Promise<void> {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length <= 1) return;

  const dirParts = parts.slice(0, -1);
  let current = "";
  for (const part of dirParts) {
    current += `/${part}`;
    try {
      await container.fs.mkdir(current);
    } catch {
    }
  }
}

export async function writeFile(
  container: WebContainer,
  filePath: string,
  content: string
): Promise<void> {
  const normalizedPath = filePath.startsWith("/") ? filePath : `/${filePath}`;
  await ensureParentDirs(container, normalizedPath);
  await container.fs.writeFile(normalizedPath, content);
}

export async function deleteFile(container: WebContainer, filePath: string): Promise<void> {
  const normalizedPath = filePath.startsWith("/") ? filePath : `/${filePath}`;
  await container.fs.rm(normalizedPath, { recursive: true });
}

export async function createDirectory(container: WebContainer, dirPath: string): Promise<void> {
  const normalizedPath = dirPath.startsWith("/") ? dirPath : `/${dirPath}`;
  await container.fs.mkdir(normalizedPath);
}

export async function renameEntry(
  container: WebContainer,
  oldPath: string,
  newPath: string
): Promise<void> {
  const normalizedOld = oldPath.startsWith("/") ? oldPath : `/${oldPath}`;
  const normalizedNew = newPath.startsWith("/") ? newPath : `/${newPath}`;
  await ensureParentDirs(container, normalizedNew);
  await container.fs.rename(normalizedOld, normalizedNew);
}
