/**
 * src/lib/ai/parser/aiResponseParser.ts
 *
 * Utility for parsing LLM XML responses into actionable steps.
 *
 * Components:
 * - XML Parsing: Delegates raw XML extraction to `parseXml`.
 * - State Construction: Builds sequential step IDs and maps step status transitions (e.g., pending -> completed).
 * - Tree Construction: Utilizes `buildFileTree` to generate the file system tree from created files.
 * - Return Mapping: Bundles parsed steps and the new file tree together.
 */

import { parseXml } from "@/lib/builder/stepExecutor";
import { buildFileTree } from "@/lib/utils/fileUtils";
import { Step, StepType } from "@/types/steps";

export function parseAiResponse(
  response: string,
  currentSteps: Step[]
) {
  const aiSteps = parseXml(response).map(step => ({
    ...step,
    status: "pending" as const,
  }));

  const nextId =
    currentSteps.reduce((m, s) => Math.max(m, s.id), 0) + 1;

  const indexedSteps = aiSteps.map((step, i) => ({
    ...step,
    id: nextId + i,
  }));

  const nextSteps = [...currentSteps, ...indexedSteps].map(step =>
    step.status === "pending"
      ? { ...step, status: "completed" as const }
      : step
  );

  const nextFiles = buildFileTree(
    nextSteps.filter(
      s => s.type === StepType.CreateFile && s.path
    )
  );

  return {
    aiSteps,
    nextSteps,
    nextFiles,
  };
}