import { describe, expect, it } from "vitest";
import { reactStarterTemplate } from "./reactStarterTemplate";
import lock from "./react-starter-lock.json";
import { PREINSTALLED } from "@/lib/ai/prompts/buildSystemPrompt";

function starterPackageJson() {
  const match = reactStarterTemplate.match(/filePath="package\.json">\n([\s\S]*?)<\/boltAction>/);
  if (!match?.[1]) throw new Error("starter has no package.json");
  return JSON.parse(match[1]) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
}

describe("react starter", () => {
  it("lockfile matches the starter package.json, so npm skips resolution", () => {
    const pkg = starterPackageJson();
    const root = (lock as { packages: Record<string, { dependencies?: object; devDependencies?: object }> }).packages[""];
    expect(root?.dependencies).toEqual(pkg.dependencies);
    expect(root?.devDependencies).toEqual(pkg.devDependencies);
  });

  it("does not ship heavy packages that slow the in-browser install", () => {
    const pkg = starterPackageJson();
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const heavy of ["@vitejs/plugin-react", "recharts", "date-fns", "typescript"]) {
      expect(all).not.toHaveProperty(heavy);
    }
  });

  it("the AI is told about every preinstalled runtime package", () => {
    for (const name of Object.keys(starterPackageJson().dependencies)) {
      expect(PREINSTALLED).toContain(name);
    }
  });
});
