'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CaseSummary, CaseView, PlaybookView } from '../shared/cases.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';

export type ReadStatus = 'loading' | 'ready' | 'unavailable';

type Read<T> = { key: string | null; status: ReadStatus; data: T | null; error: ExpertsError | null };

// One GET per key; a key read for another actor or path is never shown.
const useRead = <T>(path: string | null): Omit<Read<T>, 'key'> => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const key = actorId && path ? `${actorId} ${path}` : null;
  const [read, setRead] = useState<Read<T>>({ key: null, status: 'loading', data: null, error: null });

  useEffect(() => {
    if (!key || !path) return;
    let live = true;
    void callExperts<T>({ basePath, path, method: 'GET' }).then((result) => {
      if (!live) return;
      setRead(
        result.ok
          ? { key, status: 'ready', data: result.data, error: null }
          : { key, status: 'unavailable', data: null, error: result.error },
      );
    });
    return () => {
      live = false;
    };
  }, [basePath, key, path]);

  return read.key === key && key
    ? { status: read.status, data: read.data, error: read.error }
    : { status: 'loading', data: null, error: null };
};

export type UsePlaybooks = { status: ReadStatus; playbooks: PlaybookView[]; error: ExpertsError | null };

/** The Expert's playbooks, its entry playbook first. */
export const usePlaybooks = (): UsePlaybooks => {
  const read = useRead<{ playbooks: PlaybookView[] }>('data/playbooks');
  return { status: read.status, playbooks: read.data?.playbooks ?? [], error: read.error };
};

export type UseCases = {
  status: ReadStatus;
  cases: CaseSummary[];
  hasMore: boolean;
  pending: boolean;
  error: ExpertsError | null;
  loadMore: () => Promise<void>;
};

type CasesPage = { cases: CaseSummary[]; next_cursor: string | null };

/** The person's cases in one of the Expert's playbooks, newest first. */
export const useCases = (playbookId: string): UseCases => {
  const { basePath } = useExperts();
  const path = `data/playbooks/${encodeURIComponent(playbookId)}/cases`;
  const first = useRead<CasesPage>(path);
  const [more, setMore] = useState<{ path: string; cases: CaseSummary[]; cursor: string | null } | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const extra = more?.path === path ? more : null;
  const cursor = extra ? extra.cursor : (first.data?.next_cursor ?? null);

  const loadMore = useCallback(async () => {
    if (!cursor || pending) return;
    setPending(true);
    const page = await callExperts<CasesPage>({
      basePath,
      path: `${path}?cursor=${encodeURIComponent(cursor)}`,
      method: 'GET',
    });
    setPending(false);
    if (!page.ok) return;
    setMore((current) => ({
      path,
      cases: [...(current?.path === path ? current.cases : []), ...page.data.cases],
      cursor: page.data.next_cursor,
    }));
  }, [basePath, cursor, path, pending]);

  return {
    status: first.status,
    cases: [...(first.data?.cases ?? []), ...(extra?.cases ?? [])],
    hasMore: cursor !== null,
    pending,
    error: first.error,
    loadMore,
  };
};

export type UseCase = { status: ReadStatus; case: CaseView | null; error: ExpertsError | null };

/** One of the person's cases, laid out by its playbook version. */
export const useCase = (args: { playbookId: string; caseId: string }): UseCase => {
  const read = useRead<{ case: CaseView }>(
    `data/playbooks/${encodeURIComponent(args.playbookId)}/cases/${encodeURIComponent(args.caseId)}`,
  );
  return { status: read.status, case: read.data?.case ?? null, error: read.error };
};

export type UseOpenCase = {
  /**
   * Opens the person's case on `subject`, or the one they have, and shows it.
   * A playbook with one case per person takes no subject.
   */
  open: (args: { playbookId: string; subject?: string }) => Promise<boolean>;
  pending: boolean;
  error: ExpertsError | null;
};

export const useOpenCase = (): UseOpenCase => {
  const { basePath, openData } = useExperts();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExpertsError | null>(null);

  const open = useCallback(
    async (args: { playbookId: string; subject?: string }) => {
      setPending(true);
      setError(null);
      const opened = await callExperts<{ case: CaseSummary }>({
        basePath,
        path: `data/playbooks/${encodeURIComponent(args.playbookId)}/cases`,
        method: 'POST',
        body: args.subject === undefined ? {} : { subject: args.subject.trim() },
      });
      setPending(false);
      if (!opened.ok) {
        setError(opened.error);
        return false;
      }
      openData({ playbookId: args.playbookId, caseId: opened.data.case.id });
      return true;
    },
    [basePath, openData],
  );

  return { open, pending, error };
};
