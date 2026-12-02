import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Zap, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { navigateAfterAuth, sanitizeNextPath } from "@/lib/auth/redirect";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    next: typeof search.next === "string" ? search.next : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Thunder AI" },
      { name: "description", content: "Sign in to Thunder AI to build full-stack apps with AI." },
      { property: "og:title", content: "Sign in — Thunder AI" },
      { property: "og:description", content: "Sign in to Thunder AI to build full-stack apps with AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { next } = Route.useSearch();

  // Redirect automatically if already signed in or returning from Google/GitHub OAuth.
  useEffect(() => {
    let active = true;
    const redirectIfSignedIn = () => {
      const stored = sanitizeNextPath(sessionStorage.getItem("thunder_oauth_next"));
      if (stored) sessionStorage.removeItem("thunder_oauth_next");
      navigateAfterAuth(navigate, sanitizeNextPath(next) ?? stored);
    };

    supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user) return;
      redirectIfSignedIn();
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active || !session?.user) return;
      redirectIfSignedIn();
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [navigate, next]);

  return (
    <div className="min-h-screen bg-st-paper text-st-ink font-geist antialiased relative overflow-hidden flex flex-col">
      <div aria-hidden className="st-sky absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] h-[460px] opacity-65 pointer-events-none" />
      <div aria-hidden className="grid-bg absolute inset-0 opacity-60 pointer-events-none" />

      <header className="relative z-10 h-16 px-5 flex items-center justify-between max-w-6xl w-full mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-st-ink-soft hover:text-st-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to home</span>
        </Link>
        <Link to="/" className="flex items-center gap-2 text-[17px] font-semibold tracking-tight text-st-ink">
          <svg viewBox="0 0 20 24" className="w-4 h-5" aria-hidden>
            <path
              d="M12 0 L1 14 H9 L7 24 L19 9 H11 Z"
              fill="var(--st-volt)"
              stroke="var(--st-ink)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span>thunder</span>
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] rounded-[24px] bg-st-paper border border-st-ink st-strike-shadow p-7 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 px-3 h-7 rounded-full border border-st-ink bg-st-volt text-[11px] font-medium text-st-ink mb-4">
              <Zap className="w-3 h-3 fill-current" />
              <span>Thunder Workspace</span>
            </div>
            <h1 className="text-3xl font-medium tracking-[-0.03em] text-st-ink leading-tight">
              Welcome back.{" "}
              <span className="font-serif italic font-normal st-highlight">Build today.</span>
            </h1>
            <p className="text-[13px] text-st-ink-soft mt-1.5 leading-relaxed">
              Sign in or create your account with Google or GitHub to open your projects.
            </p>
          </div>

          <AuthForm idPrefix="page-auth" next={next} />
        </div>
      </main>
    </div>
  );
}
