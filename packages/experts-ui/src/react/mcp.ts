'use client';

import { useCallback, useEffect, useState } from 'react';
import type { McpView } from '../shared/mcp.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import type { ReadStatus } from './data.js';

export type UseMcp = {
  status: ReadStatus;
  /** The Expert's MCP server; `null` when the Expert serves none, or until read. */
  mcp: McpView | null;
  error: ExpertsError | null;
  /** Disconnects one of the person's clients and reads the list again. */
  disconnect: (clientId: string) => Promise<boolean>;
  /** The client being disconnected. */
  disconnecting: string | null;
  disconnectError: ExpertsError | null;
};

type Read = { actorId: string; status: ReadStatus; mcp: McpView | null; error: ExpertsError | null };

/** The Expert's MCP server as the signed-in person reaches it, and the clients they connected. */
export const useMcp = (): UseMcp => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [disconnectError, setDisconnectError] = useState<ExpertsError | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<{ mcp: McpView | null }>({ basePath, path: 'mcp', method: 'GET' }).then(
      (result) => {
        if (!live) return;
        setRead(
          result.ok
            ? { actorId, status: 'ready', mcp: result.data.mcp, error: null }
            : { actorId, status: 'unavailable', mcp: null, error: result.error },
        );
      },
    );
    return () => {
      live = false;
    };
  }, [actorId, basePath, version]);

  const disconnect = useCallback(
    async (clientId: string) => {
      setDisconnecting(clientId);
      setDisconnectError(null);
      const result = await callExperts<void>({
        basePath,
        path: `mcp/clients/${encodeURIComponent(clientId)}/disconnect`,
        method: 'POST',
      });
      setDisconnecting(null);
      if (!result.ok) {
        setDisconnectError(result.error);
        return false;
      }
      setVersion((current) => current + 1);
      return true;
    },
    [basePath],
  );

  const current = read && read.actorId === actorId ? read : null;
  return {
    status: current?.status ?? 'loading',
    mcp: current?.mcp ?? null,
    error: current?.error ?? null,
    disconnect,
    disconnecting,
    disconnectError,
  };
};
