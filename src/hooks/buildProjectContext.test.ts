import { describe, it, expect } from "vitest";
import { buildProjectContextMessage } from "./useBuilderEngine";
import type { FileItem } from "@/types/fileViewer";

const file = (path: string, content: string): FileItem => ({
  name: path.split("/").pop() ?? path,
  path,
  type: "file",
  content,
});

describe("buildProjectContextMessage", () => {
  it("always includes project wiring files even when unrelated to the prompt", () => {
    const msg = buildProjectContextMessage(
      [
        file("package.json", `{"name":"demo"}`),
        file("src/App.tsx", "export default function App() { return null }"),
        file("src/components/Cart.tsx", "export const Cart = () => null"),
      ],
      "make the cart button bigger"
    );
    expect(msg.content).toContain("/home/project/package.json");
    expect(msg.content).toContain("/home/project/src/App.tsx");
    expect(msg.content).toContain("/home/project/src/components/Cart.tsx");
  });

  it("omits large irrelevant files and says so", () => {
    const hugeIrrelevant = "x".repeat(200_000);
    const msg = buildProjectContextMessage(
      [
        file("package.json", `{"name":"demo"}`),
        file("src/components/Cart.tsx", "export const Cart = () => null"),
        file("src/data/unrelated.ts", hugeIrrelevant),
      ],
      "make the cart button bigger"
    );
    expect(msg.content).toContain("/home/project/src/components/Cart.tsx");
    expect(msg.content).not.toContain("/home/project/src/data/unrelated.ts");
    expect(msg.content).toMatch(/omitted as irrelevant/);
  });

  it("never includes package-lock.json", () => {
    const msg = buildProjectContextMessage(
      [file("package-lock.json", "{}"), file("src/App.tsx", "x")],
      "change the homepage"
    );
    expect(msg.content).not.toContain("package-lock.json");
  });
});
