/**
 * src/lib/builder/infrastructureGuard.ts
 *
 * Guard for protecting core starter template configuration files.
 *
 * Components:
 * - Validation Regex: Matches build-critical config files (Vite, ESLint, TS, PostCSS).
 * - Guard Function: Exports `isInfrastructureFile` to detect if a given path should be skipped during generation.
 *
 * Design-owned files (index.html, tailwind.config.js, src/index.css) are NOT
 * guarded: the model must be able to update fonts, animations and the design
 * system when the user asks for design changes.
 */

const INFRASTRUCTURE_REGEX = /^(vite\.config\..+|eslint\.config\..+|tsconfig\..+|postcss\.config\..+)$/;

export function isInfrastructureFile(filePath: string | undefined): boolean {
  if (!filePath) return false;
  const normalizedPath = filePath.replace(/^\/+/, '');
  return INFRASTRUCTURE_REGEX.test(normalizedPath);
}
