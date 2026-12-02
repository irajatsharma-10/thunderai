/**
 * src/lib/preview/PreviewChannel.ts
 *
 * Broadcast channel implementation for cross-tab preview synchronization.
 *
 * Components:
 * - Types: Defines the `PreviewState` and `PreviewMessage` contracts.
 * - Host Hook: `usePreviewHost` initializes the channel in the IDE and broadcasts state updates or disconnection events.
 * - Client Hook: `usePreviewClient` initializes the channel in the detached preview tab, requesting initial state and listening for host updates.
 */
"use client";

import { useEffect, useRef } from "react";
import type { RuntimeStatus } from "@/hooks/useWebContainerRuntime";

export interface PreviewState {
  status: RuntimeStatus;
  previewUrl: string | null;
  error: string | null;
}

type PreviewMessage =
  | { type: "STATE_UPDATE"; state: PreviewState }
  | { type: "HOST_DISCONNECT" }
  | { type: "REQUEST_STATE" };

export function usePreviewHost(projectId: string | null, currentState: PreviewState) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const stateRef = useRef(currentState);
  useEffect(() => {
    stateRef.current = currentState;
  }, [currentState]);

  useEffect(() => {
    if (!projectId) return;
    const channel = new BroadcastChannel(`thunder-preview-${projectId}`);
    channelRef.current = channel;

    const handleMessage = (e: MessageEvent<PreviewMessage>) => {
      if (e.data.type === "REQUEST_STATE") {
        channel.postMessage({ type: "STATE_UPDATE", state: stateRef.current });
      }
    };

    channel.addEventListener("message", handleMessage);

    return () => {
      channel.postMessage({ type: "HOST_DISCONNECT" });
      channel.removeEventListener("message", handleMessage);
      channel.close();
      channelRef.current = null;
    };
  }, [projectId]);

  useEffect(() => {
    const state = {
      status: currentState.status,
      previewUrl: currentState.previewUrl,
      error: currentState.error
    };
    channelRef.current?.postMessage({ type: "STATE_UPDATE", state });
  }, [currentState.status, currentState.previewUrl, currentState.error]);
}

export function usePreviewClient(
  projectId: string | null,
  onStateUpdate: (state: PreviewState) => void,
  onHostDisconnect: () => void
) {
  const onStateRef = useRef(onStateUpdate);
  const onDisconnectRef = useRef(onHostDisconnect);
  useEffect(() => {
    onStateRef.current = onStateUpdate;
    onDisconnectRef.current = onHostDisconnect;
  }, [onStateUpdate, onHostDisconnect]);

  useEffect(() => {
    if (!projectId) return;
    const channel = new BroadcastChannel(`thunder-preview-${projectId}`);

    const handleMessage = (e: MessageEvent<PreviewMessage>) => {
      if (e.data.type === "STATE_UPDATE") {
        onStateRef.current(e.data.state);
      } else if (e.data.type === "HOST_DISCONNECT") {
        onDisconnectRef.current();
      }
    };

    channel.addEventListener("message", handleMessage);

    channel.postMessage({ type: "REQUEST_STATE" });

    return () => {
      channel.removeEventListener("message", handleMessage);
      channel.close();
    };
  }, [projectId]);
}
