/**
 * src/lib/builder/stepExecutor.ts
 *
 * XML extraction and step parsing utility.
 *
 * Components:
 * - Parsing Logic: Exports `parseXml` to convert a raw LLM response string into an ordered array of `Step` objects, differentiating between file creations and shell commands.
 */
import { Step, StepType } from "@/types/steps";

export function parseXml(response: string): Step[] {
  const steps: Step[] = [];
  let stepId = 1;

  const titleMatch = response.match(/<boltArtifact[^>]*title="([^"]*)"/);
  const artifactTitle = titleMatch ? titleMatch[1] : 'Project Files';

  steps.push({
    id: stepId++,
    title: artifactTitle,
    description: '',
    type: StepType.CreateFolder,
    status: 'pending'
  });

  const actionRegex = /<boltAction\s+type="([^"]*)"(?:\s+filePath="([^"]*)")?>([\s\S]*?)<\/boltAction>/g;

  let match;
  while ((match = actionRegex.exec(response)) !== null) {
    const [, type, filePath, content] = match;

    if (type === 'file') {
      let code = content.trim();
      code = code.replace(/^```[a-zA-Z]*\n/, "").replace(/\n```$/, "").trim();

      steps.push({
        id: stepId++,
        title: `Create ${filePath || 'file'}`,
        description: '',
        type: StepType.CreateFile,
        status: 'pending',
        code: code,
        path: filePath
      });
    } else if (type === 'shell') {
      steps.push({
        id: stepId++,
        title: 'Run command',
        description: '',
        type: StepType.RunScript,
        status: 'pending',
        code: content.trim()
      });
    }
  }

  return steps;
}
