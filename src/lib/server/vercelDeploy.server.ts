/**
 * Server-only Vercel REST API client (edge/Cloudflare Workers compatible — fetch only).
 */
import {
  buildCustomDomain,
  isValidSubdomain,
  normalizeBaseDomain,
  normalizeHttpsUrl,
  normalizeVercelState,
  prepareDeployFiles,
  sanitizeSubdomain,
  type DeployConfigStatus,
  type DomainVerificationRecord,
  type ProjectDeployment,
} from "@/lib/deploy/deployHelpers";
import type { FileItem } from "@/types/fileViewer";

const VERCEL_API_BASE = "https://api.vercel.com";

interface VercelCredentials {
  token: string;
  teamId?: string;
  baseDomain?: string;
}

interface VercelErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
}

interface VercelDeploymentResponse {
  id: string;
  name?: string;
  url?: string;
  readyState?: string;
  status?: string;
  projectId?: string;
  inspectorUrl?: string;
  alias?: string[];
  createdAt?: number;
  ready?: number;
  errorMessage?: string;
}

interface VercelDomainResponse {
  name?: string;
  verified?: boolean;
  projectId?: string;
  verification?: DomainVerificationRecord[];
  error?: {
    code?: string;
    message?: string;
  };
}

interface VercelEventItem {
  type?: string;
  text?: string;
  payload?: { text?: string };
}

export function getDeployConfigStatusFromEnv(): DeployConfigStatus {
  const token = process.env.VERCEL_TOKEN?.trim();
  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  const baseDomain = normalizeBaseDomain(process.env.VERCEL_DEPLOY_DOMAIN);
  return {
    configured: Boolean(token),
    baseDomain,
    hasTeamId: Boolean(teamId),
  };
}

export function resolveVercelCredentials(
  overrideToken?: string,
  overrideTeamId?: string,
): VercelCredentials {
  const token = overrideToken?.trim() || process.env.VERCEL_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "Vercel is not configured. Add VERCEL_TOKEN to your .env file, or paste a personal Vercel token in the Deploy dialog.",
    );
  }
  const teamId = overrideTeamId?.trim() || process.env.VERCEL_TEAM_ID?.trim() || undefined;
  // Only apply the platform's custom base domain when using the platform token
  // (or if the user is targeting a project inside the same account).
  const baseDomain = normalizeBaseDomain(process.env.VERCEL_DEPLOY_DOMAIN);
  return { token, teamId, baseDomain };
}

function buildVercelUrl(
  path: string,
  teamId?: string,
  extraParams?: Record<string, string>,
): string {
  const url = new URL(`${VERCEL_API_BASE}${path}`);
  if (teamId) url.searchParams.set("teamId", teamId);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

function formatVercelError(
  status: number,
  body: VercelErrorBody | null,
  fallbackText: string,
): string {
  const rawMessage =
    body?.error?.message || body?.message || fallbackText || `Vercel API returned HTTP ${status}`;
  if (status === 401 || status === 403) {
    return `Vercel authentication failed (${rawMessage}). Check that your VERCEL_TOKEN is valid and has access to the account/team.`;
  }
  if (status === 429) {
    return `Vercel rate or deployment limit reached (${rawMessage}). Please wait and try again.`;
  }
  return rawMessage;
}

async function vercelRequest<T>(
  path: string,
  creds: VercelCredentials,
  init: RequestInit = {},
  extraParams?: Record<string, string>,
): Promise<
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; errorBody: VercelErrorBody | null; message: string }
> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${creds.token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(buildVercelUrl(path, creds.teamId, extraParams), {
    ...init,
    headers,
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errorBody = parsed && typeof parsed === "object" ? (parsed as VercelErrorBody) : null;
    return {
      ok: false,
      status: res.status,
      errorBody,
      message: formatVercelError(res.status, errorBody, text.slice(0, 300)),
    };
  }

  return { ok: true, status: res.status, data: parsed as T };
}

export async function createVercelDeployment(params: {
  files: FileItem[];
  projectName: string;
  subdomain?: string;
  overrideToken?: string;
  overrideTeamId?: string;
  attachBaseDomain?: boolean;
}): Promise<ProjectDeployment> {
  const creds = resolveVercelCredentials(params.overrideToken, params.overrideTeamId);
  const prepared = prepareDeployFiles(params.files);
  if (prepared.files.length === 0) {
    throw new Error("There are no deployable files in this project yet.");
  }

  const vercelProjectName = sanitizeSubdomain(params.projectName, "thunder-app");

  const deployRes = await vercelRequest<VercelDeploymentResponse>(
    "/v13/deployments",
    creds,
    {
      method: "POST",
      body: JSON.stringify({
        name: vercelProjectName,
        target: "production",
        files: prepared.files,
        projectSettings: prepared.projectSettings,
      }),
    },
    { skipAutoDetectionConfirmation: "1" },
  );

  if (!deployRes.ok) {
    throw new Error(deployRes.message);
  }

  const d = deployRes.data;
  if (!d?.id || !d?.url) {
    throw new Error("Vercel did not return a deployment ID and URL.");
  }

  const deploymentUrl = normalizeHttpsUrl(d.url);
  const aliasUrl = d.alias?.[0] ? normalizeHttpsUrl(d.alias[0]) : undefined;
  let customDomain: string | undefined;
  let customDomainVerified: boolean | undefined;
  let customDomainError: string | undefined;
  let domainVerification: DomainVerificationRecord[] | undefined;
  let validSubdomain: string | undefined;

  const shouldAttachDomain = Boolean(
    params.attachBaseDomain && creds.baseDomain && params.subdomain,
  );
  if (shouldAttachDomain && params.subdomain && isValidSubdomain(params.subdomain)) {
    validSubdomain = params.subdomain.trim().toLowerCase();
    const candidateDomain = buildCustomDomain(validSubdomain, creds.baseDomain);
    if (candidateDomain) {
      const targetProjectRef = d.projectId || d.name || vercelProjectName;
      const domainResult = await attachDomainToVercelProject(
        targetProjectRef,
        candidateDomain,
        creds,
      );
      customDomain = candidateDomain;
      customDomainVerified = domainResult.verified;
      customDomainError = domainResult.error;
      domainVerification = domainResult.verification;
    }
  }

  const preferredLiveUrl =
    customDomain && !customDomainError ? `https://${customDomain}` : aliasUrl || deploymentUrl;

  return {
    provider: "vercel",
    deploymentId: d.id,
    vercelProjectId: d.projectId,
    vercelProjectName: d.name || vercelProjectName,
    deploymentUrl,
    liveUrl: preferredLiveUrl,
    customDomain,
    customDomainVerified,
    customDomainError,
    domainVerification,
    subdomain: validSubdomain,
    state: normalizeVercelState(d.readyState || d.status),
    inspectorUrl: d.inspectorUrl,
    errorMessage: d.errorMessage,
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
    readyAt: d.ready ? new Date(d.ready).toISOString() : undefined,
  };
}

async function attachDomainToVercelProject(
  projectIdOrName: string,
  domain: string,
  creds: VercelCredentials,
): Promise<{ verified: boolean; error?: string; verification?: DomainVerificationRecord[] }> {
  const res = await vercelRequest<VercelDomainResponse>(
    `/v10/projects/${encodeURIComponent(projectIdOrName)}/domains`,
    creds,
    {
      method: "POST",
      body: JSON.stringify({ name: domain }),
    },
  );

  if (res.ok) {
    return {
      verified: Boolean(res.data?.verified),
      verification: res.data?.verification,
    };
  }

  // If the domain is already attached to THIS same project (redeploy), inspect it.
  if (res.status === 400 || res.status === 409) {
    const existing = await vercelRequest<VercelDomainResponse>(
      `/v9/projects/${encodeURIComponent(projectIdOrName)}/domains/${encodeURIComponent(domain)}`,
      creds,
    );
    if (existing.ok) {
      return {
        verified: Boolean(existing.data?.verified),
        verification: existing.data?.verification,
      };
    }
  }

  return {
    verified: false,
    error: res.message,
  };
}

export async function verifyVercelProjectDomain(params: {
  projectIdOrName: string;
  domain: string;
  overrideToken?: string;
  overrideTeamId?: string;
}): Promise<{ verified: boolean; verification?: DomainVerificationRecord[]; error?: string }> {
  const creds = resolveVercelCredentials(params.overrideToken, params.overrideTeamId);
  const res = await vercelRequest<VercelDomainResponse>(
    `/v9/projects/${encodeURIComponent(params.projectIdOrName)}/domains/${encodeURIComponent(params.domain)}/verify`,
    creds,
    { method: "POST" },
  );
  if (!res.ok) {
    return { verified: false, error: res.message };
  }
  return {
    verified: Boolean(res.data?.verified),
    verification: res.data?.verification,
  };
}

export async function deleteVercelProject(params: {
  projectIdOrName: string;
  overrideToken?: string;
  overrideTeamId?: string;
}): Promise<{ deleted: boolean; notFound?: boolean; error?: string }> {
  const token = params.overrideToken?.trim() || process.env.VERCEL_TOKEN?.trim();
  if (!token) {
    return { deleted: false, error: "Vercel token is not configured on the server." };
  }
  const teamId = params.overrideTeamId?.trim() || process.env.VERCEL_TEAM_ID?.trim() || undefined;
  const creds: VercelCredentials = { token, teamId };
  const res = await vercelRequest<unknown>(
    `/v9/projects/${encodeURIComponent(params.projectIdOrName)}`,
    creds,
    { method: "DELETE" },
  );
  if (res.ok) {
    return { deleted: true };
  }
  if (res.status === 404) {
    return { deleted: true, notFound: true };
  }
  return { deleted: false, error: res.message };
}

export async function fetchVercelDeploymentStatus(params: {
  existing: ProjectDeployment;
  overrideToken?: string;
  overrideTeamId?: string;
}): Promise<{ deployment: ProjectDeployment; buildErrors: string[] }> {
  const creds = resolveVercelCredentials(params.overrideToken, params.overrideTeamId);
  const res = await vercelRequest<VercelDeploymentResponse>(
    `/v13/deployments/${encodeURIComponent(params.existing.deploymentId)}`,
    creds,
  );

  if (!res.ok) {
    throw new Error(res.message);
  }

  const d = res.data;
  const state = normalizeVercelState(d.readyState || d.status);
  const deploymentUrl = d.url ? normalizeHttpsUrl(d.url) : params.existing.deploymentUrl;
  const aliasUrl = d.alias?.[0] ? normalizeHttpsUrl(d.alias[0]) : undefined;

  let customDomainVerified = params.existing.customDomainVerified;
  let customDomainError = params.existing.customDomainError;
  let domainVerification = params.existing.domainVerification;

  if (
    state === "READY" &&
    params.existing.customDomain &&
    !params.existing.customDomainVerified &&
    !params.existing.customDomainError
  ) {
    const projectRef =
      d.projectId || params.existing.vercelProjectId || params.existing.vercelProjectName;
    const domainCheck = await vercelRequest<VercelDomainResponse>(
      `/v9/projects/${encodeURIComponent(projectRef)}/domains/${encodeURIComponent(params.existing.customDomain)}`,
      creds,
    );
    if (domainCheck.ok) {
      customDomainVerified = Boolean(domainCheck.data?.verified);
      domainVerification = domainCheck.data?.verification;
    } else if (domainCheck.status === 404) {
      customDomainError = domainCheck.message;
    }
  }

  const liveUrl =
    params.existing.customDomain && !customDomainError
      ? `https://${params.existing.customDomain}`
      : aliasUrl || deploymentUrl;

  let buildErrors: string[] = [];
  if (state === "ERROR") {
    buildErrors = await fetchBuildErrorLines(params.existing.deploymentId, creds);
  }

  const deployment: ProjectDeployment = {
    ...params.existing,
    vercelProjectId: d.projectId || params.existing.vercelProjectId,
    vercelProjectName: d.name || params.existing.vercelProjectName,
    deploymentUrl,
    liveUrl,
    customDomainVerified,
    customDomainError,
    domainVerification,
    state,
    inspectorUrl: d.inspectorUrl || params.existing.inspectorUrl,
    errorMessage:
      d.errorMessage ||
      (state === "ERROR"
        ? buildErrors[buildErrors.length - 1] || "Build failed on Vercel."
        : undefined),
    readyAt: d.ready ? new Date(d.ready).toISOString() : params.existing.readyAt,
  };

  return { deployment, buildErrors };
}

async function fetchBuildErrorLines(
  deploymentId: string,
  creds: VercelCredentials,
): Promise<string[]> {
  try {
    const res = await vercelRequest<VercelEventItem[]>(
      `/v3/deployments/${encodeURIComponent(deploymentId)}/events`,
      creds,
      {},
      { direction: "backward", limit: "40" },
    );
    if (!res.ok || !Array.isArray(res.data)) return [];
    const lines = res.data
      .map((item) => item.payload?.text || item.text || "")
      .map((s) => s.trim())
      .filter(Boolean)
      .reverse();
    return lines.slice(-20);
  } catch {
    return [];
  }
}
