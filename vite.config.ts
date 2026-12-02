import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

const loadedDevEnvKeys = new Set<string>();

export default defineConfig(({ command }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  css: {
    transformer: "lightningcss",
  },
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
    ],
  },
  plugins: [
    {
      name: "thunder:load-server-env-in-dev",
      apply: "serve",
      config(_, { mode }) {
        const env = loadEnv(mode, process.cwd(), "");
        for (const [key, value] of Object.entries(env)) {
          if (process.env[key] === undefined || loadedDevEnvKeys.has(key)) {
            process.env[key] = value;
            loadedDevEnvKeys.add(key);
          }
        }
      },
    },
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/server/**"],
          specifiers: ["server-only"],
        },
      },
    }),
    ...(command === "build"
      ? [nitro({ defaultPreset: "cloudflare-module" })]
      : []),
    viteReact(),
  ],
}));
