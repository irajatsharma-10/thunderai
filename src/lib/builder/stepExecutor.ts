/**
 * src/lib/builder/stepExecutor.ts
 *
 * XML extraction and step parsing utility.
 *
 * Components:
 * - Parsing Logic: Exports `parseXml` to convert a raw LLM response string into an ordered array of `Step` objects, differentiating between file creations and shell commands.
 */
import { Step, StepType } from "@/types/steps";

function extractAttr(tag: string, attr: string): string | undefined {
  const match = tag.match(new RegExp(`\\b${attr}\\s*=\\s*["']([^"']*)["']`, "i"));
  return match?.[1];
}

export function parseXml(response: string): Step[] {
  const steps: Step[] = [];
  let stepId = 1;

  const titleMatch = response.match(/<boltArtifact[^>]*\btitle=["']([^"']*)["']/i);
  const artifactTitle = titleMatch ? titleMatch[1] : "Project Files";

  steps.push({
    id: stepId++,
    title: artifactTitle,
    description: "",
    type: StepType.CreateFolder,
    status: "pending",
  });

  // Match <boltAction ...> regardless of attribute order, quote style, or extra attributes.
  const actionRegex = /<boltAction\b([^>]*)>([\s\S]*?)<\/boltAction>/gi;

  let match;
  while ((match = actionRegex.exec(response)) !== null) {
    const [, attrs = "", rawContent = ""] = match;
    const actionType = extractAttr(attrs, "type");
    const filePath = extractAttr(attrs, "filePath");

    if (actionType === "shell") {
      steps.push({
        id: stepId++,
        title: "Run command",
        description: "",
        type: StepType.RunScript,
        status: "pending",
        code: rawContent.trim(),
      });
    } else if (actionType === "file" || filePath) {
      let code = rawContent.trim();
      code = code.replace(/^```[a-zA-Z]*\n/, "").replace(/\n```$/, "").trim();

      steps.push({
        id: stepId++,
        title: `Create ${filePath || "file"}`,
        description: "",
        type: StepType.CreateFile,
        status: "pending",
        code,
        path: filePath,
      });
    }
  }

  return steps;
}
