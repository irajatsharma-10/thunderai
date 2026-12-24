import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FileExplorer } from "./FileExplorer";
import type { FileItem } from "@/types/fileViewer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("FileExplorer rename", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const mount = (ui: React.ReactElement) => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(ui);
    });
    return container;
  };

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  });

  const files: FileItem[] = [
    {
      name: "src",
      type: "folder",
      path: "/src",
      children: [{ name: "App.tsx", type: "file", path: "/src/App.tsx", content: "" }],
    },
  ];

  it("renames a folder inline on Enter", () => {
    const onRename = vi.fn().mockReturnValue(true);
    const el = mount(
      <FileExplorer files={files} onFileSelect={() => undefined} onRename={onRename} />,
    );

    const renameBtn = el.querySelector(
      'button[aria-label="Rename folder src"]',
    ) as HTMLButtonElement;
    expect(renameBtn).not.toBeNull();
    act(() => {
      renameBtn.click();
    });

    const input = el.querySelector('input[aria-label="Rename src"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      setInputValue(input, "app");
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(onRename).toHaveBeenCalledWith("/src", "app");
  });

  it("renames a file inline and blocks invalid slash names", () => {
    const onRename = vi.fn().mockReturnValue(true);
    const el = mount(
      <FileExplorer files={files} onFileSelect={() => undefined} onRename={onRename} />,
    );

    const renameBtn = el.querySelector(
      'button[aria-label="Rename file App.tsx"]',
    ) as HTMLButtonElement;
    expect(renameBtn).not.toBeNull();
    act(() => {
      renameBtn.click();
    });

    const input = el.querySelector('input[aria-label="Rename App.tsx"]') as HTMLInputElement;
    act(() => {
      setInputValue(input, "bad/name.tsx");
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(onRename).not.toHaveBeenCalled();
    expect(el.textContent).toMatch(/slashes/i);

    act(() => {
      setInputValue(input, "Main.tsx");
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(onRename).toHaveBeenCalledWith("/src/App.tsx", "Main.tsx");
  });
});
