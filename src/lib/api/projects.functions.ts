/**
 * Project CRUD server functions (Supabase, owner-scoped by RLS).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import type { FileItem } from "@/types/fileViewer";
import type { Step } from "@/types/steps";
import type { ChatMessage } from "@/types/chat";
import type { ProjectDeployment } from "@/lib/deploy/deployHelpers";

export interface ProjectSummary {
  id: string;
  title: string;
  prompt: string;
  updatedAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  files: FileItem[];
  steps: Step[];
  llmMessages: ChatMessage[];
  prompt: string;
  deployment: ProjectDeployment | null;
}

const createProjectSchema = z.object({
  title: z.string().min(1).max(200),
  prompt: z.string().min(1).max(10000),
  files: z.array(z.any()).optional(),
  steps: z.array(z.any()).optional(),
});

const updateProjectSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200).optional(),
  files: z.array(z.any()).optional(),
  steps: z.array(z.any()).optional(),
  llmMessages: z.array(z.any()).optional(),
});

export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ProjectSummary[]> => {
    const { data, error } = await context.supabase
      .from("projects")
      .select("id, title, prompt, updated_at")
      .eq("user_id", context.userId)
      .order("updated_at", { ascending: false });

    if (error) throw new Error(error.message);

    return (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      prompt: row.prompt,
      updatedAt: row.updated_at,
    }));
  });

export const getProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: string }) => input)
  .handler(async ({ data, context }): Promise<ProjectDetail | null> => {
    const { data: row, error } = await context.supabase
      .from("projects")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!row) return null;

    return {
      id: row.id,
      title: row.title,
      prompt: row.prompt,
      files: (row.files ?? []) as unknown as FileItem[],
      steps: (row.steps ?? []) as unknown as Step[],
      llmMessages: (row.llm_messages ?? []) as unknown as ChatMessage[],
      updatedAt: row.updated_at,
      deployment: ((row as { deployment?: Json | null }).deployment ?? null) as unknown as ProjectDeployment | null,
    };
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createProjectSchema.parse(input))
  .handler(async ({ data, context }): Promise<ProjectSummary> => {
    const { data: row, error } = await context.supabase
      .from("projects")
      .insert({
        user_id: context.userId,
        title: data.title,
        prompt: data.prompt,
        files: data.files ?? [],
        steps: data.steps ?? [],
        llm_messages: [],
      })
      .select("id, title, prompt, updated_at")
      .single();

    if (error) throw new Error(error.message);

    return { id: row.id, title: row.title, prompt: row.prompt, updatedAt: row.updated_at };
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => updateProjectSchema.parse(input))
  .handler(async ({ data, context }): Promise<ProjectSummary> => {
    const updates: {
      updated_at: string;
      title?: string;
      files?: Json;
      steps?: Json;
      llm_messages?: Json;
    } = { updated_at: new Date().toISOString() };
    if (data.title !== undefined) updates.title = data.title;
    if (data.files !== undefined) updates.files = data.files as unknown as Json;
    if (data.steps !== undefined) updates.steps = data.steps as unknown as Json;
    if (data.llmMessages !== undefined) updates.llm_messages = data.llmMessages as unknown as Json;

    const { data: row, error } = await context.supabase
      .from("projects")
      .update(updates)
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id, title, prompt, updated_at")
      .single();

    if (error) throw new Error(error.message);

    return { id: row.id, title: row.title, prompt: row.prompt, updatedAt: row.updated_at };
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; vercelDeleted: boolean; vercelWarning?: string }> => {
      // Read the owned row first so we know whether a Vercel project is linked.
      const { data: existing, error: fetchError } = await context.supabase
        .from("projects")
        .select("*")
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (fetchError) throw new Error(fetchError.message);
      if (!existing) return { ok: true, vercelDeleted: false };

      const { error } = await context.supabase
        .from("projects")
        .delete()
        .eq("id", data.id)
        .eq("user_id", context.userId);

      if (error) throw new Error(error.message);

      const deployment = (existing as { deployment?: ProjectDeployment | null }).deployment;
      const vercelRef =
        deployment?.provider === "vercel"
          ? deployment.vercelProjectId || deployment.vercelProjectName
          : undefined;

      if (!vercelRef) {
        return { ok: true, vercelDeleted: false };
      }

      try {
        const { deleteVercelProject } = await import("@/lib/server/vercelDeploy.server");
        const result = await deleteVercelProject({ projectIdOrName: vercelRef });
        if (!result.deleted) {
          console.warn(`[Delete] Failed to delete Vercel project ${vercelRef}:`, result.error);
          return {
            ok: true,
            vercelDeleted: false,
            vercelWarning:
              "Project deleted from Thunder, but its Vercel deployment could not be removed automatically. You can delete it in your Vercel dashboard.",
          };
        }
        return { ok: true, vercelDeleted: true };
      } catch (err) {
        console.warn(`[Delete] Error removing Vercel project ${vercelRef}:`, err);
        return {
          ok: true,
          vercelDeleted: false,
          vercelWarning:
            "Project deleted from Thunder, but its Vercel deployment could not be removed automatically. You can delete it in your Vercel dashboard.",
        };
      }
    }
  );
