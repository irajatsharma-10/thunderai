/**
 * src/lib/webcontainer/ProcessManager.ts
 *
 * Utilities for managing WebContainer process execution and timeouts.
 *
 * Components:
 * - Output Capture: `captureOutput` pipes a process stream into a string buffer capped at `MAX_LOG_LENGTH`.
 * - Wait Logic: `waitForExit` races the process exit against a timeout, automatically killing and extracting logs if it hangs.
 * - Timeout Wrapper: `withTimeout` provides a generic timeout mechanism for promises.
 */

import type { WebContainerProcess } from "@webcontainer/api";

export const MAX_LOG_LENGTH = 2_000;

export function captureOutput(process: WebContainerProcess) {
  let output = "";

  const done = process.output.pipeTo(
    new WritableStream<string>({
      write(chunk) {
        output = `${output}${chunk}`.slice(-MAX_LOG_LENGTH);
      },
    })
  );

  return {
    done,
    output: () => output.trim(),
  };
}

export async function waitForExit(
  process: WebContainerProcess,
  timeoutMs: number,
  label: string,
  output: () => string
): Promise<number> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      process.kill();
      const logs = output();
      reject(
        new Error(
          `${label} timed out after ${Math.round(timeoutMs / 1000)} seconds.${
            logs ? `\n\nLast output:\n${logs}` : ""
          }`
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([process.exit, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
  createError: () => Error
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      onTimeout();
      reject(createError());
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timeoutId);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeoutId);
        reject(error);
      }
    );
  });
}
