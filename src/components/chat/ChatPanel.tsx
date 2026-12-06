/**
 * Chat stream for the builder: user prompts, the agent's live activity
 * (reasoning, file changes, runtime) and finished-turn summaries.
 */
import { useEffect, useRef } from "react";
import { HelpCircle } from "lucide-react";
import { BoltMark } from "@/components/ui/BoltMark";
import type { BuilderEvent, GenerationStage } from "@/types/builderEvents";
import type { ChatMessage } from "@/types/chat";
import { AgentTurnSummary, LiveAgentActivity, extractReasoning, type FileChange } from "./AgentActivity";
import { AssistantSummary } from "./AssistantSummary";

interface Clarification { question: string; options: string[] }

function parseClarifications(text: string, isStreaming = false): Clarification[] {
  const regex = isStreaming
    ? /<boltClarification>([\s\S]*?)(?:<\/boltClarification>|$)/g
    : /<boltClarification>([\s\S]*?)<\/boltClarification>/g;
  return Array.from(text.matchAll(regex))
    .map((m) => {
      const block = m[1] ?? "";
      const q = block.match(isStreaming ? /<question>([\s\S]*?)(?:<\/question>|$)/ : /<question>([\s\S]*?)<\/question>/);
      const optRegex = isStreaming ? /<option>([\s\S]*?)(?:<\/option>|$)/g : /<option>([\s\S]*?)<\/option>/g;
      return {
        question: q?.[1]?.trim() ?? "",
        options: Array.from(block.matchAll(optRegex)).map((o) => (o[1] ?? "").trim()).filter(Boolean),
      };
    })
    .filter((c) => c.question);
}

function formatForDisplay(text: string): string {
  const cleaned = text
    .replace(/<boltArtifact[^>]*>[\s\S]*?(?:<\/boltArtifact>|$)/g, "")
    .replace(/<boltAction[^>]*>[\s\S]*?(?:<\/boltAction>|$)/g, "")
    .replace(/<boltClarification[^>]*>[\s\S]*?(?:<\/boltClarification>|$)/g, "")
    .replace(/<(?:engineering_and_)?design_reasoning[^>]*>[\s\S]*?(?:<\/(?:engineering_and_)?design_reasoning>|$)/g, "")
    .replace(/<\/?(?:boltArtifact|boltAction|boltClarification|(?:engineering_and_)?design_reasoning)[^>]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.length < 5 ? "" : cleaned;
}

function filesFromContent(content: string, kind: FileChange["kind"]): FileChange[] {
  const seen = new Set<string>();
  const out: FileChange[] = [];
  for (const m of content.matchAll(/<boltAction[^>]*filePath="([^"]+)"[^>]*>/g)) {
    const path = m[1] ?? "";
    if (!path || path.length > 255 || /[<>]/.test(path) || seen.has(path)) continue;
    seen.add(path);
    out.push({ path, kind });
  }
  return out;
}

interface ChatPanelProps {
  messages: ChatMessage[];
  streamingText: string;
  generating: boolean;
  generationStage: GenerationStage;
  builderEvents: BuilderEvent[];
  onOptionSelect?: (option: string) => void;
}

export function ChatPanel({ messages, streamingText, generating, generationStage, builderEvents, onOptionSelect }: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamingText, generationStage, builderEvents.length]);

  const visible = messages.filter(
    (m) => m.role !== "system" && !(m.role === "user" && m.content.includes("Here is an artifact that contains all files of the project"))
  );
  let assistantIndex = 0;
  const liveClarifications = generating ? parseClarifications(streamingText, true) : [];

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-5 select-text">
      {visible.length === 0 && !generating && (
        <div className="h-full flex flex-col items-center justify-center text-center gap-3 select-none px-4">
          <div className="w-10 h-10 rounded-xl bg-st-volt-ink border border-st-line-strong flex items-center justify-center shadow-[3px_3px_0_var(--st-volt)]">
            <BoltMark className="w-4 h-5" />
          </div>
          <div>
            <p className="text-sm font-medium text-st-ink">Ready to strike.</p>
            <p className="text-xs text-st-ink-soft mt-0.5">Describe what to build or change below.</p>
          </div>
        </div>
      )}

      {visible.map((msg, i) => {
        if (msg.role === "user") {
          return (
            <div key={i} className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-br-md bg-st-paper-2 border border-st-line px-3.5 py-2.5">
                <p className="text-[13px] leading-relaxed text-st-ink whitespace-pre-wrap break-words">{msg.content}</p>
              </div>
            </div>
          );
        }
        const isFirst = assistantIndex++ === 0;
        const text = formatForDisplay(msg.content);
        const files = filesFromContent(msg.content, isFirst ? "created" : "edited");
        const clarifications = parseClarifications(msg.content);
        return (
          <div key={i} className="space-y-2.5">
            <AgentHeader />
            <AgentTurnSummary reasoning={extractReasoning(msg.content)} files={files} />
            {text && clarifications.length === 0 && (
              <AssistantSummary text={text} hasChanges={files.length > 0} />
            )}
            {clarifications.map((c, idx) => (
              <ClarificationCard key={idx} c={c} onSelect={onOptionSelect} />
            ))}
          </div>
        );
      })}

      {generating && (
        <div className="space-y-2">
          <AgentHeader />
          <LiveAgentActivity stage={generationStage} events={builderEvents} streamingText={streamingText} />
          {liveClarifications.map((c, idx) => <ClarificationCard key={idx} c={c} disabled />)}
        </div>
      )}
    </div>
  );
}

function AgentHeader() {
  return (
    <div className="flex items-center gap-2">
      <div className="w-5 h-5 rounded-md bg-st-volt-ink border border-st-line-strong flex items-center justify-center">
        <BoltMark className="w-2.5 h-3" />
      </div>
      <span className="text-[12px] font-semibold tracking-tight text-st-ink">thunder</span>
    </div>
  );
}

function ClarificationCard({ c, onSelect, disabled }: { c: Clarification; onSelect?: (o: string) => void; disabled?: boolean }) {
  return (
    <div className="rounded-xl border border-st-line bg-st-sheet p-3 space-y-2">
      <div className="flex items-start gap-2">
        <HelpCircle className="w-3.5 h-3.5 text-storm mt-0.5 shrink-0" />
        <p className="text-[13px] font-medium text-st-ink leading-relaxed">{c.question}</p>
      </div>
      {c.options.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pl-5">
          {[...c.options, "Something else…"].map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              onClick={() => onSelect?.(opt)}
              className="px-2.5 h-7 rounded-full border border-st-line bg-st-paper text-[12px] text-st-ink-soft hover:text-st-ink hover:border-storm disabled:opacity-50 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
