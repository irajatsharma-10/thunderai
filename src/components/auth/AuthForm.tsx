/**
 * Shared Stormpaper OAuth / Guest sign-in component used by both /login and AuthModal.
 * Uses Supabase Auth (Google OAuth and optional Anonymous guest sign-in).
 */
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Loader2, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeNextPath } from "@/lib/auth/redirect";

interface AuthFormProps {
  next?: string;
  idPrefix?: string;
}

function readOAuthCallbackError(): string | null {
  if (typeof window === "undefined") return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const desc = searchParams.get("error_description") || hashParams.get("error_description");
  const code = searchParams.get("error") || hashParams.get("error");
  if (!desc && !code) return null;
  return desc ? desc.replace(/\+/g, " ") : `Sign-in failed (${code}).`;
}

function formatGoogleOAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return "Google OAuth is not enabled in your Supabase project yet. Enable Google in Supabase Dashboard → Authentication → Providers, or use Continue as Guest below.";
  }
  return message;
}

/**
 * Checks Supabase GoTrue's public `/auth/v1/settings` before initiating an OAuth
 * browser redirect, because `signInWithOAuth` otherwise navigates directly to
 * `/auth/v1/authorize` and renders raw JSON 400 errors when Google is off.
 */
async function isGoogleOAuthEnabled(): Promise<boolean> {
  const baseUrl = import.meta.env["VITE_SUPABASE_URL"]?.replace(/\/+$/, "");
  const apiKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!baseUrl || !apiKey || typeof fetch !== "function") return true;

  try {
    const res = await fetch(`${baseUrl}/auth/v1/settings`, {
      headers: { apikey: apiKey },
    });
    if (!res.ok) return true;
    const data = (await res.json()) as { external?: Record<string, boolean> };
    if (data?.external && typeof data.external["google"] === "boolean") {
      return data.external["google"];
    }
    return true;
  } catch {
    return true;
  }
}

function formatGuestError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("anonymous sign-ins are disabled") || lower.includes("anonymous provider")) {
    return "Guest sign-in is not enabled in your Supabase project yet. Enable Anonymous Sign-Ins in Supabase Dashboard → Authentication → Sign In / Providers.";
  }
  return message;
}

export function AuthForm({ next, idPrefix = "auth" }: AuthFormProps) {
  const [busy, setBusy] = useState<"google" | "guest" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const callbackError = readOAuthCallbackError();
    if (callbackError) {
      setError(callbackError);
    }
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy("google");
    try {
      const target = sanitizeNextPath(next);
      if (target) sessionStorage.setItem("thunder_oauth_next", target);

      const enabled = await isGoogleOAuthEnabled();
      if (!enabled) {
        setError(formatGoogleOAuthError("Unsupported provider: provider is not enabled"));
        setBusy(null);
        return;
      }

      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/login`,
          queryParams: { access_type: "offline", prompt: "select_account" },
        },
      });
      if (oauthErr) {
        setError(formatGoogleOAuthError(oauthErr.message || "Sign-in failed. Please try again."));
        setBusy(null);
      }
    } catch {
      setError("Sign-in failed. Please try again.");
      setBusy(null);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setBusy("guest");
    try {
      const target = sanitizeNextPath(next);
      if (target) sessionStorage.setItem("thunder_oauth_next", target);

      const { error: guestErr } = await supabase.auth.signInAnonymously();
      if (guestErr) {
        setError(formatGuestError(guestErr.message || "Guest sign-in failed. Please try again."));
        setBusy(null);
      }
    } catch {
      setError("Guest sign-in failed. Please try again.");
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 bg-error/10 border border-error/30 text-error text-xs px-3.5 py-2.5 rounded-xl leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5">
        <button
          id={`${idPrefix}-google`}
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy !== null}
          className="group w-full h-11 px-4 rounded-full bg-st-sheet border border-st-ink text-st-ink font-medium text-[13.5px] flex items-center justify-between transition-all duration-150 cursor-pointer hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[3px_3px_0_var(--st-volt-deep)] active:translate-x-0 active:translate-y-0 active:shadow-none disabled:opacity-60 disabled:pointer-events-none"
        >
          <span className="flex items-center gap-3">
            {busy === "google" ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-st-ink-faint group-hover:text-st-ink group-hover:translate-x-0.5 transition-all" />
        </button>

        <button
          id={`${idPrefix}-guest`}
          type="button"
          onClick={handleGuest}
          disabled={busy !== null}
          className="group w-full h-11 px-4 rounded-full bg-st-paper-2 border border-st-ink/30 text-st-ink font-medium text-[13.5px] flex items-center justify-between transition-all duration-150 cursor-pointer hover:border-st-ink hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[3px_3px_0_var(--st-volt-deep)] active:translate-x-0 active:translate-y-0 active:shadow-none disabled:opacity-60 disabled:pointer-events-none"
        >
          <span className="flex items-center gap-3">
            {busy === "guest" ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <UserRound className="w-4 h-4 shrink-0 text-st-ink-soft" />
            )}
            <span>Continue as Guest</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-st-ink-faint group-hover:text-st-ink group-hover:translate-x-0.5 transition-all" />
        </button>
      </div>

      <p className="pt-1 text-center text-[11.5px] text-st-ink-faint leading-relaxed">
        One click signs you in or creates your account automatically.
      </p>
    </div>
  );
}
