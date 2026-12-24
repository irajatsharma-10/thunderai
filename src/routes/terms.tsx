import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { BoltMark } from "@/components/ui/BoltMark";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Thunder AI" },
      {
        name: "description",
        content: "Terms of Service for using Thunder AI.",
      },
      { property: "og:title", content: "Terms of Service — Thunder AI" },
      {
        property: "og:description",
        content: "Terms of Service for using Thunder AI.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TermsPage,
});

const LAST_UPDATED = "December 24, 2026";
const CONTACT_EMAIL = "rajatsharmawork10@gmail.com";

function TermsPage() {
  return (
    <div className="min-h-screen bg-st-paper text-st-ink font-geist antialiased">
      <header className="sticky top-0 z-20 border-b border-st-line bg-st-paper/90 backdrop-blur-md">
        <div className="max-w-3xl mx-auto h-16 px-5 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-st-ink-soft hover:text-st-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Thunder</span>
          </Link>
          <Link
            to="/"
            className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-st-ink"
          >
            <div className="w-6 h-6 rounded-md bg-st-volt-ink flex items-center justify-center shadow-[1.5px_1.5px_0_var(--st-volt)]">
              <BoltMark className="w-2.5 h-3" />
            </div>
            <span>thunder</span>
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-12 sm:py-16">
        <div className="mb-10">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-st-ink-faint mb-3">
            Legal · Last updated {LAST_UPDATED}
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-st-ink">
            Terms of <span className="font-serif italic font-normal st-highlight">Service</span>
          </h1>
          <p className="mt-3 text-sm text-st-ink-soft leading-relaxed">
            By using Thunder AI at{" "}
            <a
              href="https://thunder.airajat.dev"
              className="underline underline-offset-2 text-st-ink"
            >
              thunder.airajat.dev
            </a>
            , you agree to these terms.
          </p>
        </div>

        <div className="space-y-8 text-[14.5px] leading-relaxed text-st-ink-soft">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">1. Accounts</h2>
            <p>
              You sign in to Thunder using your Google account. You are responsible for all activity
              and projects created under your account.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">2. Your Generated Code</h2>
            <p>
              You retain ownership of the prompts you enter and the code files generated for your
              projects. You are responsible for reviewing, testing, and complying with licenses for
              any dependencies or third-party assets used in your apps.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">3. Acceptable Use</h2>
            <p>
              You agree not to use Thunder or any subdomain under{" "}
              <code className="font-mono text-[13px]">*.thunder.airajat.dev</code> to build or host
              phishing pages, malware, spam, illegal content, or apps that impersonate other
              services or violate others’ rights. We may remove or suspend abusive deployments
              without notice.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">
              4. Deployments &amp; Third-Party Platforms
            </h2>
            <p>
              Optional one-click deployments publish your code to Vercel (or your own connected
              Vercel account) and are subject to Vercel’s terms and service limits. Availability of
              deployed sites and third-party AI providers may change over time.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">5. Disclaimer</h2>
            <p>
              Thunder is provided “as is” without warranties of any kind. AI-generated code may
              contain bugs or security issues; always review generated applications before using
              them in production.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">6. Contact</h2>
            <p>
              Questions about these terms? Email{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="underline underline-offset-2 text-st-ink"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </section>
        </div>

        <footer className="mt-14 pt-6 border-t border-st-line flex flex-wrap items-center justify-between gap-4 text-xs text-st-ink-faint">
          <span>© {new Date().getFullYear()} Thunder AI</span>
          <div className="flex gap-5">
            <Link to="/privacy" className="hover:text-st-ink transition-colors">
              Privacy Policy
            </Link>
            <Link to="/" className="hover:text-st-ink transition-colors">
              Home
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
