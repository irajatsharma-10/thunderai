import { Step, StepType } from "@/types/steps";
import { FileItem } from "@/types/fileViewer";
import type { FileSystemTree } from "@webcontainer/api";

/**
 * src/lib/utils/fileUtils.ts
 *
 * File system tree utilities.
 *
 * Components:
 * - Tree Builder: Exports `buildFileTree` to convert a flat array of `Step` objects into a hierarchical `FileItem` tree.
 * - WebContainer Mapper: Exports `toMountStructure` to map the `FileItem` tree into the format expected by WebContainer's `mount` API.
 */
export function buildFileTree(steps: Step[]): FileItem[] {
  const root: FileItem[] = [];

  for (const step of steps) {
    if (step.type !== StepType.CreateFile || !step.path) continue;

    const parts = step.path.split("/").filter(Boolean);
    let level = root;
    let currentPath = "";

    for (let i = 0; i < parts.length; i++) {
      currentPath += `/${parts[i]}`;
      const isFile = i === parts.length - 1;
      let node = level.find((item) => item.path === currentPath);

      if (!node) {
        node = isFile
          ? { name: parts[i], type: "file", path: currentPath, content: step.code }
          : { name: parts[i], type: "folder", path: currentPath, children: [] };
        level.push(node);
      } else if (isFile) {
        node.content = step.code;
      }

      if (!isFile) level = node.children!;
    }
  }

  return root;
}

export function toMountStructure(items: FileItem[]): FileSystemTree {
  return Object.fromEntries(
    items.map((item) =>
      item.type === "folder"
        ? [item.name, { directory: toMountStructure(item.children || []) }]
        : [item.name, { file: { contents: item.content || "" } }]
    )
  );
}
