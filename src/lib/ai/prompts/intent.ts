/**
 * Local, zero-latency request classifier. Decides which prompt modules the
 * model receives so a question is answered, an edit stays surgical, and a
 * new build gets the full product + design playbook.
 */
export type RequestIntent = "build" | "edit" | "fix" | "question" | "unsafe";
export type Complexity = "simple" | "standard" | "complex";

export interface IntentResult {
  intent: RequestIntent;
  complexity: Complexity;
  /** Domain hints that pull in specialised guidance. */
  domains: string[];
}

const UNSAFE = /\b(keylogger|ransomware|credential\s*(stealer|harvest)|phishing\s*(page|kit|site)|steal\s+(passwords?|cookies|credentials)|ddos|botnet|malware|crypto\s*drainer|bypass\s+(paywall|authentication|2fa)|fake\s+(\w+\s+)?(bank|login)(\s+\w+)?\s+page|clone\s+(paypal|facebook|google|bank)\s+login)\b/i;
const FIX = /\b(fix|bug|broken|error|crash(es|ing)?|not working|doesn'?t work|fails?|failing|exception|undefined|blank (page|screen)|white screen|stack ?trace|typeerror|referenceerror)\b/i;
const QUESTION_START = /^(what|why|how|explain|can you explain|could you explain|tell me|which|where|is it|does it|should i|what's|whats)\b/i;
const ACTION_VERB = /\b(add|build|create|make|generate|implement|change|update|replace|remove|delete|rename|move|refactor|redesign|improve|style|convert|integrate|set ?up|scaffold|write)\b/i;

const DOMAIN_RULES: [string, RegExp][] = [
  ["game", /\b(game|chess|snake|tetris|puzzle|arcade|player|score|level)\b/i],
  ["dashboard", /\b(dashboard|analytics|admin|chart|metrics|kpi|report)\b/i],
  ["commerce", /\b(shop|store|cart|checkout|e-?commerce|product catalog|marketplace)\b/i],
  ["content", /\b(blog|portfolio|landing page|marketing|restaurant|agency|personal site|website)\b/i],
  ["productivity", /\b(todo|task|kanban|notes?|calendar|habit|tracker|planner|crm)\b/i],
  ["realtime", /\b(chat|messag|real-?time|multiplayer|live)\b/i],
  ["ai", /\b(ai|llm|gpt|chatbot|assistant|summari[sz]e)\b/i],
  ["backend", /\b(api|server|express|database|auth|login|webhook|cron)\b/i],
];

export const STRONG_GENERATION_MODEL = "google/gemini-4-argon";
export const FAST_GENERATION_MODEL = "google/gemini-3.8-flash";

/**
 * Route new builds and complex changes to the strong model, while keeping
 * small edits and questions on the faster flash model.
 */
export function selectGenerationModel(intent: IntentResult): string {
  if (intent.intent === "question") return FAST_GENERATION_MODEL;
  if (intent.intent === "edit" && intent.complexity === "simple") {
    return FAST_GENERATION_MODEL;
  }
  return STRONG_GENERATION_MODEL;
}

export function classifyRequest(prompt: string, hasExistingProject: boolean): IntentResult {
  const text = prompt.trim();
  const domains = DOMAIN_RULES.filter(([, re]) => re.test(text)).map(([d]) => d);
  const words = text.split(/\s+/).filter(Boolean).length;
  const complexity: Complexity =
    words > 80 || domains.length >= 3 ? "complex" : words < 12 && domains.length <= 1 ? "simple" : "standard";

  if (!text) return { intent: hasExistingProject ? "edit" : "build", complexity: "simple", domains };
  if (UNSAFE.test(text)) return { intent: "unsafe", complexity, domains };

  if (hasExistingProject) {
    // "add error handling" is an edit; a pasted error or "it's broken" is a fix.
    const looksLikeBug = FIX.test(text) && (!ACTION_VERB.test(text) || /\b(fix|broken|not working|doesn'?t work|crash|blank|white screen|typeerror|referenceerror)\b/i.test(text));
    if (looksLikeBug) return { intent: "fix", complexity, domains };
    const asksQuestion = QUESTION_START.test(text) || (/\?\s*$/.test(text) && !ACTION_VERB.test(text));
    if (asksQuestion && !ACTION_VERB.test(text.replace(QUESTION_START, ""))) {
      return { intent: "question", complexity, domains };
    }
    return { intent: "edit", complexity, domains };
  }
  return { intent: "build", complexity, domains };
}