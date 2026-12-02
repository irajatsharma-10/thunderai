import { FileItem } from "@/types/fileViewer";

/**
 * src/lib/utils/treeMerger.ts
 *
 * Utility for merging flat files into a hierarchical tree structure.
 *
 * Components:
 * - Merge Strategy: Exports `mergeFileIntoTree` to insert a file path string into a nested `FileItem` tree array without mutating original nodes.
 * - Recursive Engine: Uses `mergeAtLevel` to traverse depth-first, creating folders or updating existing file leaves.
 */
export function mergeFileIntoTree(
  tree: FileItem[],
  filePath: string,
  content: string
): FileItem[] {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length === 0) return tree;

  return mergeAtLevel(tree, parts, 0, content);
}

function mergeAtLevel(
  items: FileItem[],
  parts: string[],
  depth: number,
  content: string
): FileItem[] {
  const name = parts[depth];
  const currentPath = "/" + parts.slice(0, depth + 1).join("/");
  const isLeaf = depth === parts.length - 1;

  const existingIndex = items.findIndex((item) => item.path === currentPath);

  // File node
  if (isLeaf) {
    if (existingIndex !== -1) {
      const updated = [...items];
      updated[existingIndex] = {
        ...updated[existingIndex],
        content,
      };
      return updated;
    }

    return [
      ...items,
      {
        name,
        type: "file",
        path: currentPath,
        content,
      },
    ];
  }

  // Folder node already exists
  if (existingIndex !== -1) {
    const folder = items[existingIndex];
    const updatedChildren = mergeAtLevel(
      folder.children || [],
      parts,
      depth + 1,
      content
    );

    const updated = [...items];
    updated[existingIndex] = {
      ...folder,
      children: updatedChildren,
    };

    return updated;
  }

  // Create missing folder
  const newChildren = mergeAtLevel([], parts, depth + 1, content);

  return [
    ...items,
    {
      name,
      type: "folder",
      path: currentPath,
      children: newChildren,
    },
  ];
}