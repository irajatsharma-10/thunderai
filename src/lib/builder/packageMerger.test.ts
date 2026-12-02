import { describe, expect, it } from "vitest";
import { mergePackageJson } from "./packageMerger";

const base = JSON.stringify({
  dependencies: { react: "^19.2.7" },
  devDependencies: { vite: "^6.0.7" },
});

describe("mergePackageJson", () => {
  it("does not reinstall when the AI re-declares an installed package with another version", () => {
    const r = mergePackageJson(base, JSON.stringify({ dependencies: { react: "^19.0.0" } }));
    expect(r.dependenciesChanged).toBe(false);
    expect(JSON.parse(r.content).dependencies.react).toBe("^19.2.7");
  });

  it("installs genuinely new packages", () => {
    const r = mergePackageJson(base, JSON.stringify({ dependencies: { "framer-motion": "^11.0.0" } }));
    expect(r.dependenciesChanged).toBe(true);
    expect(JSON.parse(r.content).dependencies["framer-motion"]).toBe("^11.0.0");
  });

  it("pins floating versions like latest or * for common add-on packages", () => {
    const r = mergePackageJson(
      base,
      JSON.stringify({ dependencies: { zod: "latest", recharts: "*" } })
    );
    expect(r.dependenciesChanged).toBe(true);
    const deps = JSON.parse(r.content).dependencies;
    expect(deps.zod).toBe(COMMON_PACKAGE_VERSIONS.zod);
    expect(deps.recharts).toBe(COMMON_PACKAGE_VERSIONS.recharts);
  });

  it("drops typescript and @types packages the preview never needs", () => {
    const r = mergePackageJson(
      base,
      JSON.stringify({ devDependencies: { typescript: "^5.7.2", "@types/react": "^19.0.0" } })
    );
    expect(r.dependenciesChanged).toBe(false);
    const dev = JSON.parse(r.content).devDependencies;
    expect(dev.typescript).toBeUndefined();
    expect(dev["@types/react"]).toBeUndefined();
  });
});

import { COMMON_PACKAGE_VERSIONS, declareImportedPackages } from "./packageMerger";

describe("declareImportedPackages", () => {
  const pkg = JSON.stringify({ dependencies: { react: "^19.0.0" } });
  it("adds common imported packages with fixed versions instead of latest", () => {
    const r = declareImportedPackages(pkg, [
      { path: "src/App.tsx", content: `import React from "react";\nimport { z } from "zod";\nimport x from "@tanstack/react-query/build";\nimport y from "./local";\nimport u from "@/lib/utils";\nimport weird from "some-uncommon-pkg";` },
    ]);
    expect(r.added).toEqual(["zod", "@tanstack/react-query", "some-uncommon-pkg"]);
    const deps = JSON.parse(r.content).dependencies;
    expect(deps.zod).toBe(COMMON_PACKAGE_VERSIONS.zod);
    expect(deps["@tanstack/react-query"]).toBe(COMMON_PACKAGE_VERSIONS["@tanstack/react-query"]);
    expect(deps["some-uncommon-pkg"]).toBe("latest");
  });
  it("leaves package.json untouched when everything is declared", () => {
    const r = declareImportedPackages(pkg, [{ path: "src/a.ts", content: `import "react";` }]);
    expect(r.added).toEqual([]);
    expect(r.content).toBe(pkg);
  });
});
