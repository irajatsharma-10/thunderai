import { describe, expect, it } from "vitest";
import { selectStarterTemplate } from "./templateSelector";

describe("selectStarterTemplate", () => {
  it("chooses the Node starter for a backend-only API prompt", () => {
    expect(selectStarterTemplate("Build a Fastify backend API" )).toBe("node");
  });

  it("chooses the React starter for a dashboard prompt", () => {
    expect(selectStarterTemplate("Create a React admin dashboard")).toBe("react");
  });

  it("keeps full-stack apps with a user interface on the React starter", () => {
    expect(selectStarterTemplate("Build a full-stack booking app with an API and dashboard")).toBe("react");
  });

  it("defaults ambiguous prompts to the React starter", () => {
    expect(selectStarterTemplate("Make a personal finance tool")).toBe("react");
  });
});