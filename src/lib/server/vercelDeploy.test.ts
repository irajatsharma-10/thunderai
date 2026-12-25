import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createVercelDeployment,
  deleteVercelProject,
  fetchVercelDeploymentStatus,
  getDeployConfigStatusFromEnv,
} from "./vercelDeploy.server";
import type { FileItem } from "@/types/fileViewer";

const sampleFiles: FileItem[] = [
  {
    name: "package.json",
    type: "file",
    path: "/package.json",
    content: JSON.stringify({
      scripts: { build: "vite build" },
      devDependencies: { vite: "6.0.7" },
    }),
  },
  {
    name: "index.html",
    type: "file",
    path: "/index.html",
    content: "<!doctype html><html></html>",
  },
];

describe("vercelDeploy.server", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("reads env config without exposing secret tokens", () => {
    process.env.VERCEL_TOKEN = "secret_token_value";
    process.env.VERCEL_DEPLOY_DOMAIN = "https://sites.airajat.dev/";
    process.env.VERCEL_TEAM_ID = "team_123";

    const status = getDeployConfigStatusFromEnv();
    expect(status).toEqual({
      configured: true,
      baseDomain: "sites.airajat.dev",
      hasTeamId: true,
    });
    expect(JSON.stringify(status)).not.toContain("secret_token_value");
  });

  it("creates a deployment and attaches the custom subdomain", async () => {
    process.env.VERCEL_TOKEN = "tok_test_123456";
    process.env.VERCEL_DEPLOY_DOMAIN = "sites.airajat.dev";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v13/deployments")) {
        return new Response(
          JSON.stringify({
            id: "dpl_1",
            name: "demo-123456",
            url: "demo-123456-abc.vercel.app",
            readyState: "BUILDING",
            projectId: "prj_1",
            inspectorUrl: "https://vercel.com/team/demo/dpl_1",
            createdAt: 1700000000000,
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v10/projects/prj_1/domains")) {
        return new Response(
          JSON.stringify({ name: "demo-site.sites.airajat.dev", verified: true }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const deployment = await createVercelDeployment({
      files: sampleFiles,
      projectName: "demo-123456",
      subdomain: "demo-site",
      attachBaseDomain: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(deployment.deploymentId).toBe("dpl_1");
    expect(deployment.customDomain).toBe("demo-site.sites.airajat.dev");
    expect(deployment.customDomainVerified).toBe(true);
    expect(deployment.liveUrl).toBe("https://demo-site.sites.airajat.dev");
    expect(deployment.deploymentUrl).toBe("https://demo-123456-abc.vercel.app");
  });

  it("keeps the vercel.app URL when attaching a custom subdomain fails", async () => {
    process.env.VERCEL_TOKEN = "tok_test_123456";
    process.env.VERCEL_DEPLOY_DOMAIN = "sites.airajat.dev";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v13/deployments")) {
        return new Response(
          JSON.stringify({
            id: "dpl_2",
            name: "demo-site",
            url: "demo-site-xyz.vercel.app",
            readyState: "QUEUED",
            projectId: "prj_2",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v10/projects/prj_2/domains")) {
        return new Response(
          JSON.stringify({
            error: {
              code: "domain_already_in_use",
              message: "Domain is already in use by another project.",
            },
          }),
          { status: 409 },
        );
      }
      if (url.includes("/v9/projects/prj_2/domains/")) {
        return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404 });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const deployment = await createVercelDeployment({
      files: sampleFiles,
      projectName: "demo-site",
      subdomain: "demo-site",
      attachBaseDomain: true,
    });

    expect(deployment.customDomainError).toMatch(/already in use/i);
    expect(deployment.liveUrl).toBe("https://demo-site-xyz.vercel.app");
  });

  it("fetches build error lines when deployment reaches ERROR state", async () => {
    process.env.VERCEL_TOKEN = "tok_test_123456";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v13/deployments/dpl_err")) {
        return new Response(
          JSON.stringify({
            id: "dpl_err",
            name: "broken-app",
            url: "broken-app.vercel.app",
            readyState: "ERROR",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v3/deployments/dpl_err/events")) {
        return new Response(
          JSON.stringify([
            { payload: { text: "Build failed: Could not resolve ./Missing" } },
            { payload: { text: "Running npm run build" } },
          ]),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const { deployment, buildErrors } = await fetchVercelDeploymentStatus({
      existing: {
        provider: "vercel",
        deploymentId: "dpl_err",
        vercelProjectName: "broken-app",
        deploymentUrl: "https://broken-app.vercel.app",
        liveUrl: "https://broken-app.vercel.app",
        state: "BUILDING",
        createdAt: new Date().toISOString(),
      },
    });

    expect(deployment.state).toBe("ERROR");
    expect(buildErrors).toContain("Build failed: Could not resolve ./Missing");
    expect(deployment.errorMessage).toContain("Could not resolve ./Missing");
  });

  it("deletes Vercel projects and treats 404 as already deleted", async () => {
    process.env.VERCEL_TOKEN = "tok_test_123456";
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Forbidden" } }), { status: 403 }),
      );

    expect(await deleteVercelProject({ projectIdOrName: "prj_1" })).toEqual({ deleted: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.vercel.com/v9/projects/prj_1",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(await deleteVercelProject({ projectIdOrName: "prj_gone" })).toEqual({
      deleted: true,
      notFound: true,
    });
    const failed = await deleteVercelProject({ projectIdOrName: "prj_other" });
    expect(failed.deleted).toBe(false);
    expect(failed.error).toMatch(/forbidden/i);

    delete process.env.VERCEL_TOKEN;
    expect((await deleteVercelProject({ projectIdOrName: "prj_no_tok" })).deleted).toBe(false);
  });
});
