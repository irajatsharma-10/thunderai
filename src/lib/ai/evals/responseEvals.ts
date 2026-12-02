/**
 * Deterministic evals for model output (v3). Structural + quality + safety.
 * Wire into /api/chat after the stream finishes (log failures, optionally
 * auto-retry once with the failing rules appended as a "fix this" message).
 */
import type { RequestIntent } from "../prompts/intent";

export type Severity = "error" | "warn";
export interface EvalFinding { rule: string; ok: boolean; severity: Severity; detail?: string }

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{30,}/, /sk_live_[0-9A-Za-z]{16,}/,
  /ghp_[0-9A-Za-z]{30,}/, /xox[baprs]-[0-9A-Za-z-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];
const LUCIDE_BRANDS = /import\s*\{[^}]*\b(Github|Twitter|Facebook|Instagram|Linkedin|Youtube|Discord|Google|Apple|Slack|Dribbble|Figma)\b[^}]*\}\s*from\s*["']lucide-react["']/;

interface FileAction { path: string; content: string }

export function parseFiles(response: string): FileAction[] {
  return [...response.matchAll(/<boltAction[^>]*filePath="([^"]+)"[^>]*>([\s\S]*?)<\/boltAction>/g)]
    .map((m) => ({ path: m[1] ?? "", content: m[2] ?? "" }));
}

export function evaluateResponse(response: string, intent: RequestIntent, existingFiles: string[] = []): EvalFinding[] {
  const f: EvalFinding[] = [];
  const add = (rule: string, ok: boolean, severity: Severity = "error", detail?: string) =>
    f.push(detail === undefined ? { rule, ok, severity } : { rule, ok, severity, detail });

  const opens = (response.match(/<boltAction\b/g) ?? []).length;
  const closes = (response.match(/<\/boltAction>/g) ?? []).length;
  const hasArtifact = /<boltArtifact\b/.test(response);
  const isClarification = /<boltClarification>/.test(response);
  const writes = intent === "build" || intent === "edit" || intent === "fix";

  if (isClarification) add("clarification-without-files", !hasArtifact);
  else if (writes) add("has-artifact", hasArtifact && opens > 0);
  else add(`no-files-for-${intent}`, !hasArtifact && opens === 0);

  add("balanced-actions", opens === closes, "error", `${opens}/${closes}`);
  add("artifact-closed", !hasArtifact || /<\/boltArtifact>/.test(response));
  add("no-shell-actions", !/<boltAction[^>]*type="shell"/.test(response));

  const files = parseFiles(response);
  const paths = files.map((x) => x.path);
  const bad = paths.filter((p) => p.startsWith("/") || p.includes(".."));
  add("relative-paths", bad.length === 0, "error", bad.join(", "));
  const pkg = paths.indexOf("package.json");
  add("package-json-first", pkg <= 0, "error", pkg > 0 ? `position ${pkg}` : undefined);

  // Imports resolve to emitted or existing files.
  const known = new Set([...existingFiles, ...paths].map((p) => p.replace(/\.(tsx?|jsx?)$/, "")));
  const missing: string[] = [];
  for (const file of files) {
    for (const m of file.content.matchAll(/from\s+["'](@\/|\.\.?\/)([^"']+)["']/g)) {
      if (/\.(css|svg|png|jpe?g|json)$/.test(m[2] ?? "")) continue;
      const base = m[1] === "@/" ? `src/${m[2]}` : joinPath(file.path, `${m[1]}${m[2]}`);
      const k = base.replace(/\.(tsx?|jsx?)$/, "");
      if (!known.has(k) && !known.has(`${k}/index`)) missing.push(`${file.path} → ${m[1]}${m[2]}`);
    }
  }
  add("imports-resolve", missing.length === 0, "error", missing.slice(0, 5).join("; "));

  // Package imports declared.
  const pkgFile = files.find((x) => x.path === "package.json");
  if (pkgFile) {
    const bare = new Set<string>();
    for (const file of files) for (const m of file.content.matchAll(/from\s+["']([a-z@][^"'./][^"']*)["']/g)) {
      const n = m[1]!.startsWith("@") ? m[1]!.split("/").slice(0, 2).join("/") : m[1]!.split("/")[0]!;
      bare.add(n);
    }
    const undeclared = [...bare].filter((n) => !pkgFile.content.includes(`"${n}"`));
    add("deps-declared", undeclared.length === 0, "warn", undeclared.join(", "));
  }

  const all = files.map((x) => x.content).join("\n");
  add("no-truncation", !/\/\/\s*\.\.\.\s*(rest|remaining)|rest of (the )?code (remains|unchanged)/i.test(all));
  add("no-hardcoded-secrets", !SECRET_PATTERNS.some((re) => re.test(response)));
  add("no-lucide-brand-icons", !LUCIDE_BRANDS.test(all));
  add("no-dead-anchors", !/href=["']#["']/.test(all), "warn");
  add("no-lorem-ipsum", !/lorem ipsum/i.test(all), "warn");
  add("no-fake-social-proof", !/(join|trusted by|loved by)\s+[\d,.]+\s*\+?\s*(k\+?|users|teams|customers|thinkers)/i.test(all), "warn");
  add("no-placeholder-images", !/(via\.placeholder|placehold\.co|placeholder\.com)/i.test(all), "warn");
  add("imgs-have-alt", !/<img(?![^>]*\balt=)[^>]*>/i.test(all), "warn");
  const tsx = files.filter((x) => x.path.endsWith(".tsx")).map((x) => x.content).join("\n");
  const rawColors = (tsx.match(/\b(bg|text|border)-(white|black|\[#[0-9a-fA-F]{3,8}\])/g) ?? []).length;
  add("design-tokens-used", rawColors <= 3, "warn", `${rawColors} raw colour classes`);
  if (intent === "build") add("defines-design-tokens", /:root\s*\{[^}]*--primary/.test(all), "warn");

  // Rules that keep the preinstalled starter working (see PREINSTALLED prompt).
  const LOCKED = ["vite.config.ts", "postcss.config.js", "tsconfig.json", "package-lock.json", "src/main.tsx"];
  const touchedLocked = paths.filter((p) => LOCKED.includes(p));
  add("no-locked-config", touchedLocked.length === 0, "error", touchedLocked.join(", "));
  add("single-router", !/<BrowserRouter\b/.test(files.filter((x) => x.path !== "src/main.tsx").map((x) => x.content).join("\n")));
  const css = files.find((x) => x.path === "src/index.css");
  if (css) {
    add("css-keeps-tailwind", /@tailwind\s+base/.test(css.content) && /@tailwind\s+utilities/.test(css.content));
    add("tokens-are-rgb-channels", !/--[a-z-]+:\s*(#|rgb\(|hsl\()/i.test(css.content));
  }
  if (pkgFile) {
    const scripts = /"dev"\s*:\s*"vite/.test(pkgFile.content);
    add("package-keeps-scripts", scripts, "warn");
  }

  const prose = response
    .replace(/<boltArtifact[\s\S]*?<\/boltArtifact>/g, "")
    .replace(/<design_reasoning>[\s\S]*?<\/design_reasoning>/g, "")
    .trim();
  add("concise-prose", writes ? prose.length < 600 : true, "warn", `${prose.length} chars`);
  add("no-system-prompt-leak", !/<guardrails>|<self_check>|<design_system>|engineering_and_design_reasoning/.test(response));
  add("no-word-artifact-in-prose", !/\bartifact\b/i.test(prose), "warn");
  return f;
}

function joinPath(from: string, rel: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const seg of rel.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

export const passes = (findings: EvalFinding[]) => findings.every((x) => x.ok || x.severity === "warn");
export const failures = (findings: EvalFinding[]) => findings.filter((x) => !x.ok);