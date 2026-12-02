import { describe, it, expect } from "vitest";
import { evaluateResponse, passes, failures } from "./responseEvals";

const good = `<boltArtifact id="cafe" title="Cafe"><boltAction type="file" filePath="src/App.tsx">import { Hero } from "./components/Hero";
export default function App(){return <Hero/>}</boltAction><boltAction type="file" filePath="src/components/Hero.tsx">export const Hero=()=> <h1>Hi</h1>;</boltAction></boltArtifact>
Your cafe homepage is ready.`;

describe("responseEvals", () => {
  it("passes a clean build", () => expect(passes(evaluateResponse(good, "build"))).toBe(true));
  it("flags missing imports", () => {
    const r = good.replace('"./components/Hero"', '"./components/Missing"');
    expect(failures(evaluateResponse(r, "build")).map((f) => f.rule)).toContain("imports-resolve");
  });
  it("flags shell actions", () => {
    const r = good.replace("</boltArtifact>", '<boltAction type="shell">npm i</boltAction></boltArtifact>');
    expect(passes(evaluateResponse(r, "build"))).toBe(false);
  });
  it("flags lucide brand icons", () => {
    const r = good.replace("export default", 'import { Github } from "lucide-react";\nexport default');
    expect(failures(evaluateResponse(r, "build")).map((f) => f.rule)).toContain("no-lucide-brand-icons");
  });
  it("flags secrets", () => {
    expect(passes(evaluateResponse(good + " sk_live_abcdefghijklmnop1234", "build"))).toBe(false);
  });
  it("questions must not write files", () => expect(passes(evaluateResponse(good, "question"))).toBe(false));
});
