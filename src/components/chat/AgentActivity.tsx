/**
 * The visible "intelligence layer": shows what the agent is actually doing —
 * how long it reasoned, the decisions it made, every file it touched, and what
 * the runtime is doing — instead of a generic spinner.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Brain, ChevronRight, FilePlus2, FilePen, Package, Play, Check, Loader2,
  AlertCircle, Eye,
} from "lucide-react";
import type { BuilderEvent, GenerationStage } from "@/types/builderEvents";

/* ---------- reasoning ---------- */

export function extractReasoning(text: string): string | null {
  const m = text.match(
    /<(?:engineering_and_)?design_reasoning>([\s\S]*?)(?:<\/(?:engineering_and_)?design_reasoning>|$)/
  );
  return m && m[1]?.trim() ? m[1].trim() : null;
}

/** Turn free-form reasoning into short, scannable decision lines. */
export function toDecisions(reasoning: string): { label: string | null; text: string }[] {
  return reasoning
    .split(/\n+/)
    .map((l) => l.replace(/^[\s>*\-•\d.)#]+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l.length > 2)
    .map((line) => {
      const m = line.match(/^([A-Za-z][\w &/-]{1,28}):\s*(.+)$/);
      return m ? { label: m[1] ?? null, text: m[2] ?? "" } : { label: null, text: line };
    });
}

function useElapsed(from: number | null, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);
  if (!from) return 0;
  return Math.max(0, Math.round((now - from) / 1000));
}

function ReasoningBlock({
  reasoning, seconds, live,
}: { reasoning: string | null; seconds: number | null; live: boolean }) {
  const [open, setOpen] = useState(live);
  useEffect(() => { if (!live) setOpen(false); }, [live]);
  const decisions = useMemo(() => (reasoning ? toDecisions(reasoning) : []), [reasoning]);

  const title = live
    ? `Thinking${seconds ? ` · ${seconds}s` : "…"}`
    : seconds
      ? `Thought for ${seconds}s`
      : "Reasoning";

  return (
    <div className="agent-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="agent-row w-full text-left"
        aria-expanded={open}
      >
        <Brain className={`w-3.5 h-3.5 text-thought shrink-0 ${live ? "animate-pulse" : ""}`} />
        <span className={`text-[12.5px] font-medium ${live ? "agent-shimmer-text" : "text-st-ink-soft"}`}>
          {title}
        </span>
        {decisions.length > 0 && (
          <span className="text-[11px] text-st-ink-faint">· {decisions.length} decisions</span>
        )}
        <ChevronRight className={`w-3 h-3 ml-auto text-st-ink-faint transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && decisions.length > 0 && (
        <ol className="mt-1.5 ml-[7px] pl-4 border-l border-st-line space-y-1.5 max-h-64 overflow-y-auto">
          {decisions.map((d, i) => (
            <li
              key={i}
              className={`text-[12px] leading-relaxed text-st-ink-soft ${live && i === decisions.length - 1 ? "agent-typing" : ""}`}
            >
              {d.label && <span className="font-medium text-st-ink">{d.label} · </span>}
              {d.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ---------- file changes ---------- */

export interface FileChange { path: string; kind: "created" | "edited" }

function FileChanges({ changes, activePath }: { changes: FileChange[]; activePath?: string | null }) {
  const [open, setOpen] = useState(true);
  if (changes.length === 0) return null;
  const created = changes.filter((c) => c.kind === "created").length;
  const edited = changes.length - created;
  return (
    <div className="agent-block">
      <button type="button" onClick={() => setOpen((v) => !v)} className="agent-row w-full text-left" aria-expanded={open}>
        <FilePen className="w-3.5 h-3.5 text-storm shrink-0" />
        <span className="text-[12.5px] font-medium text-st-ink">
          {activePath ? "Writing code" : `Changed ${changes.length} file${changes.length === 1 ? "" : "s"}`}
        </span>
        <span className="text-[11px] text-st-ink-faint">
          {created > 0 && `${created} new`}{created > 0 && edited > 0 && " · "}{edited > 0 && `${edited} edited`}
        </span>
        <ChevronRight className={`w-3 h-3 ml-auto text-st-ink-faint transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ul className="mt-1 space-y-px">
          {changes.map((c) => {
            const active = c.path === activePath;
            const Icon = c.kind === "created" ? FilePlus2 : FilePen;
            const name = c.path.split("/").pop() ?? c.path;
            const dir = c.path.slice(0, c.path.length - name.length);
            return (
              <li key={c.path} className="agent-file file-creation-entry">
                {active
                  ? <Loader2 className="w-3 h-3 text-storm animate-spin shrink-0" />
                  : <Icon className="w-3 h-3 text-st-ink-faint shrink-0" />}
                <span className="truncate font-mono text-[11.5px]">
                  <span className="text-st-ink-faint">{dir}</span>
                  <span className={active ? "text-storm" : "text-st-ink"}>{name}</span>
                </span>
                <span className={`ml-auto text-[10px] uppercase tracking-wide ${c.kind === "created" ? "text-success" : "text-st-ink-faint"}`}>
                  {c.kind === "created" ? "new" : "edit"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ---------- runtime ---------- */

type StepState = "pending" | "active" | "done" | "error";

function RuntimeStep({ icon: Icon, label, state, detail }: {
  icon: typeof Package; label: string; state: StepState; detail?: string;
}) {
  return (
    <div className="agent-row">
      {state === "active" ? <Loader2 className="w-3.5 h-3.5 text-storm animate-spin shrink-0" />
        : state === "done" ? <Check className="w-3.5 h-3.5 text-success shrink-0" />
        : state === "error" ? <AlertCircle className="w-3.5 h-3.5 text-error shrink-0" />
        : <Icon className="w-3.5 h-3.5 text-st-ink-faint shrink-0" />}
      <span className={`text-[12.5px] ${state === "pending" ? "text-st-ink-faint" : state === "error" ? "text-error" : "text-st-ink"}`}>
        {label}
      </span>
      {detail && <span className="ml-auto text-[11px] font-mono text-st-ink-faint">{detail}</span>}
    </div>
  );
}

/* ---------- live activity (while generating) ---------- */

export function LiveAgentActivity({
  stage, events, streamingText,
}: { stage: GenerationStage; events: BuilderEvent[]; streamingText: string }) {
  const startedAt = events.find((e) => e.type === "thinking")?.timestamp ?? events[0]?.timestamp ?? null;
  const firstWrite = events.find((e) => e.type === "file_created" || e.type === "file_updated")?.timestamp ?? null;
  const thinkingLive = !firstWrite && (stage === "thinking" || stage === "planning");
  const thinkingSeconds = useElapsed(startedAt, thinkingLive);
  const thoughtFor = firstWrite && startedAt ? Math.max(1, Math.round((firstWrite - startedAt) / 1000)) : thinkingSeconds;

  const changes = useMemo<FileChange[]>(() => {
    const map = new Map<string, FileChange>();
    for (const e of events) {
      if (e.type === "file_created") map.set(e.filePath, { path: e.filePath, kind: map.get(e.filePath)?.kind ?? "created" });
      if (e.type === "file_updated") map.set(e.filePath, { path: e.filePath, kind: map.get(e.filePath)?.kind ?? "edited" });
    }
    return [...map.values()];
  }, [events]);
  const writing = stage === "writing" || stage === "repairing";
  const activePath = writing ? changes[changes.length - 1]?.path ?? null : null;

  const installStart = events.find((e) => e.type === "install_started")?.timestamp ?? null;
  const installEnd = events.find((e) => e.type === "install_finished");
  const installSecs = useElapsed(installStart, stage === "installing");
  const error = [...events].reverse().find((e) => e.type === "error");

  const order: GenerationStage[] = ["thinking", "planning", "writing", "installing", "starting", "ready"];
  const idx = order.indexOf(stage === "repairing" ? "writing" : stage === "clarifying" ? "planning" : stage);
  const stepState = (s: GenerationStage): StepState => {
    const i = order.indexOf(s);
    if (error && i === idx) return "error";
    return idx > i ? "done" : idx === i ? "active" : "pending";
  };

  return (
    <div className="space-y-1">
      <ReasoningBlock reasoning={extractReasoning(streamingText)} seconds={thoughtFor || null} live={thinkingLive} />
      {stage === "repairing" && (
        <div className="agent-row"><AlertCircle className="w-3.5 h-3.5 text-warning" /><span className="text-[12.5px] text-st-ink">Found an issue in its own output — fixing it</span></div>
      )}
      <FileChanges changes={changes} activePath={activePath} />
      {idx >= order.indexOf("writing") && (
        <div className="agent-block space-y-0.5">
          <RuntimeStep icon={Package} label={installEnd && !installEnd.success ? "Install failed" : "Install packages"}
            state={installEnd ? (installEnd.success ? "done" : "error") : stepState("installing")}
            detail={installStart ? `${installEnd ? Math.round((installEnd.timestamp - installStart) / 1000) : installSecs}s` : undefined} />
          <RuntimeStep icon={Play} label="Start app" state={stepState("starting")} />
          <RuntimeStep icon={Eye} label="Preview ready" state={stage === "ready" ? "done" : "pending"} />
        </div>
      )}
      {error && error.type === "error" && (
        <p className="text-[12px] text-error pl-6">{error.message}</p>
      )}
    </div>
  );
}

/* ---------- summary (finished assistant turn) ---------- */

export function AgentTurnSummary({ reasoning, files }: { reasoning: string | null; files: FileChange[] }) {
  if (!reasoning && files.length === 0) return null;
  return (
    <div className="space-y-1 mb-2">
      {reasoning && <ReasoningBlock reasoning={reasoning} seconds={null} live={false} />}
      <FileChanges changes={files} />
    </div>
  );
}
