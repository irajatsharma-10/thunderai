/**
 * src/lib/ai/parser/incrementalParser.ts
 *
 * Incremental parsing utility for extracting artifacts from streaming LLM responses.
 *
 * Components:
 * - Buffer Management: Appends incoming chunks and tracks the processed position to avoid reparsing.
 * - Action Extraction: Locates `<boltAction>` tags and extracts attributes like `type` and `filePath`.
 * - Payload Parsing: Extracts and cleans up the action content (removing hallucinatory markdown wrappers).
 * - Infrastructure Guard: Skips outputting files flagged by `isInfrastructureFile`.
 */

import { isInfrastructureFile } from "@/lib/builder/infrastructureGuard";

export interface ParsedAction {
  type: "file" | "shell";
  filePath?: string;
  content: string;
}

const OPEN_TAG = "<boltAction";
const CLOSE_TAG = "</boltAction>";

export class IncrementalArtifactParser {
  private buffer = "";
  private processedIndex = 0;

  feed(chunk: string): ParsedAction[] {
    this.buffer += chunk;

    const results: ParsedAction[] = [];
    let searchStart = this.processedIndex;

    while (searchStart < this.buffer.length) {
      const openPos = this.buffer.indexOf(OPEN_TAG, searchStart);
      if (openPos === -1) break;

      const openTagEnd = this.buffer.indexOf(">", openPos + OPEN_TAG.length);
      if (openTagEnd === -1) break;

      const closePos = this.buffer.indexOf(CLOSE_TAG, openTagEnd + 1);
      if (closePos === -1) break;

      const openTagStr = this.buffer.slice(openPos, openTagEnd + 1);
      const actionType = this.extractAttribute(openTagStr, "type");
      const filePath = this.extractAttribute(openTagStr, "filePath");

      let content = this.buffer.slice(openTagEnd + 1, closePos).trim();
      content = content.replace(/^```[a-zA-Z]*\n/, "").replace(/\n```$/, "").trim();

      const action: ParsedAction = {
        type: actionType === "shell" ? "shell" : "file",
        content,
      };
      
      if (filePath) {
        action.filePath = filePath;
      }

      if (action.type === "file" && action.filePath && isInfrastructureFile(action.filePath)) {
        this.processedIndex = closePos + CLOSE_TAG.length;
        searchStart = this.processedIndex;
        continue;
      }

      results.push(action);

      this.processedIndex = closePos + CLOSE_TAG.length;
      searchStart = this.processedIndex;
    }

    return results;
  }

  reset(): void {
    this.buffer = "";
    this.processedIndex = 0;
  }

  getBuffer(): string {
    return this.buffer;
  }

  hasSeenAction(): boolean {
    return this.buffer.includes(OPEN_TAG);
  }

  private extractAttribute(tagStr: string, attr: string): string | undefined {
    const regex = new RegExp(`${attr}=["']([^"']*)["']`);
    const match = tagStr.match(regex);
    return match?.[1];
  }
}
