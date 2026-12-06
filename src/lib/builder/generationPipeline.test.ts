import { describe, expect, it, vi } from "vitest";
import { generationPipeline } from "./generationPipeline";
import { INITIAL_INSTALL_TELEMETRY } from "@/lib/webcontainer/installDiagnostics";
import type { BuilderRuntime } from "@/types/runtime";

describe("generationPipeline follow-up write order", () => {
  it("writes CSS and hooks/lib modules before components when preview is already running", async () => {
    const writeOrder: string[] = [];
    const runtime: BuilderRuntime = {
      status: "ready",
      error: null,
      installTelemetry: INITIAL_INSTALL_TELEMETRY,
      mount: vi.fn(async () => {}),
      writeFile: vi.fn(async (path: string) => {
        writeOrder.push(path);
      }),
      deleteFile: vi.fn(async () => {}),
      createDirectory: vi.fn(async () => {}),
      runShell: vi.fn(async () => {}),
      readFile: vi.fn(async () => '{"name":"app","dependencies":{"react":"^19.0.0"}}'),
      scheduleInstall: vi.fn(async () => {}),
      retryInstall: vi.fn(async () => {}),
      rollbackDependencies: vi.fn(async () => {}),
    };

    const response = `<boltArtifact id="dark" title="Add dark theme">
  <boltAction type="file" filePath="src/components/Navbar.tsx">
import { useTheme } from "@/hooks/useTheme";
export function Navbar() { return useTheme(); }
  </boltAction>
  <boltAction filePath="src/hooks/useTheme.ts" type="file">
export function useTheme() { return "dark"; }
  </boltAction>
  <boltAction type="file" filePath="src/index.css">
:root { color-scheme: dark; }
  </boltAction>
</boltArtifact>`;

    await generationPipeline({
      response,
      steps: [],
      runtime,
      setSteps: vi.fn(),
      setFiles: vi.fn(),
      setLlmMessages: vi.fn(),
    });

    expect(writeOrder).toEqual([
      "src/index.css",
      "src/hooks/useTheme.ts",
      "src/components/Navbar.tsx",
    ]);
    expect(runtime.mount).not.toHaveBeenCalled();
  });
});
