import type { Step } from "@/types/steps";

/** Marks unfinished steps as failed when a generation or initialization run errors. */
export function markPendingStepsFailed(steps: Step[]): Step[] {
  let changed = false;
  const next = steps.map((step) => {
    if (step.status !== "pending" && step.status !== "in-progress") return step;
    changed = true;
    return { ...step, status: "failed" as const };
  });
  return changed ? next : steps;
}

/** Resets previously failed steps back to pending when starting or retrying a run. */
export function resetFailedStepsToPending(steps: Step[]): Step[] {
  let changed = false;
  const next = steps.map((step) => {
    if (step.status !== "failed") return step;
    changed = true;
    return { ...step, status: "pending" as const };
  });
  return changed ? next : steps;
}
