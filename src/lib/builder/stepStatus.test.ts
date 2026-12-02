import { describe, expect, it } from "vitest";
import { markPendingStepsFailed, resetFailedStepsToPending } from "./stepStatus";
import { StepType, type Step } from "@/types/steps";

const makeStep = (id: number, status: Step["status"]): Step => ({
  id,
  title: `Step ${id}`,
  description: "",
  type: StepType.CreateFile,
  status,
  path: `src/file-${id}.ts`,
});

describe("stepStatus helpers", () => {
  it("marks pending and in-progress steps as failed while keeping completed steps", () => {
    const steps: Step[] = [
      makeStep(1, "completed"),
      makeStep(2, "in-progress"),
      makeStep(3, "pending"),
    ];

    const next = markPendingStepsFailed(steps);
    expect(next.map((s) => s.status)).toEqual(["completed", "failed", "failed"]);
  });

  it("resets failed steps back to pending on retry without touching completed steps", () => {
    const steps: Step[] = [
      makeStep(1, "completed"),
      makeStep(2, "failed"),
      makeStep(3, "pending"),
    ];

    const next = resetFailedStepsToPending(steps);
    expect(next.map((s) => s.status)).toEqual(["completed", "pending", "pending"]);
  });
});
