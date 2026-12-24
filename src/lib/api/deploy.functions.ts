/**
 * Authenticated server functions for deploying generated projects to Vercel.
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import type { FileItem } from "@/types/fileViewer";
import {
  buildDefaultSubdomain,
  isMissingDeploymentColumnError,
  sanitizeSubdomain,
  validateSubdomain,
  type DeployConfigStatus,
  type ProjectDeployment,
} from "@/lib/deploy/deployHelpers";

const fileItemSchema: z.ZodType<unknown> = z.lazy(() =>
  z.object({
    name: z.string(),
    type: z.enum(["file", "folder"]),
    path: z.string(),
    content: z.string().optional(),
    children: z.array(fileItemSchema).optional(),
  }),
);

const deployProjectSchema = z.object({
  projectId: z.string().uuid(),
  subdomain: z.string().max(63).optional(),
  files: z.array(fileItemSchema).optional(),
  vercelToken: z.string().min(10).max(300).optional(),
  vercelTeamId: z.string().min(1).max(120).optional(),
});

const deploymentStatusSchema = z.object({
  projectId: z.string().uuid(),
  deployment: z.object({
    provider: z.literal("vercel"),
    deploymentId: z.string().min(1),
    vercelProjectId: z.string().optional(),
    vercelProjectName: z.string().min(1),
    deploymentUrl: z.string().min(1),
    liveUrl: z.string().min(1),
    customDomain: z.string().optional(),
    customDomainVerified: z.boolean().optional(),
    customDomainError: z.string().optional(),
    domainVerification: z
      .array(
        z.object({
          type: z.string(),
          domain: z.string(),
          value: z.string(),
          reason: z.string().optional(),
        }),
      )
      .optional(),
    subdomain: z.string().optional(),
    state: z.enum([
      "QUEUED",
      "INITIALIZING",
      "ANALYZING",
      "BUILDING",
      "READY",
      "ERROR",
      "CANCELED",
    ]),
    inspectorUrl: z.string().optional(),
    errorMessage: z.string().optional(),
    createdAt: z.string(),
    readyAt: z.string().optional(),
  }),
  vercelToken: z.string().min(10).max(300).optional(),
  vercelTeamId: z.string().min(1).max(120).optional(),
});

const verifyDomainSchema = z.object({
  projectId: z.string().uuid(),
  deployment: deploymentStatusSchema.shape.deployment,
  vercelToken: z.string().min(10).max(300).optional(),
  vercelTeamId: z.string().min(1).max(120).optional(),
});

async function persistDeployment(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deployment: ProjectDeployment,
): Promise<boolean> {
  const { error } = await supabase
    .from("projects")
    .update({
      deployment: deployment as unknown as Json,
      updated_at: new Date().toISOString(),
    })
    .eq("id", projectId)
    .eq("user_id", userId);

  if (!error) return true;
  if (isMissingDeploymentColumnError(error)) {
    console.warn(
      "[Deploy] Skipping deployment persistence because public.projects.deployment column is missing. Run drizzle/migrations/0001_project_deployments.sql.",
    );
    return false;
  }
  console.warn("[Deploy] Failed to save deployment metadata:", error.message);
  return false;
}

export const getDeployConfigStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<DeployConfigStatus> => {
    const { getDeployConfigStatusFromEnv } = await import("@/lib/server/vercelDeploy.server");
    return getDeployConfigStatusFromEnv();
  });

export const deployProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => deployProjectSchema.parse(input))
  .handler(
    async ({ data, context }): Promise<{ deployment: ProjectDeployment; persisted: boolean }> => {
      const { data: project, error } = await context.supabase
        .from("projects")
        .select("*")
        .eq("id", data.projectId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!project) throw new Error("Project not found.");

      const files = (data.files?.length
        ? data.files
        : (project.files ?? [])) as unknown as FileItem[];

      if (!Array.isArray(files) || files.length === 0) {
        throw new Error("Project has no files to deploy yet.");
      }

      const { createVercelDeployment, getDeployConfigStatusFromEnv } =
        await import("@/lib/server/vercelDeploy.server");
      const envConfig = getDeployConfigStatusFromEnv();
      const usingServerToken = !data.vercelToken?.trim();

      const existingDeployment =
        (project as { deployment?: ProjectDeployment | null }).deployment ?? null;
      const requestedSubdomain = data.subdomain?.trim().toLowerCase();

      let chosenSubdomain: string | undefined;
      if (requestedSubdomain) {
        const invalid = validateSubdomain(requestedSubdomain);
        if (invalid) throw new Error(invalid);
        chosenSubdomain = requestedSubdomain;
      } else if (existingDeployment?.subdomain) {
        chosenSubdomain = existingDeployment.subdomain;
      } else {
        chosenSubdomain = buildDefaultSubdomain(project.title, project.id);
      }

      // Reuse the same Vercel project name on redeploy so URLs stay stable.
      const vercelProjectName =
        existingDeployment?.vercelProjectName ||
        sanitizeSubdomain(chosenSubdomain || buildDefaultSubdomain(project.title, project.id));

      const deployment = await createVercelDeployment({
        files,
        projectName: vercelProjectName,
        subdomain: chosenSubdomain,
        overrideToken: data.vercelToken,
        overrideTeamId: data.vercelTeamId,
        attachBaseDomain: Boolean(envConfig.baseDomain && usingServerToken),
      });

      const persisted = await persistDeployment(
        context.supabase,
        context.userId,
        project.id,
        deployment,
      );

      return { deployment, persisted };
    },
  );

export const getDeploymentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => deploymentStatusSchema.parse(input))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ deployment: ProjectDeployment; buildErrors: string[]; persisted: boolean }> => {
      // Confirm ownership before reading/updating status.
      const { data: project, error } = await context.supabase
        .from("projects")
        .select("id")
        .eq("id", data.projectId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!project) throw new Error("Project not found.");

      const { fetchVercelDeploymentStatus } = await import("@/lib/server/vercelDeploy.server");
      const { deployment, buildErrors } = await fetchVercelDeploymentStatus({
        existing: data.deployment,
        overrideToken: data.vercelToken,
        overrideTeamId: data.vercelTeamId,
      });

      const persisted = await persistDeployment(
        context.supabase,
        context.userId,
        project.id,
        deployment,
      );

      return { deployment, buildErrors, persisted };
    },
  );

export const verifyCustomDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => verifyDomainSchema.parse(input))
  .handler(
    async ({ data, context }): Promise<{ deployment: ProjectDeployment; persisted: boolean }> => {
      const { data: project, error } = await context.supabase
        .from("projects")
        .select("id")
        .eq("id", data.projectId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!project) throw new Error("Project not found.");

      if (!data.deployment.customDomain) {
        return { deployment: data.deployment, persisted: false };
      }

      const { verifyVercelProjectDomain } = await import("@/lib/server/vercelDeploy.server");
      const res = await verifyVercelProjectDomain({
        projectIdOrName: data.deployment.vercelProjectId || data.deployment.vercelProjectName,
        domain: data.deployment.customDomain,
        overrideToken: data.vercelToken,
        overrideTeamId: data.vercelTeamId,
      });

      const nextDeployment: ProjectDeployment = {
        ...data.deployment,
        customDomainVerified: res.verified,
        customDomainError: res.error,
        domainVerification: res.verification,
      };

      const persisted = await persistDeployment(
        context.supabase,
        context.userId,
        project.id,
        nextDeployment,
      );

      return { deployment: nextDeployment, persisted };
    },
  );
