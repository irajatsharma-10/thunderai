import { describe, expect, it } from "vitest";
import {
  buildCustomDomain,
  buildDefaultSubdomain,
  flattenProjectFilesForDeploy,
  isMissingDeploymentColumnError,
  isValidSubdomain,
  normalizeBaseDomain,
  prepareDeployFiles,
  sanitizeSubdomain,
  validateSubdomain,
} from "./deployHelpers";
import type { FileItem } from "@/types/fileViewer";

describe("deployHelpers", () => {
  it("normalizes base domain values safely", () => {
    expect(normalizeBaseDomain("https://*.sites.airajat.dev/")).toBe("sites.airajat.dev");
    expect(normalizeBaseDomain("  Airajat.Dev ")).toBe("airajat.dev");
    expect(normalizeBaseDomain("not a domain")).toBeUndefined();
    expect(normalizeBaseDomain("")).toBeUndefined();
  });

  it("sanitizes and builds deterministic default subdomains", () => {
    expect(sanitizeSubdomain("My Portfolio!! Site")).toBe("my-portfolio-site");
    expect(sanitizeSubdomain("---")).toBe("thunder-app");
    const slug = buildDefaultSubdomain(
      "Coffee Shop Landing",
      "12345678-abcd-ef00-1111-222233334444",
    );
    expect(slug).toBe("coffee-shop-landing-123456");
    expect(isValidSubdomain(slug)).toBe(true);
  });

  it("blocks reserved and invalid subdomains", () => {
    expect(validateSubdomain("thunder")).toMatch(/reserved/i);
    expect(validateSubdomain("www")).toMatch(/reserved/i);
    expect(validateSubdomain("api")).toMatch(/reserved/i);
    expect(validateSubdomain("ab")).toMatch(/at least 3/i);
    expect(validateSubdomain("-bad")).toMatch(/lowercase/i);
    expect(validateSubdomain("bad-")).toMatch(/lowercase/i);
    expect(validateSubdomain("my-cool-app")).toBeNull();
  });

  it("builds custom domains only for valid base domains and labels", () => {
    expect(buildCustomDomain("my-app", "sites.airajat.dev")).toBe("my-app.sites.airajat.dev");
    expect(buildCustomDomain("thunder", "airajat.dev")).toBeUndefined();
    expect(buildCustomDomain("my-app", undefined)).toBeUndefined();
  });

  it("flattens project files while skipping node_modules, dist, .git, and .env secrets", () => {
    const files: FileItem[] = [
      {
        name: "src",
        type: "folder",
        path: "/src",
        children: [
          { name: "App.tsx", type: "file", path: "/src/App.tsx", content: "export default 1" },
        ],
      },
      {
        name: "node_modules",
        type: "folder",
        path: "/node_modules",
        children: [{ name: "pkg.js", type: "file", path: "/node_modules/pkg.js", content: "x" }],
      },
      {
        name: "dist",
        type: "folder",
        path: "/dist",
        children: [{ name: "index.html", type: "file", path: "/dist/index.html", content: "y" }],
      },
      { name: ".env", type: "file", path: "/.env", content: "SECRET=123" },
      { name: ".env.local", type: "file", path: "/.env.local", content: "SECRET=456" },
      { name: ".env.example", type: "file", path: "/.env.example", content: "API_KEY=" },
      { name: "package.json", type: "file", path: "/package.json", content: "{}" },
    ];

    const flattened = flattenProjectFilesForDeploy(files);
    expect(flattened.map((f) => f.file).sort()).toEqual([
      ".env.example",
      "package.json",
      "src/App.tsx",
    ]);
  });

  it("prepares Vite projects with SPA rewrite vercel.json", () => {
    const files: FileItem[] = [
      {
        name: "package.json",
        type: "file",
        path: "/package.json",
        content: JSON.stringify({
          scripts: { build: "vite build" },
          devDependencies: { vite: "6.0.7" },
        }),
      },
      { name: "index.html", type: "file", path: "/index.html", content: "<html></html>" },
    ];

    const prepared = prepareDeployFiles(files);
    expect(prepared.kind).toBe("vite");
    expect(prepared.projectSettings).toEqual({
      framework: "vite",
      buildCommand: "npm run build",
      outputDirectory: "dist",
    });
    const vercelJson = prepared.files.find((f) => f.file === "vercel.json");
    expect(vercelJson).toBeDefined();
    expect(JSON.parse(vercelJson!.data)).toEqual({
      rewrites: [{ source: "/(.*)", destination: "/index.html" }],
    });
  });

  it("adapts Express starter server.js for Vercel serverless export", () => {
    const files: FileItem[] = [
      {
        name: "package.json",
        type: "file",
        path: "/package.json",
        content: JSON.stringify({
          type: "module",
          dependencies: { express: "^5.2.1" },
        }),
      },
      {
        name: "src",
        type: "folder",
        path: "/src",
        children: [
          {
            name: "server.js",
            type: "file",
            path: "/src/server.js",
            content: [
              "import express from 'express'",
              "const app = express()",
              "const port = Number(process.env.PORT || 3000)",
              "app.get('/', (_req, res) => res.json({ ok: true }))",
              "app.listen(port, '0.0.0.0', () => {",
              "  console.log(`Server listening on http://localhost:${port}`)",
              "})",
            ].join("\n"),
          },
        ],
      },
    ];

    const prepared = prepareDeployFiles(files);
    expect(prepared.kind).toBe("node");
    const entry = prepared.files.find((f) => f.file === "src/server.js")!;
    expect(entry.data).toContain("if (!process.env.VERCEL) {");
    expect(entry.data).toContain("export default app;");
  });

  it("detects missing deployment column errors cleanly", () => {
    expect(
      isMissingDeploymentColumnError({
        code: "42703",
        message: "column projects.deployment does not exist",
      }),
    ).toBe(true);
    expect(
      isMissingDeploymentColumnError({
        code: "PGRST204",
        message: "Could not find the 'deployment' column",
      }),
    ).toBe(true);
    expect(isMissingDeploymentColumnError({ code: "42501", message: "permission denied" })).toBe(
      false,
    );
  });
});
