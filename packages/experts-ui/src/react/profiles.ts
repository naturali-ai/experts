'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ProfileView, ProfilesView } from '../shared/profiles.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import type { ReadStatus } from './data.js';

export type UseProfiles = {
  status: ReadStatus;
  /** Whether the handler serves profiles; `false` until read and when it does not. */
  enabled: boolean;
  /** The person's own actor first, then the profiles they created. */
  profiles: ProfileView[];
  /** The profile every route acts for. */
  active: ProfileView | null;
  /** How many profiles the person may hold, their own included. */
  max: number;
  error: ExpertsError | null;
  /** Creates a profile; `null` when it could not. Selecting it is `select`'s. */
  create: (name: string) => Promise<ProfileView | null>;
  rename: (profileId: string, name: string) => Promise<boolean>;
  /** Makes `profileId` the active profile; the session's actor follows. */
  select: (profileId: string) => Promise<boolean>;
  /** The action running: `create`, or the profile being renamed or selected. */
  pending: string | null;
  /** Which action failed last, and why. */
  actionError: ProfileActionError | null;
};

export type ProfileActionError = {
  action: 'create' | 'rename' | 'select';
  error: ExpertsError;
};

type Read = {
  personKey: string;
  status: ReadStatus;
  enabled: boolean;
  view: ProfilesView | null;
  error: ExpertsError | null;
};

/** The profiles of the signed-in person: one actor each, one active at a time. */
export const useProfiles = (): UseProfiles => {
  const { basePath, auth, page, sessionId, selectSession, openData } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ProfileActionError | null>(null);
  const key = actorId ? `${actorId}:${version}` : null;

  useEffect(() => {
    if (!actorId || !key) return;
    let live = true;
    void callExperts<ProfilesView>({ basePath, path: 'profiles', method: 'GET' }).then(
      (result) => {
        if (!live) return;
        // The handler serves no `profiles` route when the app has them off.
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
      const result = await callExperts<{ profile: ProfileView }>({
        basePath,
        path: 'profiles',
        method: 'POST',
        body: { name },
      });
      setPending(null);
      if (!result.ok) {
        setActionError({ action: 'create', error: result.error });
        return null;
      }
      setVersion((current) => current + 1);
      return result.data.profile;
    },
    [basePath],
  );

  const rename = useCallback(
    async (profileId: string, name: string) => {
      setPending(profileId);
      setActionError(null);
      const result = await callExperts<{ profile: ProfileView }>({
        basePath,
        path: `profiles/${encodeURIComponent(profileId)}`,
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
    async (profileId: string) => {
      setPending(profileId);
      setActionError(null);
      const result = await callExperts<{ actor: unknown }>({
        basePath,
        path: `profiles/${encodeURIComponent(profileId)}/select`,
        method: 'POST',
      });
      if (!result.ok) {
        setPending(null);
        setActionError({ action: 'select', error: result.error });
        return false;
      }
      // An open session or case is the previous profile's.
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
    (read.personKey === key || read.view?.profiles.some((item) => item.id === actorId))
      ? read
      : null;
  const view = current?.view ?? null;
  const profiles = view?.profiles ?? [];
  return {
    status: current && current.personKey === key ? current.status : 'loading',
    enabled: current?.enabled ?? false,
    profiles,
    active: profiles.find((item) => item.id === view?.active_id) ?? null,
    max: view?.max ?? 0,
    error: current?.error ?? null,
    create,
    rename,
    select,
    pending,
    actionError,
  };
};
