'use client';

import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceView, WorkspacesView } from '../shared/workspaces.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import type { ReadStatus } from './data.js';

export type UseWorkspaces = {
  status: ReadStatus;
  /** Whether the handler serves workspaces; `false` until read and when it does not. */
  enabled: boolean;
  /** The person's own actor first, then the workspaces they created. */
  workspaces: WorkspaceView[];
  /** The workspace every route acts for. */
  active: WorkspaceView | null;
  /** How many workspaces the person may hold, their own included. */
  max: number;
  error: ExpertsError | null;
  /** Creates a workspace; `null` when it could not. Selecting it is `select`'s. */
  create: (name: string) => Promise<WorkspaceView | null>;
  rename: (workspaceId: string, name: string) => Promise<boolean>;
  /** Makes `workspaceId` the active workspace; the session's actor follows. */
  select: (workspaceId: string) => Promise<boolean>;
  /** The action running: `create`, or the workspace being renamed or selected. */
  pending: string | null;
  /** Which action failed last, and why. */
  actionError: WorkspaceActionError | null;
};

export type WorkspaceActionError = {
  action: 'create' | 'rename' | 'select';
  error: ExpertsError;
};

type Read = {
  personKey: string;
  status: ReadStatus;
  enabled: boolean;
  view: WorkspacesView | null;
  error: ExpertsError | null;
};

/** The workspaces of the signed-in person: one actor each, one active at a time. */
export const useWorkspaces = (): UseWorkspaces => {
  const { basePath, auth, page, sessionId, selectSession, openData } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<WorkspaceActionError | null>(null);
  const key = actorId ? `${actorId}:${version}` : null;

  useEffect(() => {
    if (!actorId || !key) return;
    let live = true;
    void callExperts<WorkspacesView>({ basePath, path: 'workspaces', method: 'GET' }).then(
      (result) => {
        if (!live) return;
        // The handler serves no `workspaces` route when the app has them off.
        if (!result.ok && result.error.status === 404) {
          setRead({ personKey: key, status: 'ready', enabled: false, view: null, error: null });
          return;
        }
        setRead(
          result.ok
            ? { personKey: key, status: 'ready', enabled: true, view: result.data, error: null }
            : { personKey: key, status: 'unavailable', enabled: false, view: null, error: result.error },
        );
      },
    );
    return () => {
      live = false;
    };
  }, [actorId, basePath, key]);

  const create = useCallback(
    async (name: string) => {
      setPending('create');
      setActionError(null);
      const result = await callExperts<{ workspace: WorkspaceView }>({
        basePath,
        path: 'workspaces',
        method: 'POST',
        body: { name },
      });
      setPending(null);
      if (!result.ok) {
        setActionError({ action: 'create', error: result.error });
        return null;
      }
      setVersion((current) => current + 1);
      return result.data.workspace;
    },
    [basePath],
  );

  const rename = useCallback(
    async (workspaceId: string, name: string) => {
      setPending(workspaceId);
      setActionError(null);
      const result = await callExperts<{ workspace: WorkspaceView }>({
        basePath,
        path: `workspaces/${encodeURIComponent(workspaceId)}`,
        method: 'PATCH',
        body: { name },
      });
      setPending(null);
      if (!result.ok) {
        setActionError({ action: 'rename', error: result.error });
        return false;
      }
      setVersion((current) => current + 1);
      return true;
    },
    [basePath],
  );

  const { reload } = auth;
  const select = useCallback(
    async (workspaceId: string) => {
      setPending(workspaceId);
      setActionError(null);
      const result = await callExperts<{ actor: unknown }>({
        basePath,
        path: `workspaces/${encodeURIComponent(workspaceId)}/select`,
        method: 'POST',
      });
      if (!result.ok) {
        setPending(null);
        setActionError({ action: 'select', error: result.error });
        return false;
      }
      // An open session or case is the previous workspace's.
      if (page.kind === 'chat' && sessionId) selectSession(null);
      if (page.kind === 'data' && page.caseId) openData(null);
      await reload();
      setPending(null);
      return true;
    },
    [basePath, openData, page, reload, selectSession, sessionId],
  );

  // While the list is read again after a change, the same person's previous one stays shown.
  const current =
    read &&
    (read.personKey === key || read.view?.workspaces.some((item) => item.id === actorId))
      ? read
      : null;
  const view = current?.view ?? null;
  const workspaces = view?.workspaces ?? [];
  return {
    status: current && current.personKey === key ? current.status : 'loading',
    enabled: current?.enabled ?? false,
    workspaces,
    active: workspaces.find((item) => item.id === view?.active_id) ?? null,
    max: view?.max ?? 0,
    error: current?.error ?? null,
    create,
    rename,
    select,
    pending,
    actionError,
  };
};
