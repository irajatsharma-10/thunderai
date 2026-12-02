import { createFileRoute } from "@tanstack/react-router";
import { Suspense, useState, useCallback } from "react";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import { usePreviewClient, type PreviewState } from "@/lib/preview/PreviewChannel";
import type { RuntimeStatus } from "@/hooks/useWebContainerRuntime";

export const Route = createFileRoute("/preview")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    id: typeof search.id === "string" ? search.id : "",
  }),
  head: () => ({
    meta: [
      { title: "Preview — Thunder AI" },
      { name: "description", content: "Live preview of your Thunder AI project." },
      { property: "og:title", content: "Preview — Thunder AI" },
      { property: "og:description", content: "Live preview of your Thunder AI project." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DetachedPreviewPage,
});

function DetachedPreviewContent() {
  const { id: projectId } = Route.useSearch();

  const [status, setStatus] = useState<RuntimeStatus>("idle");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [disconnected, setDisconnected] = useState(false);

  const handleStateUpdate = useCallback((state: PreviewState) => {
    setStatus(state.status);
    setPreviewUrl(state.previewUrl);
    setDisconnected(false);
  }, []);

  const handleHostDisconnect = useCallback(() => {
    setDisconnected(true);
  }, []);

  usePreviewClient(projectId, handleStateUpdate, handleHostDisconnect);

  if (!projectId) {
    return (
      <div className="h-screen flex items-center justify-center bg-bg-base text-text-secondary text-sm">
        Missing project ID. Open this page from the Thunder AI builder.
      </div>
    );
  }

  if (disconnected) {
    return (
      <div className="h-screen flex items-center justify-center bg-bg-base">
        <div className="text-center">
          <div className="w-10 h-10 rounded-xl bg-warning/10 border border-warning/20 flex items-center justify-center mx-auto mb-3">
            <svg className="w-5 h-5 text-warning" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="mb-1.5 text-sm font-semibold text-text-primary">IDE disconnected</p>
          <p className="text-xs text-text-secondary">The Thunder AI builder tab was closed or refreshed.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen">
      <PreviewFrame status={status} url={previewUrl} />
    </div>
  );
}

function DetachedPreviewPage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen flex items-center justify-center bg-bg-base">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-text-tertiary/20 border-t-accent" />
        </div>
      }
    >
      <DetachedPreviewContent />
    </Suspense>
  );
}
