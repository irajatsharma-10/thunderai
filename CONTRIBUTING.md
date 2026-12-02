# Contributing to Thunder AI

Thanks for contributing! Keep changes focused, well-tested, and free of secrets.

## Local Workflow

1. Fork and create a feature branch from `main`:
   ```sh
   git checkout -b feat/short-description
   ```
2. Install dependencies and verify checks pass before making changes:
   ```sh
   npm install --legacy-peer-deps
   npm run typecheck
   npm test
   npm run build
   ```
3. Keep commits scoped to one logical change using imperative subjects (e.g. `fix(preview): handle iframe reload error`, `feat(ai): support custom model overrides`).
4. Never commit `.env`, `.env.local`, or real API keys.

## Pull Requests

- Include a short summary of what changed and why.
- Add or update unit tests in `src/**/*.test.{ts,tsx}` for behavioral changes.
- Confirm `npm run typecheck`, `npm test`, and `npm run build` pass cleanly.
