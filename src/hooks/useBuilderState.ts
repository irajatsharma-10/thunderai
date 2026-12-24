/**
 * src/hooks/useBuilderState.ts
 *
 * Low-level state container for files, steps, and messages.
 *
 * Components:
 * - State Primitives: Maintains React state for `steps`, `files`, and `llmMessages`.
 * - FS Mutators: Exports safe updaters `createFile`, `createFolder`, `updateFileContent`, and `deleteFile` that sync both `files` and `steps` states.
 */
"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Step, StepType } from "@/types/steps";
import { FileItem } from "@/types/fileViewer";
import { ChatMessage } from "@/types/chat";
import { rebasePath, renamePathInTree } from "@/lib/utils/treeRename";

export function useBuilderState() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [llmMessages, setLlmMessages] = useState<ChatMessage[]>([]);
  const filesRef = useRef<FileItem[]>(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const updateFileContent = useCallback((filePath: string, newContent: string) => {
    const normalise = (p: string) => (p.startsWith("/") ? p : `/${p}`);
    const target = normalise(filePath);

    const updateTree = (items: FileItem[]): FileItem[] =>
      items.map((item) => {
        if (item.path === filePath) return { ...item, content: newContent };
        if (item.children) return { ...item, children: updateTree(item.children) };
        return item;
      });

    setFiles((prev) => updateTree(prev));
    setSteps((prev) =>
      prev.map((s) =>
        s.type === StepType.CreateFile && normalise(s.path || "") === target
          ? { ...s, code: newContent }
          : s
      )
    );
  }, []);

  const createFile = useCallback((name: string) => {
    const path = name.startsWith("/") ? name : `/${name}`;
    setFiles((prev) => {
      if (prev.some((f) => f.path === path)) return prev;
      return [...prev, { name: name.split("/").pop() || name, type: "file", path, content: "" }];
    });
    setSteps((prev) => {
      const nextId = prev.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      return [
        ...prev,
        {
          id: nextId,
          title: `Create ${name}`,
          description: "",
          type: StepType.CreateFile,
          status: "completed",
          code: "",
          path: name,
        },
      ];
    });
  }, []);

  const createFolder = useCallback((name: string) => {
    const path = name.startsWith("/") ? name : `/${name}`;
    setFiles((prev) => {
      if (prev.some((f) => f.path === path)) return prev;
      return [...prev, { name: name.split("/").pop() || name, type: "folder", path, children: [] }];
    });
    setSteps((prev) => {
      const nextId = prev.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      return [
        ...prev,
        {
          id: nextId,
          title: `Create directory ${name}`,
          description: "",
          type: StepType.CreateFolder,
          status: "completed",
        },
      ];
    });
  }, []);

  const deleteFile = useCallback((path: string) => {
    const normalise = (p: string) => (p.startsWith("/") ? p : `/${p}`);
    const target = normalise(path);

    const deleteFromTree = (items: FileItem[]): FileItem[] =>
      items
        .filter((item) => normalise(item.path) !== target)
        .map((item) => (item.children ? { ...item, children: deleteFromTree(item.children) } : item));

    setFiles((prev) => deleteFromTree(prev));
    setSteps((prev) => prev.filter((s) => !s.path || normalise(s.path) !== target));
  }, []);

  const renameEntry = useCallback(
    (oldPath: string, newName: string): { oldPath: string; nextPath: string } | null => {
      const normalise = (p: string) => (p.startsWith("/") ? p : `/${p}`);
      const normalizedOld = normalise(oldPath);
      const result = renamePathInTree(filesRef.current, normalizedOld, newName);
      if (!result) return null;

      filesRef.current = result.nextTree;
      setFiles(result.nextTree);
      setSteps((prev) =>
        prev.map((s) => {
          if (!s.path) return s;
          const rebased = rebasePath(s.path, normalizedOld, result.nextPath);
          if (!rebased) return s;
          return {
            ...s,
            path: s.path.startsWith("/") ? rebased : rebased.slice(1),
          };
        })
      );

      return { oldPath: normalizedOld, nextPath: result.nextPath };
    },
    []
  );

  return {
    steps,
    files,
    llmMessages,
    setSteps,
    setFiles,
    setLlmMessages,
    updateFileContent,
    createFile,
    createFolder,
    deleteFile,
    renameEntry,
  };
}
