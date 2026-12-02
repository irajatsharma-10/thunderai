/**
 * Singleton boot for the in-browser WebContainer runtime.
 * - Boots as early as possible (on first import in the browser) so the
 *   container is warm before the AI finishes its first response.
 * - Surfaces boot failures instead of hanging on "Booting" forever.
 *   The most common failure is a page that is not cross-origin isolated
 *   (for example when the app is embedded inside another site's iframe).
 */
import { useEffect, useState } from "react";
import type { WebContainer } from "@webcontainer/api";

let webcontainerInstance: WebContainer | undefined;
let bootPromise: Promise<WebContainer> | undefined;
let bootError: string | undefined;

export const ISOLATION_ERROR =
  "The live preview needs its own browser tab. Open this page in a new tab to run your app.";

export function startWebContainerBoot(): Promise<WebContainer> | undefined {
  if (typeof window === "undefined") return undefined;
  if (webcontainerInstance) return Promise.resolve(webcontainerInstance);
  if (bootPromise) return bootPromise;
  if (!window.crossOriginIsolated) {
    bootError = ISOLATION_ERROR;
    return undefined;
  }
  bootError = undefined;
  bootPromise = import("@webcontainer/api")
    .then(({ WebContainer }) => WebContainer.boot({ coep: "credentialless", workdirName: "project" }))
    .then((instance) => {
      webcontainerInstance = instance;
      return instance;
    })
    .catch((error: unknown) => {
      bootPromise = undefined;
      bootError = error instanceof Error ? error.message : String(error);
      throw error;
    });
  return bootPromise;
}

export function useWebContainerBoot() {
  const [webcontainer, setWebcontainer] = useState<WebContainer | undefined>(webcontainerInstance);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const promise = startWebContainerBoot();
    if (!promise) {
      setError(bootError);
      return;
    }
    promise
      .then((instance) => {
        if (!cancelled) setWebcontainer(instance);
      })
      .catch(() => {
        if (!cancelled) setError(bootError ?? "The preview engine failed to start.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { webcontainer, error };
}
