import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { BoltMark } from "@/components/ui/BoltMark";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Thunder AI" },
      {
        name: "description",
        content: "How Thunder AI collects, uses, and protects your account and project data.",
      },
      { property: "og:title", content: "Privacy Policy — Thunder AI" },
      {
        property: "og:description",
        content: "How Thunder AI collects, uses, and protects your account and project data.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PrivacyPage,
});

const LAST_UPDATED = "December 24, 2026";
const CONTACT_EMAIL = "rajatsharmawork10@gmail.com";

function PrivacyPage() {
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
            Privacy <span className="font-serif italic font-normal st-highlight">Policy</span>
          </h1>
          <p className="mt-3 text-sm text-st-ink-soft leading-relaxed">
            This Privacy Policy explains how Thunder AI (“Thunder”, available at{" "}
            <a
              href="https://thunder.airajat.dev"
              className="underline underline-offset-2 text-st-ink"
            >
              thunder.airajat.dev
            </a>
            ) collects, uses, stores, and protects information when you use our AI app builder.
          </p>
        </div>

        <div className="space-y-8 text-[14.5px] leading-relaxed text-st-ink-soft">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">1. Information We Collect</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-st-ink">Google Account Information:</strong> When you sign
                in with Google via Supabase Auth, we receive your basic profile details (name, email
                address, profile picture URL, and account identifier).
              </li>
              <li>
                <strong className="text-st-ink">Project Content:</strong> Prompts you submit, chat
                history, generated source code files, edited files, and project titles stored in
                your workspace.
              </li>
              <li>
                <strong className="text-st-ink">Deployment Metadata:</strong> If you deploy a
                project, we store the resulting deployment ID, Vercel project name, subdomain, live
                URL, and build status.
              </li>
              <li>
                <strong className="text-st-ink">Local Browser Data:</strong> Your browser stores
                your session token, UI preferences (such as light/dark theme), project health
                status, and cached package snapshots to speed up in-browser previews.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">2. How We Use Information</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>To authenticate you and keep your workspace secure.</li>
              <li>To save, sync, and reopen your projects across sessions.</li>
              <li>
                To send your prompts and relevant project files to our configured AI model provider
                so Thunder can generate and update your application code.
              </li>
              <li>
                To upload your generated project files (excluding{" "}
                <code className="font-mono text-[13px]">.env</code> files and{" "}
                <code className="font-mono text-[13px]">node_modules</code>) to Vercel when you
                explicitly click <strong>Deploy</strong>.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">3. Google User Data</h2>
            <p>
              Thunder only requests basic Google identity scopes (name, email address, and profile
              picture) solely to create and authenticate your account. We do{" "}
              <strong className="text-st-ink">not</strong> access your Gmail, Google Drive,
              Contacts, or Calendar. We do not sell, rent, or use your Google user data for
              advertising or unrelated profiling.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">4. Third-Party Services</h2>
            <p>Thunder relies on the following providers to operate:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-st-ink">Supabase</strong> — authentication and database
                storage protected by Row Level Security so only you can access your projects.
              </li>
              <li>
                <strong className="text-st-ink">Google OAuth</strong> — account sign-in.
              </li>
              <li>
                <strong className="text-st-ink">AI Model Providers</strong> (such as Google Gemini,
                OpenRouter, or OpenAI, depending on server configuration) — processing prompts to
                generate code.
              </li>
              <li>
                <strong className="text-st-ink">Vercel</strong> — optional hosting when you choose
                to deploy a generated website. If you enter a personal Vercel token in the Deploy
                dialog, it is used only for that request and is never stored in our database or
                browser storage.
              </li>
              <li>
                <strong className="text-st-ink">Render</strong> — hosting the Thunder web
                application.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">5. Data Security</h2>
            <p>
              All traffic uses HTTPS. Database records are scoped to the authenticated account owner
              via Supabase Row Level Security. Local environment secret files (such as{" "}
              <code className="font-mono text-[13px]">.env</code> and{" "}
              <code className="font-mono text-[13px]">.env.*.local</code>) are automatically
              excluded from public deployments.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">6. Data Retention &amp; Deletion</h2>
            <p>
              Your projects remain saved in your account until you delete them. You can delete any
              project directly from your Dashboard at any time. To request deletion of your account
              and associated data, email us at{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="underline underline-offset-2 text-st-ink"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">7. Changes to This Policy</h2>
            <p>
              We may update this Privacy Policy as Thunder evolves. Updates will be posted on this
              page with a revised “Last updated” date.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-st-ink">8. Contact</h2>
            <p>
              If you have any questions about this Privacy Policy, contact us at{" "}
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
            <Link to="/terms" className="hover:text-st-ink transition-colors">
              Terms of Service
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
