import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DeployDialog } from "./DeployDialog";
import type { FileItem } from "@/types/fileViewer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockGetConfig = vi.fn();
const mockDeployProject = vi.fn();
const mockGetStatus = vi.fn();
const mockVerifyDomain = vi.fn();

vi.mock("@/lib/api/deploy.functions", () => ({
  getDeployConfigStatus: (...args: unknown[]) => mockGetConfig(...args),
  deployProject: (...args: unknown[]) => mockDeployProject(...args),
  getDeploymentStatus: (...args: unknown[]) => mockGetStatus(...args),
  verifyCustomDomain: (...args: unknown[]) => mockVerifyDomain(...args),
}));

const files: FileItem[] = [
  { name: "index.html", type: "file", path: "/index.html", content: "<h1>Hi</h1>" },
];

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("DeployDialog", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const mount = async (ui: React.ReactElement) => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(ui);
    });
    await flushPromises();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetConfig.mockResolvedValue({
      configured: true,
      baseDomain: "sites.airajat.dev",
      hasTeamId: false,
    });
  });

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

  it("shows the custom base domain suffix and validates reserved subdomains", async () => {
    await mount(
      <DeployDialog
        open
        onOpenChange={() => undefined}
        projectId="12345678-abcd-ef00-1111-222233334444"
        projectTitle="Portfolio"
        files={files}
        deployment={null}
        onDeploymentChange={() => undefined}
      />,
    );

    expect(document.body.textContent).toContain(".sites.airajat.dev");

    const input = document.getElementById("deploy-subdomain-input") as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      setInputValue(input, "thunder");
    });

    expect(document.body.textContent).toMatch(/reserved/i);
    const deployBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Deploy now"),
    );
    expect(deployBtn?.disabled).toBe(true);
  });

  it("deploys and calls onDeploymentChange with the live deployment", async () => {
    const onDeploymentChange = vi.fn();
    mockDeployProject.mockResolvedValue({
      persisted: true,
      deployment: {
        provider: "vercel",
        deploymentId: "dpl_123",
        vercelProjectName: "my-site",
        deploymentUrl: "https://my-site.vercel.app",
        liveUrl: "https://my-site.sites.airajat.dev",
        customDomain: "my-site.sites.airajat.dev",
        customDomainVerified: true,
        subdomain: "my-site",
        state: "READY",
        createdAt: new Date().toISOString(),
      },
    });

    await mount(
      <DeployDialog
        open
        onOpenChange={() => undefined}
        projectId="12345678-abcd-ef00-1111-222233334444"
        projectTitle="My Site"
        files={files}
        deployment={null}
        onDeploymentChange={onDeploymentChange}
      />,
    );

    const input = document.getElementById("deploy-subdomain-input") as HTMLInputElement;
    act(() => {
      setInputValue(input, "my-site");
    });

    const deployBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Deploy now"),
    );
    expect(deployBtn).toBeDefined();
    await act(async () => {
      deployBtn!.click();
    });
    await flushPromises();

    expect(mockDeployProject).toHaveBeenCalledWith({
      data: {
        projectId: "12345678-abcd-ef00-1111-222233334444",
        subdomain: "my-site",
        files,
      },
    });
    expect(onDeploymentChange).toHaveBeenCalledWith(
      expect.objectContaining({
        deploymentId: "dpl_123",
        liveUrl: "https://my-site.sites.airajat.dev",
      }),
    );
  });

  it("shows live link and redeploy button when already deployed", async () => {
    await mount(
      <DeployDialog
        open
        onOpenChange={() => undefined}
        projectId="12345678-abcd-ef00-1111-222233334444"
        projectTitle="My Site"
        files={files}
        deployment={{
          provider: "vercel",
          deploymentId: "dpl_live",
          vercelProjectName: "my-site",
          deploymentUrl: "https://my-site.vercel.app",
          liveUrl: "https://my-site.sites.airajat.dev",
          customDomain: "my-site.sites.airajat.dev",
          customDomainVerified: true,
          subdomain: "my-site",
          state: "READY",
          createdAt: new Date().toISOString(),
        }}
        onDeploymentChange={() => undefined}
      />,
    );

    const liveLink = Array.from(document.body.querySelectorAll("a")).find(
      (a) => a.textContent === "https://my-site.sites.airajat.dev",
    );
    expect(liveLink?.getAttribute("href")).toBe("https://my-site.sites.airajat.dev");
    const redeployBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Redeploy"),
    );
    expect(redeployBtn).toBeDefined();
  });
});
