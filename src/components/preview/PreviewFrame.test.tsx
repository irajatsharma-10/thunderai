import { describe, expect, it, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PreviewFrame } from "./PreviewFrame";
import { INITIAL_INSTALL_TELEMETRY } from "@/lib/webcontainer/installDiagnostics";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PreviewFrame", () => {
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

  it("keeps the preview iframe mounted while extra packages install", () => {
    const el = mount(
      <PreviewFrame
        status="installing"
        url="https://preview-example.local"
        installTelemetry={{
          ...INITIAL_INSTALL_TELEMETRY,
          stage: "fetching",
          startedAt: Date.now() - 4000,
          elapsedMs: 4000,
        }}
      />
    );

    const iframe = el.querySelector('iframe[title="Preview"]') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.src).toContain("https://preview-example.local");
    const statusPill = el.querySelector('[role="status"]');
    expect(statusPill?.textContent).toContain("Fetching packages");
  });

  it("shows the full loading screen only before an initial preview URL exists", () => {
    const el = mount(
      <PreviewFrame
        status="installing"
        url={null}
        installTelemetry={{
          ...INITIAL_INSTALL_TELEMETRY,
          stage: "resolving",
          elapsedMs: 2000,
        }}
      />
    );

    expect(el.querySelector('iframe[title="Preview"]')).toBeNull();
    expect(el.textContent).toContain("Preparing live preview");
  });

  it("hides the blank starter iframe and shows a retry state when initial generation fails", () => {
    let retried = false;
    const el = mount(
      <PreviewFrame
        status="ready"
        url="https://starter-preview.local"
        generationError="Upstream 502: high demand"
        hasGeneratedArtifact={false}
        onRetryGeneration={() => {
          retried = true;
        }}
      />
    );

    expect(el.querySelector('iframe[title="Preview"]')).toBeNull();
    expect(el.textContent).toContain("Generation failed");
    expect(el.textContent).toContain("Upstream 502: high demand");

    const retryBtn = Array.from(el.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Retry generation")
    );
    expect(retryBtn).toBeDefined();
    act(() => {
      retryBtn!.click();
    });
    expect(retried).toBe(true);
  });

  it("keeps the generated app preview visible if a follow-up edit fails", () => {
    const el = mount(
      <PreviewFrame
        status="ready"
        url="https://generated-app.local"
        generationError="Upstream 502: high demand"
        hasGeneratedArtifact={true}
      />
    );

    const iframe = el.querySelector('iframe[title="Preview"]') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.src).toContain("https://generated-app.local");
  });
});
