import { describe, expect, it } from "vitest";
import { computeRenamedPath, rebasePath, renamePathInTree, validateEntryName } from "./treeRename";
import type { FileItem } from "@/types/fileViewer";

describe("treeRename", () => {
  it("validates file and folder names safely", () => {
    expect(validateEntryName("")).toMatch(/empty/i);
    expect(validateEntryName("..")).toMatch(/valid/i);
    expect(validateEntryName("src/app")).toMatch(/slashes/i);
    expect(validateEntryName("Button.tsx")).toBeNull();
  });

  it("computes renamed paths preserving parent directories", () => {
    expect(computeRenamedPath("/src/components/Button.tsx", "Btn.tsx")).toBe(
      "/src/components/Btn.tsx",
    );
    expect(computeRenamedPath("/src", "app")).toBe("/app");
  });

  it("renames files and recursively rebases folder descendants", () => {
    const tree: FileItem[] = [
      {
        name: "src",
        type: "folder",
        path: "/src",
        children: [
          {
            name: "components",
            type: "folder",
            path: "/src/components",
            children: [
              {
                name: "Button.tsx",
                type: "file",
                path: "/src/components/Button.tsx",
                content: "export const Button = () => null;",
              },
            ],
          },
        ],
      },
      { name: "index.html", type: "file", path: "/index.html", content: "<html></html>" },
    ];

    const fileResult = renamePathInTree(tree, "/src/components/Button.tsx", "PrimaryButton.tsx");
    expect(fileResult?.nextPath).toBe("/src/components/PrimaryButton.tsx");
    expect(fileResult?.nextTree[0].children?.[0].children?.[0]).toMatchObject({
      name: "PrimaryButton.tsx",
      path: "/src/components/PrimaryButton.tsx",
    });

    const folderResult = renamePathInTree(tree, "/src/components", "ui");
    expect(folderResult?.nextPath).toBe("/src/ui");
    expect(folderResult?.nextTree[0].children?.[0]).toMatchObject({
      name: "ui",
      path: "/src/ui",
    });
    expect(folderResult?.nextTree[0].children?.[0].children?.[0]).toMatchObject({
      name: "Button.tsx",
      path: "/src/ui/Button.tsx",
    });

    expect(rebasePath("/src/components/Button.tsx", "/src/components", "/src/ui")).toBe(
      "/src/ui/Button.tsx",
    );
    expect(rebasePath("/index.html", "/src/components", "/src/ui")).toBeNull();
  });

  it("refuses to overwrite an existing sibling", () => {
    const tree: FileItem[] = [
      { name: "a.ts", type: "file", path: "/a.ts", content: "" },
      { name: "b.ts", type: "file", path: "/b.ts", content: "" },
    ];
    expect(renamePathInTree(tree, "/a.ts", "b.ts")).toBeNull();
  });
});
