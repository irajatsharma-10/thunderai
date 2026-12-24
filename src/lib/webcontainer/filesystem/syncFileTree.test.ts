import { describe, expect, it } from "vitest";
import type { WebContainer } from "@webcontainer/api";
import {
  areFileTreesEqual,
  buildTerminalFixPrompt,
  readWebContainerTree,
  sortFileTree,
  stripAnsiCodes,
} from "./syncFileTree";
import type { FileItem } from "@/types/fileViewer";

function createFakeContainer(
  entriesByDir: Record<string, { name: string; isDir: boolean }[]>,
  files: Record<string, string | Uint8Array>,
): WebContainer {
  const encoder = new TextEncoder();
  return {
    fs: {
      readdir: async (dir: string) =>
        (entriesByDir[dir] ?? []).map((entry) => ({
          name: entry.name,
          isDirectory: () => entry.isDir,
          isFile: () => !entry.isDir,
        })),
      readFile: async (filePath: string) => {
        const val = files[filePath];
        if (val === undefined) throw new Error(`ENOENT: ${filePath}`);
        return typeof val === "string" ? encoder.encode(val) : val;
      },
    },
  } as unknown as WebContainer;
}

describe("syncFileTree", () => {
  it("reads folders (including empty mkdir folders) and files while ignoring node_modules/dist/.git", async () => {
    const wc = createFakeContainer(
      {
        "/": [
          { name: "node_modules", isDir: true },
          { name: "dist", isDir: true },
          { name: ".git", isDir: true },
          { name: "rajat", isDir: true },
          { name: "src", isDir: true },
          { name: "package.json", isDir: false },
          { name: ".DS_Store", isDir: false },
        ],
        "/rajat": [],
        "/src": [
          { name: "nested", isDir: true },
          { name: "App.tsx", isDir: false },
        ],
        "/src/nested": [],
      },
      {
        "/package.json": '{"name":"demo"}',
        "/src/App.tsx": "export default function App() { return null }",
      },
    );

    const tree = await readWebContainerTree(wc);
    expect(tree).toEqual([
      { name: "rajat", type: "folder", path: "/rajat", children: [] },
      {
        name: "src",
        type: "folder",
        path: "/src",
        children: [
          { name: "nested", type: "folder", path: "/src/nested", children: [] },
          {
            name: "App.tsx",
            type: "file",
            path: "/src/App.tsx",
            content: "export default function App() { return null }",
          },
        ],
      },
      { name: "package.json", type: "file", path: "/package.json", content: '{"name":"demo"}' },
    ]);
  });

  it("compares trees independent of insertion order and detects new empty folders", () => {
    const a: FileItem[] = [
      { name: "package.json", type: "file", path: "/package.json", content: "{}" },
      { name: "src", type: "folder", path: "/src", children: [] },
    ];
    const b: FileItem[] = sortFileTree([
      { name: "src", type: "folder", path: "/src", children: [] },
      { name: "package.json", type: "file", path: "/package.json", content: "{}" },
    ]);
    expect(areFileTreesEqual(a, b)).toBe(true);

    const c: FileItem[] = [...a, { name: "rajat", type: "folder", path: "/rajat", children: [] }];
    expect(areFileTreesEqual(a, c)).toBe(false);
  });

  it("strips ANSI color sequences and builds a clean AI fix prompt", () => {
    expect(stripAnsiCodes("\x1b[31mError:\x1b[0m Missing module")).toBe("Error: Missing module");
    const prompt = buildTerminalFixPrompt(
      "Development server exited with code 1.",
      "\x1b[31mCannot find package 'lucide-react'\x1b[0m",
    );
    expect(prompt).toContain("Development server exited with code 1.");
    expect(prompt).toContain("Cannot find package 'lucide-react'");
    expect(prompt).not.toContain("\x1b[");
  });
});
