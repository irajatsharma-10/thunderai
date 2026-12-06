/**
 * Lightweight, safe markdown/rich-text renderer for AI turn summaries in ChatPanel.
 * Turns raw markdown (`**bold**`, `` `code` ``, numbered lists, bullets, headings)
 * into Stormpaper-styled UI blocks without raw markdown syntax leaking to the user.
 */
import React from "react";
import { CheckCircle2 } from "lucide-react";

type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "ordered"; items: string[] }
  | { type: "unordered"; items: string[] }
  | { type: "code"; code: string };

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-st-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-st-paper-2 border border-st-line text-st-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-st-ink">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i++;
      }
      i++; // skip closing fence
      blocks.push({ type: "code", code: codeLines.join("\n") });
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: "heading", text: headingMatch[1] ?? "" });
      i++;
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const line = (lines[i] ?? "").trim();
        const match = line.match(/^\d+[.)]\s+(.+)$/);
        if (!match) break;
        items.push(match[1] ?? "");
        i++;
      }
      blocks.push({ type: "ordered", items });
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const line = (lines[i] ?? "").trim();
        const match = line.match(/^[-*•]\s+(.+)$/);
        if (!match) break;
        items.push(match[1] ?? "");
        i++;
      }
      blocks.push({ type: "unordered", items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const line = (lines[i] ?? "").trim();
      if (
        !line ||
        line.startsWith("```") ||
        /^#{1,4}\s+/.test(line) ||
        /^\d+[.)]\s+/.test(line) ||
        /^[-*•]\s+/.test(line)
      ) {
        break;
      }
      paraLines.push(line);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join(" ") });
    }
  }

  return blocks;
}

export function AssistantSummary({
  text,
  hasChanges = false,
}: {
  text: string;
  hasChanges?: boolean;
}) {
  const blocks = parseBlocks(text);
  if (blocks.length === 0) return null;

  return (
    <div className="rounded-2xl border border-st-line bg-st-sheet/95 p-3.5 shadow-xs space-y-2.5">
      {hasChanges && (
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-st-line">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-st-ink">
            <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
            Ready to preview
          </span>
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-st-volt/85 border border-st-volt-ink/15 text-st-volt-ink">
            Summary
          </span>
        </div>
      )}

      <div className="space-y-2.5 text-[12.5px] leading-relaxed text-st-ink-soft break-words">
        {blocks.map((block, idx) => {
          if (block.type === "heading") {
            return (
              <h4 key={idx} className="text-[13px] font-semibold text-st-ink tracking-tight pt-0.5">
                {renderInline(block.text)}
              </h4>
            );
          }

          if (block.type === "paragraph") {
            return (
              <p key={idx} className="text-[12.5px] leading-relaxed text-st-ink-soft">
                {renderInline(block.text)}
              </p>
            );
          }

          if (block.type === "code") {
            return (
              <pre
                key={idx}
                className="rounded-xl bg-st-paper-2 border border-st-line px-3 py-2 text-[11px] font-mono text-st-ink overflow-x-auto"
              >
                <code>{block.code}</code>
              </pre>
            );
          }

          if (block.type === "ordered") {
            return (
              <ol key={idx} className="space-y-2">
                {block.items.map((item, itemIdx) => (
                  <li
                    key={itemIdx}
                    className="flex items-start gap-2.5 rounded-xl bg-st-paper/80 border border-st-line/80 px-2.5 py-2"
                  >
                    <span className="mt-0.5 w-5 h-5 rounded-md bg-st-volt/85 border border-st-volt-ink/20 text-st-volt-ink font-mono text-[10px] font-semibold flex items-center justify-center shrink-0">
                      {itemIdx + 1}
                    </span>
                    <span className="flex-1 text-[12.5px] leading-relaxed text-st-ink-soft">
                      {renderInline(item)}
                    </span>
                  </li>
                ))}
              </ol>
            );
          }

          return (
            <ul key={idx} className="space-y-1.5 pl-0.5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2">
                  <span className="mt-2 w-1.5 h-1.5 rounded-full bg-st-storm shrink-0" />
                  <span className="flex-1 text-[12.5px] leading-relaxed text-st-ink-soft">
                    {renderInline(item)}
                  </span>
                </li>
              ))}
            </ul>
          );
        })}
      </div>
    </div>
  );
}
