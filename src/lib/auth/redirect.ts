/**
 * Safe post-authentication redirect helpers.
 * - Rejects open redirects (only allows relative paths starting with single "/").
 * - Uses a full page navigation when entering /builder or /preview so the server
 *   applies COOP/COEP cross-origin isolation headers required by WebContainer.
 */
const ISOLATED_PREFIXES = ["/builder", "/preview"];

export function sanitizeNextPath(next: string | undefined | null): string | undefined {
  if (!next) return undefined;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return undefined;
  }
  return trimmed;
}

export function requiresFullPageIsolation(path: string): boolean {
  return ISOLATED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}?`) || path.startsWith(`${prefix}/`)
  );
}

export function navigateAfterAuth(
  navigate: (opts: { to: string; replace?: boolean }) => unknown,
  next?: string | null
): void {
  const target = sanitizeNextPath(next) ?? "/dashboard";
  if (typeof window !== "undefined" && (requiresFullPageIsolation(target) || target.includes("?"))) {
    window.location.assign(target);
    return;
  }
  void navigate({ to: target, replace: true });
}
