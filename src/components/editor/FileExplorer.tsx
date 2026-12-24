/**
 * src/components/editor/FileExplorer.tsx
 *
 * File tree view component for navigating project directories.
 *
 * Components:
 * - FileNode: Recursive component rendering individual items.
 * - Search & Filters: UI for querying specific files.
 */
"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  FolderOpen,
  Folder,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  FileCode2,
  FileJson,
  FileText,
  File,
  FilePlus,
  FolderPlus,
  Trash2,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { FileItem } from "@/types/fileViewer";
import { computeRenamedPath, rebasePath, validateEntryName } from "@/lib/utils/treeRename";

interface FileExplorerProps {
  files: FileItem[];
  onFileSelect: (file: FileItem) => void;
  selectedFilePath?: string;
  onCreateFile?: (name: string) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFile?: (path: string) => void;
  onRename?: (oldPath: string, newName: string) => boolean | void;
}

interface FileNodeProps {
  item: FileItem;
  depth: number;
  onFileClick: (file: FileItem) => void;
  selectedFilePath?: string;
  onDeleteFile?: (path: string) => void;
  onRenameStart?: (item: FileItem) => void;
  editingPath?: string | null;
  editingName?: string;
  editingError?: string | null;
  onEditingNameChange?: (value: string) => void;
  onRenameSubmit?: () => void;
  onRenameCancel?: () => void;
  isExpanded: boolean;
  onToggleExpand: (path: string, currentExpanded: boolean) => void;
  resolveExpanded: (item: FileItem, depth: number) => boolean;
  isNew?: boolean;
}

const FOLDER_PRIORITY = ["src", "components", "hooks", "lib", "utils", "public", "assets"];

const FILE_PRIORITY = [
  "package.json",
  "README.md",
  "vite.config.ts",
  "next.config.js",
  "tailwind.config.js",
  "postcss.config.js",
  "tsconfig.json",
  "index.html",
];

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  const blueCls = "w-3.5 h-3.5 shrink-0 text-blue-400";
  const yellowCls = "w-3.5 h-3.5 shrink-0 text-yellow-400";
  const amberCls = "w-3.5 h-3.5 shrink-0 text-amber-500";
  const purpleCls = "w-3.5 h-3.5 shrink-0 text-purple-400";
  const orangeCls = "w-3.5 h-3.5 shrink-0 text-orange-400";
  const cyanCls = "w-3.5 h-3.5 shrink-0 text-cyan-400";
  const greenCls = "w-3.5 h-3.5 shrink-0 text-green-400";
  const defaultCls = "w-3.5 h-3.5 shrink-0 text-text-tertiary";

  switch (ext) {
    case "tsx":
    case "jsx":
    case "ts":
      return <FileCode2 className={blueCls} />;
    case "js":
      return <FileCode2 className={yellowCls} />;
    case "json":
      return <FileJson className={amberCls} />;
    case "css":
      return <FileText className={purpleCls} />;
    case "html":
      return <FileText className={orangeCls} />;
    case "md":
      return <FileText className={cyanCls} />;
    case "png":
    case "jpg":
    case "jpeg":
    case "svg":
    case "webp":
    case "gif":
      return <File className={greenCls} />;
    default:
      return <File className={defaultCls} />;
  }
}

function FileNode({
  item,
  depth,
  onFileClick,
  selectedFilePath,
  onDeleteFile,
  onRenameStart,
  editingPath,
  editingName,
  editingError,
  onEditingNameChange,
  onRenameSubmit,
  onRenameCancel,
  isExpanded,
  onToggleExpand,
  resolveExpanded,
  isNew,
}: FileNodeProps) {
  const isActive = item.type === "file" && item.path === selectedFilePath;
  const isEditing = editingPath === item.path;

  const handleClick = () => {
    if (isEditing) return;
    if (item.type === "folder") {
      onToggleExpand(item.path, isExpanded);
    } else {
      onFileClick(item);
    }
  };

  return (
    <div className={`select-none ${isNew ? 'file-node-new' : ''}`}>
      <div
        className={`group flex items-center justify-between h-[28px] cursor-pointer transition-colors duration-150 ${isActive
          ? "border-l-2 border-accent bg-bg-overlay/80 text-text-primary"
          : "border-l-2 border-transparent hover:bg-bg-overlay/60 text-text-secondary"
          }`}
        style={{ paddingLeft: `${8 + depth * 12}px`, paddingRight: "8px" }}
        onClick={handleClick}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {item.type === "folder" ? (
            <span className="text-text-tertiary shrink-0">
              {isExpanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </span>
          ) : (
            <span className="w-3 shrink-0" />
          )}
          {item.type === "folder" ? (
            isExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-blue-400" />
            ) : (
              <Folder className="w-3.5 h-3.5 shrink-0 text-violet-400" />
            )
          ) : (
            getFileIcon(item.name)
          )}
          {isEditing ? (
            <input
              type="text"
              autoFocus
              value={editingName ?? ""}
              onChange={(e) => onEditingNameChange?.(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onFocus={(e) => {
                if (item.type === "file") {
                  const dotIdx = e.target.value.lastIndexOf(".");
                  if (dotIdx > 0) e.target.setSelectionRange(0, dotIdx);
                  else e.target.select();
                } else {
                  e.target.select();
                }
              }}
              onBlur={() => onRenameSubmit?.()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  onRenameSubmit?.();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onRenameCancel?.();
                }
              }}
              aria-label={`Rename ${item.name}`}
              className={`bg-bg-elevated border rounded px-1 h-5 text-[12.5px] font-medium text-text-primary outline-none flex-1 min-w-0 ${
                editingError ? "border-red-500" : "border-accent"
              }`}
            />
          ) : (
            <span className="text-[13px] font-medium truncate leading-none">{item.name}</span>
          )}
        </div>

        {!isEditing && (onRenameStart || (item.type === "file" && onDeleteFile)) && (
          <div className="flex items-center gap-0.5 shrink-0">
            {onRenameStart && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRenameStart(item);
                }}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-text-primary hover:bg-bg-overlay/80 p-0.5 rounded transition-opacity duration-150 shrink-0 cursor-pointer flex items-center justify-center"
                title={item.type === "folder" ? "Rename Folder" : "Rename File"}
                aria-label={item.type === "folder" ? `Rename folder ${item.name}` : `Rename file ${item.name}`}
              >
                <Pencil className="w-3 h-3" />
              </button>
            )}
            {item.type === "file" && onDeleteFile && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`Are you sure you want to delete ${item.name}?`)) {
                    onDeleteFile(item.path);
                  }
                }}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-500 hover:bg-bg-overlay/80 p-0.5 rounded transition-opacity duration-150 shrink-0 cursor-pointer flex items-center justify-center"
                title="Delete File"
                aria-label={`Delete file ${item.name}`}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
      {isEditing && editingError && (
        <p
          className="text-[10.5px] text-red-500 py-0.5 truncate"
          style={{ paddingLeft: `${26 + depth * 12}px`, paddingRight: "8px" }}
        >
          {editingError}
        </p>
      )}

      {item.type === "folder" && item.children && (
        <div
          className="overflow-hidden transition-all duration-200 ease-in-out"
          style={{
            maxHeight: isExpanded ? "2000px" : "0px",
            opacity: isExpanded ? 1 : 0,
          }}
        >
          {item.children.map((child, index) => (
            <FileNode
              key={`${child.path}-${index}`}
              item={child}
              depth={depth + 1}
              onFileClick={onFileClick}
              selectedFilePath={selectedFilePath}
              onDeleteFile={onDeleteFile}
              onRenameStart={onRenameStart}
              editingPath={editingPath}
              editingName={editingName}
              editingError={editingError}
              onEditingNameChange={onEditingNameChange}
              onRenameSubmit={onRenameSubmit}
              onRenameCancel={onRenameCancel}
              isExpanded={resolveExpanded(child, depth + 1)}
              onToggleExpand={onToggleExpand}
              resolveExpanded={resolveExpanded}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileExplorer({
  files,
  onFileSelect,
  selectedFilePath,
  onCreateFile,
  onCreateFolder,
  onDeleteFile,
  onRename,
}: FileExplorerProps) {
  const [isCreating, setIsCreating] = useState<"file" | "folder" | null>(null);
  const [newItemName, setNewItemName] = useState("");
  const [editingItem, setEditingItem] = useState<FileItem | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingError, setEditingError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [newFilePaths, setNewFilePaths] = useState<Set<string>>(new Set());
  const knownPathsRef = useRef<Set<string>>(new Set());

  const handleRenameStart = (item: FileItem) => {
    setEditingItem(item);
    setEditingName(item.name);
    setEditingError(null);
  };

  const handleRenameCancel = () => {
    setEditingItem(null);
    setEditingName("");
    setEditingError(null);
  };

  const handleRenameSubmit = () => {
    if (!editingItem) return;
    const trimmed = editingName.trim();
    if (trimmed === editingItem.name) {
      handleRenameCancel();
      return;
    }
    const validationError = validateEntryName(trimmed);
    if (validationError) {
      setEditingError(validationError);
      return;
    }
    const nextPath = computeRenamedPath(editingItem.path, trimmed);
    const result = onRename?.(editingItem.path, trimmed);
    if (result === false) {
      setEditingError("A file or folder with that name already exists.");
      return;
    }
    if (editingItem.type === "folder") {
      setExpandedFolders((prev) => {
        const updated: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(prev)) {
          const rebased = rebasePath(k, editingItem.path, nextPath);
          updated[rebased ?? k] = v;
        }
        return updated;
      });
    }
    handleRenameCancel();
  };

  useEffect(() => {
    const currentPaths = new Set<string>();
    const collectPaths = (items: FileItem[]) => {
      for (const item of items) {
        currentPaths.add(item.path);
        if (item.children) collectPaths(item.children);
      }
    };
    collectPaths(files);

    const added = new Set<string>();
    for (const path of currentPaths) {
      if (!knownPathsRef.current.has(path)) {
        added.add(path);
      }
    }

    if (added.size > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNewFilePaths(added);
      const timer = setTimeout(() => setNewFilePaths(new Set()), 500);
      knownPathsRef.current = currentPaths;
      return () => clearTimeout(timer);
    }

    knownPathsRef.current = currentPaths;
    return undefined;
  }, [files]);

  const totalFileCount = useMemo(() => {
    const countFiles = (items: FileItem[]): number => {
      let count = 0;
      for (const item of items) {
        if (item.type === "file") {
          count++;
        } else if (item.children) {
          count += countFiles(item.children);
        }
      }
      return count;
    };
    return countFiles(files);
  }, [files]);

  const foldersToExpand = useMemo(() => {
    const set = new Set<string>();
    const cleanQuery = searchQuery.trim().toLowerCase();
    if (!cleanQuery) return set;

    const traverse = (item: FileItem): boolean => {
      const itemMatches = item.name.toLowerCase().includes(cleanQuery);
      let descendantsMatch = false;

      if (item.type === "folder" && item.children) {
        for (const child of item.children) {
          if (traverse(child)) {
            descendantsMatch = true;
          }
        }
      }

      const selfOrDescendantMatches = itemMatches || descendantsMatch;
      if (item.type === "folder" && selfOrDescendantMatches) {
        set.add(item.path);
      }
      return selfOrDescendantMatches;
    };

    files.forEach(item => traverse(item));
    return set;
  }, [files, searchQuery]);

  const processedFiles = useMemo(() => {
    const cleanQuery = searchQuery.trim().toLowerCase();

    const compareItems = (a: FileItem, b: FileItem): number => {
      if (a.type !== b.type) {
        return a.type === "folder" ? -1 : 1;
      }

      if (a.type === "folder") {
        const idxA = FOLDER_PRIORITY.indexOf(a.name);
        const idxB = FOLDER_PRIORITY.indexOf(b.name);
        if (idxA !== -1 || idxB !== -1) {
          const valA = idxA === -1 ? Infinity : idxA;
          const valB = idxB === -1 ? Infinity : idxB;
          if (valA !== valB) return valA - valB;
        }
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      } else {
        const idxA = FILE_PRIORITY.indexOf(a.name);
        const idxB = FILE_PRIORITY.indexOf(b.name);
        if (idxA !== -1 || idxB !== -1) {
          const valA = idxA === -1 ? Infinity : idxA;
          const valB = idxB === -1 ? Infinity : idxB;
          if (valA !== valB) return valA - valB;
        }
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      }
    };

    const processNode = (item: FileItem, parentMatches: boolean): FileItem | null => {
      const itemMatches = cleanQuery ? item.name.toLowerCase().includes(cleanQuery) : true;
      const isMatched = parentMatches || itemMatches;

      if (item.type === "folder") {
        if (isMatched) {
          const sortedChildren = (item.children || [])
            .map(child => processNode(child, cleanQuery ? isMatched : false))
            .filter((child): child is FileItem => child !== null)
            .sort(compareItems);
          return {
            ...item,
            children: sortedChildren,
          };
        } else {
          const filteredChildren = (item.children || [])
            .map(child => processNode(child, false))
            .filter((child): child is FileItem => child !== null)
            .sort(compareItems);
          if (filteredChildren.length > 0) {
            return {
              ...item,
              children: filteredChildren,
            };
          }
          return null;
        }
      } else {
        if (isMatched) {
          return { ...item };
        }
        return null;
      }
    };

    return files
      .map(item => processNode(item, false))
      .filter((item): item is FileItem => item !== null)
      .sort(compareItems);
  }, [files, searchQuery]);

  const resolveExpanded = (item: FileItem, depth: number): boolean => {
    if (item.type !== "folder") return false;
    if (searchQuery.trim() !== "") {
      return foldersToExpand.has(item.path) && expandedFolders[item.path] !== false;
    }
    return expandedFolders[item.path] ?? (depth === 0);
  };

  const handleToggleExpand = (path: string, currentExpanded: boolean) => {
    setExpandedFolders(prev => ({
      ...prev,
      [path]: !currentExpanded,
    }));
  };

  const getAllFolderPaths = (items: FileItem[]): string[] => {
    const paths: string[] = [];
    const traverse = (list: FileItem[]) => {
      for (const item of list) {
        if (item.type === "folder") {
          paths.push(item.path);
          if (item.children) {
            traverse(item.children);
          }
        }
      }
    };
    traverse(items);
    return paths;
  };

  const expandAll = () => {
    const paths = getAllFolderPaths(files);
    const newExpanded: Record<string, boolean> = {};
    for (const path of paths) {
      newExpanded[path] = true;
    }
    setExpandedFolders(newExpanded);
  };

  const collapseAll = () => {
    const paths = getAllFolderPaths(files);
    const newExpanded: Record<string, boolean> = {};
    for (const path of paths) {
      newExpanded[path] = false;
    }
    setExpandedFolders(newExpanded);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && newItemName.trim()) {
      if (isCreating === "file") {
        onCreateFile?.(newItemName.trim());
      } else {
        onCreateFolder?.(newItemName.trim());
      }
      setIsCreating(null);
      setNewItemName("");
    } else if (e.key === "Escape") {
      setIsCreating(null);
      setNewItemName("");
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-bg-elevated">
      <div className="h-9 flex items-center justify-between px-3 shrink-0 select-none">
        <span className="text-[11px] font-bold text-text-secondary uppercase tracking-wider">
          Explorer ({totalFileCount})
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsCreating("file")}
            className="p-1 rounded text-text-tertiary hover:text-text-primary hover:bg-bg-overlay/60 transition-colors cursor-pointer"
            title="New File"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setIsCreating("folder")}
            className="p-1 rounded text-text-tertiary hover:text-text-primary hover:bg-bg-overlay/60 transition-colors cursor-pointer"
            title="New Folder"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={expandAll}
            className="p-1 rounded text-text-tertiary hover:text-text-primary hover:bg-bg-overlay/60 transition-colors cursor-pointer"
            title="Expand All"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={collapseAll}
            className="p-1 rounded text-text-tertiary hover:text-text-primary hover:bg-bg-overlay/60 transition-colors cursor-pointer"
            title="Collapse All"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="px-3 pb-2 shrink-0">
        <div className="relative flex items-center bg-bg-overlay/40 border border-border-faint rounded focus-within:border-accent px-1.5 py-0.5 h-6">
          <Search className="w-3 h-3 text-text-tertiary mr-1.5 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files..."
            className="bg-transparent border-0 outline-none text-xs text-text-primary placeholder:text-text-tertiary flex-1 w-full"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="p-0.5 text-text-tertiary hover:text-text-primary shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {isCreating && (
        <div className="flex items-center gap-1.5 h-[28px] px-3 bg-bg-overlay/60 border-l-2 border-accent shrink-0 select-none">
          {isCreating === "folder" ? (
            <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          ) : (
            <File className="w-3.5 h-3.5 text-text-tertiary shrink-0" />
          )}
          <input
            type="text"
            autoFocus
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder={`Name your ${isCreating}...`}
            onBlur={() => {
              setIsCreating(null);
              setNewItemName("");
            }}
            onKeyDown={handleInputKeyDown}
            className="bg-transparent border-0 outline-none text-[13px] font-medium text-text-primary placeholder:text-text-tertiary flex-1 w-full p-0"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {files.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none h-full">
            <Folder className="w-8 h-8 text-text-tertiary/60 mb-3" />
            <h3 className="text-sm font-semibold text-text-secondary mb-1">
              No Project Files
            </h3>
            <p className="text-xs text-text-tertiary max-w-[200px] leading-normal">
              Create a file or folder to start building.
            </p>
          </div>
        ) : processedFiles.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none h-full">
            <Search className="w-8 h-8 text-text-tertiary/60 mb-3" />
            <h3 className="text-sm font-semibold text-text-secondary mb-1">
              No Results Found
            </h3>
            <p className="text-xs text-text-tertiary max-w-[200px] leading-normal">
              No files or folders match your search query.
            </p>
          </div>
        ) : (
          processedFiles.map((file, index) => (
            <FileNode
              key={`${file.path}-${index}`}
              item={file}
              depth={0}
              onFileClick={onFileSelect}
              selectedFilePath={selectedFilePath}
              onDeleteFile={onDeleteFile}
              onRenameStart={onRename ? handleRenameStart : undefined}
              editingPath={editingItem?.path ?? null}
              editingName={editingName}
              editingError={editingError}
              onEditingNameChange={(val) => {
                setEditingName(val);
                if (editingError) setEditingError(null);
              }}
              onRenameSubmit={handleRenameSubmit}
              onRenameCancel={handleRenameCancel}
              isExpanded={resolveExpanded(file, 0)}
              onToggleExpand={handleToggleExpand}
              resolveExpanded={resolveExpanded}
              isNew={newFilePaths.has(file.path)}
            />
          ))
        )}
      </div>
    </div>
  );
}

