// ─── Builder Event Model ───────────────────────────────────────────────────
// A discriminated union representing every significant event during generation.
// The UI renders these as a timeline rather than checking scattered booleans.

export type BuilderEvent =
  | { type: "thinking";            timestamp: number }
  | { type: "planning";            timestamp: number }
  | { type: "file_created";        timestamp: number; filePath: string }
  | { type: "file_updated";        timestamp: number; filePath: string }
  | { type: "shell_action";        timestamp: number; command: string }
  | { type: "dependency_detected"; timestamp: number }
  | { type: "install_started";     timestamp: number }
  | { type: "install_finished";    timestamp: number; success: boolean }
  | { type: "server_started";      timestamp: number }
  | { type: "generation_complete"; timestamp: number; fileCount: number }
  | { type: "error";               timestamp: number; message: string };

export type GenerationStage =
  | "idle"
  | "thinking"
  | "planning"
  | "clarifying"
  | "writing"
  | "repairing"
  | "installing"
  | "starting"
  | "ready";
