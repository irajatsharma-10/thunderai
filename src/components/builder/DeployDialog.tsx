/**
 * DeployDialog — one-click Vercel deployment modal with optional custom subdomain.
 */
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import {
  Rocket,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  Globe,
  RefreshCw,
  KeyRound,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  deployProject,
  getDeployConfigStatus,
  getDeploymentStatus,
  verifyCustomDomain,
} from "@/lib/api/deploy.functions";
import {
  buildDefaultSubdomain,
  isTerminalDeploymentState,
  validateSubdomain,
  type DeployConfigStatus,
  type ProjectDeployment,
} from "@/lib/deploy/deployHelpers";
import type { FileItem } from "@/types/fileViewer";

interface DeployDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string | null;
  projectTitle: string;
  files: FileItem[];
  deployment: ProjectDeployment | null;
  onDeploymentChange: (deployment: ProjectDeployment | null) => void;
  onSaveBeforeDeploy?: () => Promise<void>;
  isDark?: boolean;
}

const POLL_INTERVAL_MS = 2500;

function stateLabel(state: ProjectDeployment["state"]): string {
  switch (state) {
    case "QUEUED":
      return "Queued on Vercel";
    case "INITIALIZING":
      return "Preparing build environment";
    case "ANALYZING":
      return "Analyzing project";
    case "BUILDING":
      return "Building your website";
    case "READY":
      return "Live";
    case "ERROR":
      return "Build failed";
    case "CANCELED":
      return "Canceled";
  }
}

export function DeployDialog({
  open,
  onOpenChange,
  projectId,
  projectTitle,
  files,
  deployment,
  onDeploymentChange,
  onSaveBeforeDeploy,
  isDark = false,
}: DeployDialogProps) {
  const [config, setConfig] = useState<DeployConfigStatus | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [subdomain, setSubdomain] = useState("");
  const [personalToken, setPersonalToken] = useState("");
  const [personalTeamId, setPersonalTeamId] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buildErrors, setBuildErrors] = useState<string[]>([]);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [persistedWarning, setPersistedWarning] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  // Load server deploy configuration whenever the modal opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingConfig(true);
    getDeployConfigStatus()
      .then((res) => {
        if (!cancelled) {
          setConfig(res);
          if (!res.configured) setShowAdvanced(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConfig({ configured: false, hasTeamId: false });
          setShowAdvanced(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Seed subdomain draft and clear transient UI state when project changes.
  useEffect(() => {
    setError(null);
    setBuildErrors([]);
    setPersistedWarning(false);
    if (!projectId) return;
    setSubdomain(deployment?.subdomain || buildDefaultSubdomain(projectTitle, projectId));
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !projectId) return;
    if (deployment?.subdomain) {
      setSubdomain(deployment.subdomain);
    } else if (!subdomain) {
      setSubdomain(buildDefaultSubdomain(projectTitle, projectId));
    }
  }, [open, projectId, projectTitle, deployment?.subdomain]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // Poll Vercel deployment status while a build is active.
  useEffect(() => {
    clearPollTimer();
    if (!open || !projectId || !deployment || isTerminalDeploymentState(deployment.state)) {
      return;
    }

    const tokenForPoll = personalToken.trim() || undefined;
    const teamForPoll = personalTeamId.trim() || undefined;

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await getDeploymentStatus({
          data: {
            projectId,
            deployment,
            ...(tokenForPoll ? { vercelToken: tokenForPoll } : {}),
            ...(teamForPoll ? { vercelTeamId: teamForPoll } : {}),
          },
        });
        if (!mountedRef.current) return;
        onDeploymentChange(res.deployment);
        if (res.buildErrors.length > 0) setBuildErrors(res.buildErrors);
        if (!res.persisted) setPersistedWarning(true);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : "Could not check deployment status.");
      }
    }, POLL_INTERVAL_MS);

    return clearPollTimer;
  }, [
    open,
    projectId,
    deployment,
    personalToken,
    personalTeamId,
    onDeploymentChange,
    clearPollTimer,
  ]);

  const subdomainError = useMemo(() => {
    if (!subdomain.trim()) return null;
    return validateSubdomain(subdomain);
  }, [subdomain]);

  const usingCustomToken = personalToken.trim().length > 0;
  const canDeploy =
    Boolean(projectId) &&
    files.length > 0 &&
    !deploying &&
    !subdomainError &&
    (Boolean(config?.configured) || usingCustomToken);

  const previewHost = useMemo(() => {
    const label =
      subdomain.trim().toLowerCase() ||
      (projectId ? buildDefaultSubdomain(projectTitle, projectId) : "my-app");
    if (config?.baseDomain && !usingCustomToken) {
      return `${label}.${config.baseDomain}`;
    }
    return `${label}.vercel.app`;
  }, [subdomain, projectId, projectTitle, config?.baseDomain, usingCustomToken]);

  const isBuilding = Boolean(deployment && !isTerminalDeploymentState(deployment.state));

  const handleDeploy = async () => {
    if (!projectId || !canDeploy) return;
    setError(null);
    setBuildErrors([]);
    setPersistedWarning(false);
    setDeploying(true);
    try {
      if (onSaveBeforeDeploy) {
        await onSaveBeforeDeploy().catch(() => undefined);
      }
      const res = await deployProject({
        data: {
          projectId,
          subdomain: subdomain.trim().toLowerCase() || undefined,
          files,
          ...(usingCustomToken ? { vercelToken: personalToken.trim() } : {}),
          ...(personalTeamId.trim() ? { vercelTeamId: personalTeamId.trim() } : {}),
        },
      });
      if (!mountedRef.current) return;
      onDeploymentChange(res.deployment);
      if (!res.persisted) setPersistedWarning(true);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : "Deployment failed. Please try again.");
    } finally {
      if (mountedRef.current) setDeploying(false);
    }
  };

  const handleVerifyDomain = async () => {
    if (!projectId || !deployment?.customDomain || verifyingDomain) return;
    setVerifyingDomain(true);
    setError(null);
    try {
      const res = await verifyCustomDomain({
        data: {
          projectId,
          deployment,
          ...(usingCustomToken ? { vercelToken: personalToken.trim() } : {}),
          ...(personalTeamId.trim() ? { vercelTeamId: personalTeamId.trim() } : {}),
        },
      });
      if (!mountedRef.current) return;
      onDeploymentChange(res.deployment);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : "Domain verification failed.");
    } finally {
      if (mountedRef.current) setVerifyingDomain(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const activeStageIndex = !deployment
    ? -1
    : deployment.state === "READY"
      ? 3
      : deployment.state === "BUILDING" || deployment.state === "ANALYZING"
        ? 2
        : 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={`storm-workspace ${isDark ? "ide-dark" : ""} bg-st-sheet border-st-line text-st-ink rounded-2xl sm:rounded-2xl max-w-md shadow-modal p-6 gap-5`}
      >
        <DialogHeader className="space-y-1.5 text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-st-volt text-st-volt-ink border border-st-volt-ink/15 flex items-center justify-center shrink-0">
              <Rocket className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold tracking-tight text-st-ink">
                Deploy website
              </DialogTitle>
              <DialogDescription className="text-xs text-st-ink-soft mt-0.5">
                Publish your generated code to a live HTTPS URL via Vercel.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Subdomain & live URL preview */}
        <div className="space-y-2">
          <label htmlFor="deploy-subdomain-input" className="text-xs font-medium text-st-ink">
            Site address
          </label>
          <div
            className={`flex items-center bg-st-paper-2 border rounded-xl overflow-hidden transition-colors ${
              subdomainError ? "border-error/60" : "border-st-line focus-within:border-st-ink"
            }`}
          >
            <span className="pl-3 pr-1 text-xs text-st-ink-faint select-none">https://</span>
            <input
              id="deploy-subdomain-input"
              type="text"
              value={subdomain}
              onChange={(e) =>
                setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))
              }
              disabled={deploying || isBuilding}
              placeholder="my-site"
              className="flex-1 min-w-0 bg-transparent h-9 text-xs font-medium text-st-ink outline-none disabled:opacity-60"
            />
            <span className="pr-3 pl-1 text-xs text-st-ink-soft select-none shrink-0">
              .{config?.baseDomain && !usingCustomToken ? config.baseDomain : "vercel.app"}
            </span>
          </div>
          {subdomainError ? (
            <p className="text-[11px] text-error">{subdomainError}</p>
          ) : (
            <p className="text-[11px] text-st-ink-faint flex items-center gap-1">
              <Globe className="w-3 h-3 shrink-0" />
              <span className="truncate">{previewHost}</span>
            </p>
          )}
        </div>

        {/* Active deployment status / live result */}
        {deployment && (
          <div className="rounded-xl bg-st-paper-2 border border-st-line p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {deployment.state === "READY" ? (
                  <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                ) : deployment.state === "ERROR" || deployment.state === "CANCELED" ? (
                  <span className="w-2 h-2 rounded-full bg-error shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 text-st-ink-soft animate-spin shrink-0" />
                )}
                <span className="text-xs font-semibold text-st-ink truncate">
                  {stateLabel(deployment.state)}
                </span>
              </div>
              {deployment.inspectorUrl && (
                <a
                  href={deployment.inspectorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-st-ink-soft hover:text-st-ink underline underline-offset-2 shrink-0"
                >
                  Build logs
                </a>
              )}
            </div>

            {isBuilding && (
              <div className="grid grid-cols-3 gap-1.5">
                {["Upload", "Build", "Live"].map((label, idx) => {
                  const done = activeStageIndex > idx;
                  const active =
                    activeStageIndex === idx + 1 || (idx === 1 && activeStageIndex === 2);
                  return (
                    <div key={label} className="space-y-1">
                      <div
                        className={`h-1 rounded-full transition-colors ${
                          done || active ? "bg-st-volt-deep" : "bg-st-line"
                        }`}
                      />
                      <span className="text-[10px] text-st-ink-faint">{label}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {deployment.state === "READY" && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 bg-st-sheet border border-st-line rounded-lg px-2.5 py-2">
                  <a
                    href={deployment.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-0 text-xs font-medium text-st-ink hover:underline truncate"
                  >
                    {deployment.liveUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(deployment.liveUrl)}
                    className="p-1 rounded-md text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer shrink-0"
                    title="Copy URL"
                    aria-label="Copy URL"
                  >
                    {copiedUrl ? (
                      <Check className="w-3.5 h-3.5 text-success" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={deployment.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 rounded-md text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors shrink-0"
                    title="Open live website"
                    aria-label="Open live website"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {deployment.customDomain && deployment.customDomainError && (
                  <div className="rounded-lg bg-warning/10 border border-warning/30 p-2.5 text-[11px] text-st-ink space-y-1">
                    <p className="font-medium flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-warning shrink-0" />
                      Custom subdomain could not be attached
                    </p>
                    <p className="text-st-ink-soft leading-relaxed">
                      {deployment.customDomainError}
                    </p>
                    <p className="text-st-ink-soft">
                      Your site is live at{" "}
                      <a
                        href={deployment.deploymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-medium text-st-ink"
                      >
                        {deployment.deploymentUrl}
                      </a>
                      .
                    </p>
                  </div>
                )}

                {deployment.customDomain &&
                  !deployment.customDomainError &&
                  deployment.customDomainVerified === false && (
                    <div className="rounded-lg bg-warning/10 border border-warning/30 p-2.5 text-[11px] text-st-ink space-y-2">
                      <p className="font-medium">
                        Waiting for DNS verification on {deployment.customDomain}
                      </p>
                      <p className="text-st-ink-soft leading-relaxed">
                        Point a wildcard CNAME record (
                        <code className="font-mono">*.{config?.baseDomain || "airajat.dev"}</code> →{" "}
                        <code className="font-mono">cname.vercel-dns.com</code>) or use{" "}
                        <a
                          href={deployment.deploymentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-medium text-st-ink"
                        >
                          the Vercel URL
                        </a>{" "}
                        right away.
                      </p>
                      <button
                        type="button"
                        onClick={handleVerifyDomain}
                        disabled={verifyingDomain}
                        className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-st-sheet border border-st-line hover:bg-st-paper text-[11px] font-medium text-st-ink cursor-pointer disabled:opacity-50"
                      >
                        {verifyingDomain ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        Verify domain
                      </button>
                    </div>
                  )}
              </div>
            )}

            {deployment.state === "ERROR" && (
              <div className="space-y-2">
                <p className="text-[11px] text-error leading-relaxed">
                  {deployment.errorMessage || "Vercel reported a build error."}
                </p>
                {buildErrors.length > 0 && (
                  <pre className="max-h-32 overflow-y-auto rounded-lg bg-st-sheet border border-st-line p-2 text-[10.5px] font-mono text-st-ink-soft whitespace-pre-wrap select-text">
                    {buildErrors.join("\n")}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {/* Server config notice / optional personal token */}
        {!loadingConfig && (
          <div className="space-y-2">
            {!config?.configured && !usingCustomToken && (
              <div className="rounded-xl bg-warning/10 border border-warning/30 p-3 text-[11px] text-st-ink space-y-1">
                <p className="font-semibold">Server Vercel token not set yet</p>
                <p className="text-st-ink-soft leading-relaxed">
                  Add <code className="font-mono text-st-ink">VERCEL_TOKEN</code> (and optional{" "}
                  <code className="font-mono text-st-ink">VERCEL_DEPLOY_DOMAIN</code>) to{" "}
                  <code className="font-mono text-st-ink">.env</code>, or paste a personal Vercel
                  token below for this deploy.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-medium text-st-ink-soft hover:text-st-ink cursor-pointer"
            >
              <KeyRound className="w-3 h-3" />
              <span>
                {config?.configured
                  ? "Use a different Vercel account (optional)"
                  : "Vercel token settings"}
              </span>
              {showAdvanced ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-2 pt-1">
                <input
                  type="password"
                  value={personalToken}
                  onChange={(e) => setPersonalToken(e.target.value)}
                  placeholder="Personal Vercel token (never saved)"
                  autoComplete="off"
                  className="w-full h-9 px-3 rounded-xl bg-st-paper-2 border border-st-line focus:border-st-ink text-xs text-st-ink outline-none"
                />
                <input
                  type="text"
                  value={personalTeamId}
                  onChange={(e) => setPersonalTeamId(e.target.value)}
                  placeholder="Vercel Team ID (optional)"
                  autoComplete="off"
                  className="w-full h-9 px-3 rounded-xl bg-st-paper-2 border border-st-line focus:border-st-ink text-xs text-st-ink outline-none"
                />
                <p className="text-[10.5px] text-st-ink-faint">
                  Used only for this request and never stored in the database or browser storage.
                </p>
              </div>
            )}
          </div>
        )}

        {persistedWarning && (
          <p className="text-[11px] text-st-ink-faint">
            Note: run{" "}
            <code className="font-mono">drizzle/migrations/0001_project_deployments.sql</code> in
            Supabase to remember deployed URLs after refresh.
          </p>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-error/10 border border-error/30 p-3 text-xs text-error">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 px-4 rounded-full bg-st-paper-2 hover:bg-st-paper-3 border border-st-line text-xs font-medium text-st-ink transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDeploy}
            disabled={!canDeploy || isBuilding}
            className={`inline-flex items-center gap-1.5 h-9 px-5 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isDark
                ? "bg-st-volt text-st-volt-ink hover:shadow-[2px_2px_0_var(--st-storm)]"
                : "bg-st-ink text-st-paper hover:shadow-[2px_2px_0_var(--st-volt-deep)]"
            }`}
          >
            {deploying || isBuilding ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {deploying ? "Deploying…" : "Building…"}
              </>
            ) : deployment ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                Redeploy
              </>
            ) : (
              <>
                <Rocket className="w-3.5 h-3.5" />
                Deploy now
              </>
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
