import type { FileSystemTree } from "@webcontainer/api";
import type { InstallTelemetry } from "@/lib/webcontainer/installDiagnostics";

export interface BuilderRuntime {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  createDirectory(path: string): Promise<void>;
  runShell(command: string): Promise<void>;
  scheduleInstall(): Promise<void>;
  retryInstall?: () => Promise<void>;
  rollbackDependencies?: () => Promise<void>;
  mount(files: FileSystemTree): Promise<void>;
  status: string;
  error?: string | null;
  installTelemetry?: InstallTelemetry;
}