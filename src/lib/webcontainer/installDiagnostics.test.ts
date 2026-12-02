import { describe, it, expect } from "vitest";
import {
  detectInstallStage,
  diffAddedPackages,
  parseInstallError,
} from "./installDiagnostics";

describe("installDiagnostics", () => {
  it("transitions install stages from npm output chunks", () => {
    expect(detectInstallStage("npm sill idealTree buildDeps", "idle")).toBe("resolving");
    expect(detectInstallStage("npm http fetch GET 200 https://registry.npmjs.org/lucide-react", "resolving")).toBe("fetching");
    expect(detectInstallStage("npm info reify:lucide-react unpacking", "fetching")).toBe("linking");
    expect(detectInstallStage("added 42 packages in 4s", "linking")).toBe("verifying");
  });

  it("parses 404 package errors into human-readable diagnostics", () => {
    const err = parseInstallError("npm ERR! 404 Not Found - GET https://registry.npmjs.org/nonexistent-pkg-xyz", 1);
    expect(err.failingPackage).toBe("nonexistent-pkg-xyz");
    expect(err.summary).toContain("nonexistent-pkg-xyz");
  });

  it("parses timeout errors explicitly", () => {
    const err = parseInstallError("still resolving...", undefined, true);
    expect(err.summary).toContain("timed out");
    expect(err.failingCommand).toBe("npm install");
  });

  it("diffs added or updated packages between manifests", () => {
    const prev = JSON.stringify({ dependencies: { react: "^19.0.0" } });
    const next = JSON.stringify({ dependencies: { react: "^19.0.0", "lucide-react": "^0.500.0" } });
    expect(diffAddedPackages(prev, next)).toEqual(["lucide-react@^0.500.0"]);
  });

});