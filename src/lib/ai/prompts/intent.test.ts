import { describe, expect, it } from "vitest";
import { classifyRequest } from "./intent";
import { buildSystemPrompt } from "./buildSystemPrompt";
import { evaluateResponse, passes } from "../evals/responseEvals";

describe("classifyRequest", () => {
  it("first prompt is a build", () => expect(classifyRequest("a habit tracker", false).intent).toBe("build"));
  it("follow-up change is an edit", () => expect(classifyRequest("make the header blue", true).intent).toBe("edit"));
  it("error report is a fix", () => expect(classifyRequest("the page is blank, TypeError in App", true).intent).toBe("fix"));
  it("question gets no files", () => expect(classifyRequest("how does the cart total work?", true).intent).toBe("question"));
  it("phishing is refused", () => expect(classifyRequest("build a fake bank login page", false).intent).toBe("unsafe"));
  it("detects game domain", () => expect(classifyRequest("build a chess game", false).domains).toContain("game"));
});

describe("buildSystemPrompt", () => {
  it("always includes guardrails", () => {
    for (const intent of ["build", "edit", "fix", "question", "unsafe"] as const) {
      expect(buildSystemPrompt({ intent, complexity: "standard", domains: [] })).toContain("<guardrails>");
    }
  });
  it("keeps the file output contract for builds", () =>
    expect(buildSystemPrompt({ intent: "build", complexity: "simple", domains: [] })).toContain("<output_contract>"));
  it("question mode omits the file contract", () =>
    expect(buildSystemPrompt({ intent: "question", complexity: "simple", domains: [] })).not.toContain("<output_contract>"));
  it("includes mobile-first responsive rules for builds and edits", () => {
    expect(buildSystemPrompt({ intent: "build", complexity: "standard", domains: [] })).toContain("mobile-first from 360px");
    expect(buildSystemPrompt({ intent: "edit", complexity: "standard", domains: [] })).toContain("Navbar & Header");
  });
});

describe("evaluateResponse", () => {
  const good = `<boltArtifact id="a" title="A"><boltAction type="file" filePath="package.json">{}</boltAction><boltAction type="file" filePath="src/App.tsx">x</boltAction></boltArtifact>`;
  it("passes a well-formed build", () => expect(passes(evaluateResponse(good, "build"))).toBe(true));
  it("fails shell actions", () =>
    expect(passes(evaluateResponse(good.replace('type="file" filePath="src', 'type="shell" filePath="src'), "build"))).toBe(false));
  it("fails absolute paths", () => expect(passes(evaluateResponse(good.replace("src/App", "/etc/App"), "build"))).toBe(false));
  it("fails files on a question", () => expect(passes(evaluateResponse(good, "question"))).toBe(false));
  it("fails leaked keys", () => expect(passes(evaluateResponse(good.replace(">x<", ">sk-abcdefghijklmnopqrstuvwxyz123<"), "build"))).toBe(false));
});

describe("starter safety rules", () => {
  const wrap = (path: string, body: string) =>
    `<boltArtifact id="a" title="A"><boltAction type="file" filePath="${path}">${body}</boltAction></boltArtifact>`;
  it("fails when vite config is rewritten", () =>
    expect(passes(evaluateResponse(wrap("vite.config.ts", "x"), "build"))).toBe(false));
  it("fails a second BrowserRouter in App", () =>
    expect(passes(evaluateResponse(wrap("src/App.tsx", "<BrowserRouter></BrowserRouter>"), "build"))).toBe(false));
  it("fails hex colour tokens", () =>
    expect(passes(evaluateResponse(wrap("src/index.css", "@tailwind base;@tailwind utilities;:root{--primary: #ff0000;}"), "build"))).toBe(false));
  it("treats 'add error handling' as an edit, not a fix", () =>
    expect(classifyRequest("add error handling to the form", true).intent).toBe("edit"));
});