import { describe, expect, it } from "vitest";
import { parseXml } from "./stepExecutor";
import { StepType } from "@/types/steps";

describe("parseXml", () => {
  it("parses file actions regardless of attribute order, quote style, or extra attributes", () => {
    const xml = `
<boltArtifact id="theme" title="Dark Theme">
  <boltAction filePath="src/hooks/useTheme.ts" type="file">
export function useTheme() { return "dark"; }
  </boltAction>
  <boltAction type='file' action='edit' filePath='src/components/Navbar.tsx'>
import { useTheme } from "@/hooks/useTheme";
export const Navbar = () => useTheme();
  </boltAction>
</boltArtifact>`;

    const steps = parseXml(xml).filter((s) => s.type === StepType.CreateFile);
    expect(steps).toHaveLength(2);
    expect(steps[0]?.path).toBe("src/hooks/useTheme.ts");
    expect(steps[0]?.code).toContain("useTheme");
    expect(steps[1]?.path).toBe("src/components/Navbar.tsx");
  });
});
