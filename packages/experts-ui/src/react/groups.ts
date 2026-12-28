'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GroupMembersView,
  GroupMemberView,
  GroupRole,
  GroupsView,
  GroupView,
} from '../shared/groups.js';
import { callExperts, type ApiResult, type ExpertsError } from './api.js';
import type { ReadStatus } from './data.js';
import { useExperts } from './ExpertsProvider.js';

export type UseGroups = {
  status: ReadStatus;
  /** Whether the handler serves groups; `false` until read and when it does not. */
  enabled: boolean;
  /** The groups the person is in. */
  groups: GroupView[];
  /** The group they act in; `null` when they act on their own. */
  active: GroupView | null;
  /** Acts in a group, or on the person's own with `null`. */
  select: (groupId: string | null) => Promise<boolean>;
  /** A selection is on its way. */
  pending: boolean;
  error: ExpertsError | null;
  /** Why the last selection failed. */
  selectError: ExpertsError | null;
};

type Read = { actorId: string; view: GroupsView | null; error: ExpertsError | null };

/** Reads the session again after its group changed, leaving what was open in the previous one. */
const useContextChanged = () => {
  const { auth, page, sessionId, selectSession, openData } = useExperts();
  const { reload } = auth;
  return useCallback(async () => {
    if (page.kind === 'chat' && sessionId) selectSession(null);
    if (page.kind === 'data' && page.caseId) openData(null);
    await reload();
  }, [openData, page, reload, selectSession, sessionId]);
};

/** The groups the signed-in person is in, and the one they act in. */
export const useGroups = (): UseGroups => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const active = auth.actor?.group ?? null;
  const activeId = active?.id ?? null;
  const [read, setRead] = useState<Read | null>(null);
  const [pending, setPending] = useState(false);
  const [selectError, setSelectError] = useState<ExpertsError | null>(null);
  const contextChanged = useContextChanged();
  const changed = useRef(contextChanged);
  useEffect(() => {
    changed.current = contextChanged;
  });

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<GroupsView>({ basePath, path: 'groups', method: 'GET' }).then((result) => {
      if (!live) return;
      // The handler serves no `groups` route when the app has them off.
      const off = !result.ok && result.error.status === 404;
      setRead({
        actorId,
        view: result.ok ? result.data : null,
        error: result.ok || off ? null : result.error,
      });
      // Taken out of the group they were in: the handler left it.
      if (result.ok && activeId && !result.data.active_id) void changed.current();
    });
    return () => {
      live = false;
    };
  }, [actorId, activeId, basePath]);

  const select = useCallback(
    async (groupId: string | null) => {
      setPending(true);
      setSelectError(null);
      const result = await callExperts<unknown>({
        basePath,
        path: 'groups/select',
        method: 'POST',
        body: { group_id: groupId },
      });
      if (result.ok) await contextChanged();
      else setSelectError(result.error);
      setPending(false);
      return result.ok;
    },
    [basePath, contextChanged],
  );

  const current = read && read.actorId === actorId ? read : null;
  return {
    status: !current ? 'loading' : current.error ? 'unavailable' : 'ready',
    enabled: current?.view != null,
    groups: current?.view?.groups ?? [],
    active,
    select,
    pending,
    error: current?.error ?? null,
    selectError,
  };
};

export type GroupMemberError = {
  action: 'add' | 'role' | 'remove' | 'leave';
  error: ExpertsError;
};

export type UseGroupMembers = {
  status: ReadStatus;
  /** The group the person acts in; `null` when they act on their own. */
  group: GroupView | null;
  /** The person's own role, which says whether they may write; the handler checks it again. */
  role: GroupRole | null;
  members: GroupMemberView[];
  hasMore: boolean;
  loadMore: () => Promise<void>;
  /**
   * Adds the person who signs in with `email`. `notified` says whether the app
   * sent them its notice; `null` when they could not be added.
   */
  add: (args: { email: string; role: GroupRole }) => Promise<{ notified: boolean } | null>;
  setRole: (actorId: string, role: GroupRole) => Promise<boolean>;
  remove: (actorId: string) => Promise<boolean>;
  /** Takes the person out of the group, who then acts on their own. */
  leave: () => Promise<boolean>;
  /** The action running: `add`, `leave`, or the actor whose role or membership is changing. */
  pending: string | null;
  error: ExpertsError | null;
  /** Which action failed last, and why. */
  actionError: GroupMemberError | null;
};

type ReadMembers = { groupId: string; view: GroupMembersView | null; error: ExpertsError | null };

/** The members of the group the person acts in. */
export const useGroupMembers = (): UseGroupMembers => {
  const { basePath, auth } = useExperts();
  const group = auth.status === 'signed-in' ? (auth.actor?.group ?? null) : null;
  const groupId = group?.id ?? null;
  const [read, setRead] = useState<ReadMembers | null>(null);
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<(GroupMemberError & { groupId: string | null }) | null>(
    null,
  );
  const contextChanged = useContextChanged();
  const path = groupId ? `groups/${encodeURIComponent(groupId)}` : null;

  useEffect(() => {
    if (!groupId || !path) return;
    let live = true;
    void callExperts<GroupMembersView>({ basePath, path: `${path}/members`, method: 'GET' }).then(
      (result) => {
        if (!live) return;
        setRead({
          groupId,
          view: result.ok ? result.data : null,
          error: result.ok ? null : result.error,
        });
      },
    );
    return () => {
      live = false;
    };
  }, [basePath, groupId, path, version]);

  const current = read && read.groupId === groupId ? read : null;
  const view = current?.view ?? null;
  const cursor = view?.next_cursor ?? null;

  const loadMore = useCallback(async () => {
    if (!path || !cursor) return;
    const result = await callExperts<GroupMembersView>({
      basePath,
      path: `${path}/members?cursor=${encodeURIComponent(cursor)}`,
      method: 'GET',
    });
    setRead((held) => {
      // Read again meanwhile, so this page follows nothing on screen.
      if (held?.view?.next_cursor !== cursor) return held;
      if (!result.ok) return { ...held, error: result.error };
      const members = [...held.view.members, ...result.data.members];
      return { ...held, error: null, view: { ...result.data, members } };
    });
  }, [basePath, cursor, path]);

  const act = useCallback(
    async <T,>(
      action: GroupMemberError['action'],
      target: string,
      send: { path: string; method: 'POST' | 'PATCH'; body?: unknown },
    ): Promise<ApiResult<T>> => {
      setPending(target);
      setFailure(null);
      const result = await callExperts<T>({ basePath, ...send });
      setPending(null);
      if (!result.ok) setFailure({ action, error: result.error, groupId });
      return result;
    },
    [basePath, groupId],
  );
  const again = useCallback(() => setVersion((count) => count + 1), []);

  const add = useCallback<UseGroupMembers['add']>(
    async (member) => {
      if (!path) return null;
      const result = await act<{ notified: boolean }>('add', 'add', {
        path: `${path}/members`,
        method: 'POST',
        body: member,
      });
      if (!result.ok) return null;
      again();
      return { notified: result.data.notified };
    },
    [act, again, path],
  );

  const setRole = useCallback<UseGroupMembers['setRole']>(
    async (actorId, role) => {
      if (!path) return false;
      const result = await act('role', actorId, {
        path: `${path}/members/${encodeURIComponent(actorId)}`,
        method: 'PATCH',
        body: { role },
      });
      if (result.ok) again();
      return result.ok;
    },
    [act, again, path],
  );

  const remove = useCallback<UseGroupMembers['remove']>(
    async (actorId) => {
      if (!path) return false;
      const result = await act('remove', actorId, {
        path: `${path}/members/${encodeURIComponent(actorId)}/remove`,
        method: 'POST',
      });
      if (result.ok) again();
      return result.ok;
    },
    [act, again, path],
  );

  const leave = useCallback(async () => {
    if (!path) return false;
    const result = await act('leave', 'leave', { path: `${path}/leave`, method: 'POST' });
    if (result.ok) await contextChanged();
    return result.ok;
  }, [act, contextChanged, path]);

  return {
    status: !groupId ? 'ready' : !current ? 'loading' : view ? 'ready' : 'unavailable',
    group: view?.group ?? group,
    role: view?.role ?? null,
    members: view?.members ?? [],
    hasMore: cursor !== null,
    loadMore,
    add,
    setRole,
    remove,
    leave,
    pending,
    error: current?.error ?? null,
    // What failed in another group says nothing about this one.
    actionError: failure && failure.groupId === groupId ? failure : null,
  };
};
