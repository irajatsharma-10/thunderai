export type StarterTemplateId = "react" | "node";

const BACKEND_CUES = /\b(express|fastify|nestjs|backend|back-end|api|server|worker|bot|cli|command[- ]line|script)\b/i;
const FRONTEND_CUES = /\b(react|next(?:\.js)?|vite|frontend|front-end|website|web app|dashboard|landing page|portfolio|saas|full[ -]?stack|user interface|ui|app|application)\b/i;

export function selectStarterTemplate(prompt: string): StarterTemplateId {
  const normalizedPrompt = prompt.trim();
  if (!normalizedPrompt) return "react";

  return BACKEND_CUES.test(normalizedPrompt) && !FRONTEND_CUES.test(normalizedPrompt)
    ? "node"
    : "react";
}