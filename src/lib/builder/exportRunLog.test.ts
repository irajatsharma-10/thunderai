import { describe, expect, it } from "vitest";
import { buildRunLogPayload } from "./exportRunLog";
import { INITIAL_INSTALL_TELEMETRY } from "@/lib/webcontainer/installDiagnostics";
import { StepType } from "@/types/steps";

describe("buildRunLogPayload", () => {
  it("packages prompt, flattened files, errors, and eval findings without duplicating step code", () => {
    const payload = buildRunLogPayload({
      projectId: "proj-1",
      projectTitle: "Yoga Studio",
      prompt: "build a booking page",
      generationError: "Chat request failed (502)",
      runtimeStatus: "ready",
      runtimeError: null,
      installTelemetry: INITIAL_INSTALL_TELEMETRY,
      builderEvents: [{ type: "thinking", timestamp: 1000 }],
      steps: [
        {
          id: 1,
          title: "Create App.tsx",
          description: "",
          type: StepType.CreateFile,
          status: "completed",
          path: "src/App.tsx",
          code: "export default function App() {}",
        },
      ],
      files: [
        {
          name: "src",
          type: "folder",
          path: "/src",
          children: [
            {
              name: "App.tsx",
              type: "file",
              path: "/src/App.tsx",
              content: "export default function App() {}",
            },
          ],
        },
      ],
      llmMessages: [
        { role: "user", content: "build a booking page" },
        {
          role: "assistant",
          content: '<boltArtifact id="a" title="A"><boltAction type="file" filePath="src/App.tsx">export default function App() {}</boltAction></boltArtifact>',
        },
      ],
    });

    expect(payload.schemaVersion).toBe("thunder-run-v1");
    expect(payload.outcome.generationError).toBe("Chat request failed (502)");
    expect(payload.files).toEqual([
      { path: "src/App.tsx", content: "export default function App() {}" },
    ]);
    expect(payload.steps[0]).not.toHaveProperty("code");
    expect(payload.evals).toHaveLength(1);
    expect(payload.evals[0]?.turnIndex).toBe(0);
  });
});
