# Thunder AI

An AI-powered in-browser IDE and full-stack app builder powered by TanStack Start, React, Tailwind CSS, WebContainers, and Supabase.

## Features

- **Streaming AI App Generation** — Generates React and Node starter projects with intent routing and multi-provider support (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, or any OpenAI-compatible `AI_API_KEY` + `AI_BASE_URL`).
- **In-Browser WebContainer Runtime** — Installs packages, runs dev servers, streams terminal output, and live-previews generated apps directly in the browser.
- **Monaco Code Workspace** — File explorer, syntax-highlighted editor, responsive device preview toolbar, and run-log export.
- **Supabase Auth & Persistence** — Google/GitHub OAuth, guest sessions, and owner-scoped project persistence via Row Level Security.

## Tech Stack

- **Framework:** TanStack Start + TanStack Router + Vite 8 + Nitro
- **UI:** React 19, Tailwind CSS v4, Radix UI, Framer Motion, Monaco Editor, xterm.js
- **Runtime:** `@webcontainer/api`
- **Backend / Data:** Supabase (Auth + Postgres), Drizzle Kit migrations

## Prerequisites

- **Node.js** `>= 22` (or Bun)
- A **Supabase** project (for authentication and project storage)
- An API key for **Google Gemini**, **OpenRouter**, **OpenAI**, or an OpenAI-compatible endpoint

## Local Setup

1. **Install dependencies**

   ```sh
   npm install --legacy-peer-deps
   ```

2. **Configure environment variables**

   ```sh
   cp .env.example .env.local
   ```

   Fill in your Supabase credentials (`SUPABASE_PROJECT_ID`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, plus the `VITE_*` equivalents) and at least one AI provider key (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, or `AI_API_KEY` + `AI_BASE_URL`).

3. **Set up database & auth in Supabase**

   - Run `drizzle/migrations/0000_migration.sql` (and optionally `0001_project_deployments.sql` to persist deployed URLs) in your Supabase SQL Editor to create the schema and RLS policies.
   - Under **Authentication → URL Configuration**, add `http://localhost:8080/**` to **Redirect URLs** and enable Google / GitHub providers as needed.

4. **Optional: Enable one-click Vercel deployment**

   Set `VERCEL_TOKEN` (and optionally `VERCEL_TEAM_ID` and `VERCEL_DEPLOY_DOMAIN`, e.g. `sites.airajat.dev`) in `.env`. Without `VERCEL_DEPLOY_DOMAIN`, deployed projects get a live `https://<project>.vercel.app` URL. With `VERCEL_DEPLOY_DOMAIN`, add a wildcard DNS record (`*.sites` → `cname.vercel-dns.com`) so each site attaches to `https://<project>.sites.airajat.dev`.

5. **Start the development server**

   ```sh
   npm run dev
   ```

   Open `http://localhost:8080`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on `http://localhost:8080` |
| `npm run build` | Build client and server bundles |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests |
| `npm run lint` | Run ESLint across the repository |

## Project Structure

```text
src/
├── components/        # UI primitives, editor, chat, preview, terminal, marketing
├── config/templates/  # React and Node WebContainer starter templates
├── hooks/             # Builder engine, WebContainer runtime, and store hooks
├── integrations/      # Supabase client and auth middleware
├── lib/               # AI provider/prompts, builder pipeline, WebContainer helpers
├── routes/            # TanStack Router pages and /api/chat SSE endpoint
└── types/             # Shared TypeScript interfaces
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT — see [LICENSE](./LICENSE).
