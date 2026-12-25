'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CaseSummary,
  CaseView,
  InputWrite,
  PlaybookView,
  SessionCaseTarget,
} from '../shared/cases.js';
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

export type UseCase = {
  status: ReadStatus;
  case: CaseView | null;
  error: ExpertsError | null;
  /** A write or confirmation is on its way. */
  pending: boolean;
  /** Why the last write or confirmation was refused; cleared by the next. */
  actionError: ExpertsError | null;
  /** Reads the case again. */
  refresh: () => Promise<void>;
  /** Writes answers on the revisions read; a conflict reads the case again. `null` once written. */
  write: (inputs: InputWrite[]) => Promise<ExpertsError | null>;
  /** Approves or rejects a decision node by answering the pending decision read. `null` once done. */
  confirm: (args: {
    nodeId: string;
    decision: 'approve' | 'reject';
    reason?: string;
  }) => Promise<ExpertsError | null>;
};

type CaseState = {
  key: string | null;
  status: ReadStatus;
  case: CaseView | null;
  error: ExpertsError | null;
};

const POLL_MS = 2000;
// After a minute the node is a slow one, such as an agent writing a document.
const FAST_POLLS = 30;
const SLOW_POLL_MS = 10_000;
const WORKING = new Set(['running', 'waiting']);

// naturali starts a ready executor, and opens the decision a ready decision
// node is answered through, a moment after the write that made them ready.
const isWorking = (node: CaseView['nodes'][number]) =>
  WORKING.has(node.state) ||
  (node.state === 'ready' &&
    (node.kind === 'execute' || (node.kind === 'decision' && !node.decision_id)));

/**
 * One of the person's cases, laid out by its playbook version; `null` reads
 * none. It is read again while a node is working, so a result shows once it is
 * ready.
 */
export const useCase = (args: { playbookId: string; caseId: string } | null): UseCase => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const path = args
    ? `data/playbooks/${encodeURIComponent(args.playbookId)}/cases/${encodeURIComponent(args.caseId)}`
    : null;
  const key = actorId && path ? `${actorId} ${path}` : null;
  const [state, setState] = useState<CaseState>({ key: null, status: 'loading', case: null, error: null });
  const [writing, setWriting] = useState(0);
  // Writes go one at a time; a read that overlaps one could miss it, and is dropped.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const writes = useRef({ started: 0, ended: 0 });
  // Kept by key, so another case or actor never shows this one's refusal or count.
  const [refused, setRefused] = useState<{ key: string; error: ExpertsError } | null>(null);
  const [polled, setPolled] = useState<{ key: string; count: number } | null>(null);
  const polls = polled && polled.key === key ? polled.count : 0;
  const live = useRef(key);
  useEffect(() => {
    live.current = key;
  });
  const actionError = refused && refused.key === key ? refused.error : null;

  const load = useCallback(
    async (at: string, written?: true) => {
      if (!path) return;
      const { started, ended } = writes.current;
      const result = await callExperts<{ case: CaseView }>({ basePath, path, method: 'GET' });
      if (live.current !== at) return;
      const overlaps = started !== ended || writes.current.started !== started;
      if (!written && overlaps) return;
      setState((current) => {
        if (result.ok) return { key: at, status: 'ready', case: result.data.case, error: null };
        // A failed re-read keeps the case already shown.
        return current.key === at && current.case
          ? current
          : { key: at, status: 'unavailable', case: null, error: result.error };
      });
    },
    [basePath, path],
  );

  useEffect(() => {
    if (key) void load(key);
  }, [key, load]);

  const shown = state.key === key && key ? state : null;
  const working = !!shown?.case?.nodes.some(isWorking);
  useEffect(() => {
    if (!key || !working) return;
    const timer = setTimeout(() => {
      setPolled({ key, count: polls + 1 });
      void load(key);
    }, polls < FAST_POLLS ? POLL_MS : SLOW_POLL_MS);
    return () => clearTimeout(timer);
  }, [key, load, polls, working, shown?.case]);

  const act = useCallback(
    async (target: string, body: unknown): Promise<ExpertsError | null> => {
      if (!key) return { status: 0, code: 'UNAUTHENTICATED', message: 'Sign in first.' };
      const run = async () => {
        setRefused(null);
        const result = await callExperts<{ case: CaseView }>({
          basePath,
          path: `${path}/${target}`,
          method: 'POST',
          body,
        });
        if (result.ok) {
          if (live.current === key) {
            setState({ key, status: 'ready', case: result.data.case, error: null });
            setPolled(null);
          }
          return null;
        }
        setRefused({ key, error: result.error });
        if (result.error.code === 'PLAYBOOK_INPUT_CONFLICT') await load(key, true);
        return result.error;
      };
      writes.current.started += 1;
      setWriting((count) => count + 1);
      const done = queue.current.then(run).finally(() => {
        writes.current.ended += 1;
        setWriting((count) => count - 1);
      });
      queue.current = done.catch(() => undefined);
      return done;
    },
    [basePath, key, load, path],
  );

  const refresh = useCallback(async () => {
    if (key) await load(key);
  }, [key, load]);

  const write = useCallback((inputs: InputWrite[]) => act('inputs', { inputs }), [act]);

  const confirm = useCallback(
    (target: { nodeId: string; decision: 'approve' | 'reject'; reason?: string }) => {
      const node = shown?.case?.nodes.find((item) => item.id === target.nodeId);
      return act(`nodes/${encodeURIComponent(target.nodeId)}/confirmation`, {
        decision: target.decision,
        ...(target.reason ? { reason: target.reason } : {}),
        decision_id: node?.decision_id ?? null,
      });
    },
    [act, shown?.case],
  );

  return {
    status: shown ? shown.status : 'loading',
    case: shown?.case ?? null,
    error: shown?.error ?? null,
    pending: writing > 0,
    actionError,
    refresh,
    write,
    confirm,
  };
};

export type UseSessionCase = UseCase & {
  /** The playbook the Expert is working on; `null` while there is none. */
  playbook: PlaybookView | null;
};

const TURN_POLL_MS = 3000;

/**
 * The case the open conversation is working on, and its playbook: read again
 * while the Expert answers and when the answer ends, so it follows the Expert
 * into another playbook. `ready` with no `case` is a conversation without one.
 */
export const useSessionCase = (): UseSessionCase => {
  const { basePath, auth, sessionId, turns, turnRunning } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const key = actorId && sessionId ? `${actorId} ${sessionId}` : null;
  const [found, setFound] = useState<{
    key: string;
    target: SessionCaseTarget | null;
    error: ExpertsError | null;
  } | null>(null);
  const shown = found && found.key === key ? found : null;
  const playbookId = shown?.target?.playbook_id ?? null;
  const caseId = shown?.target?.case_id ?? null;
  const playbooks = usePlaybooks();
  const read = useCase(playbookId && caseId ? { playbookId, caseId } : null);

  const current = useRef({ caseId, refresh: read.refresh });
  useEffect(() => {
    current.current = { caseId, refresh: read.refresh };
  });

  useEffect(() => {
    if (!key || !sessionId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const locate = async () => {
      const result = await callExperts<{ case: SessionCaseTarget | null }>({
        basePath,
        path: `chat/sessions/${encodeURIComponent(sessionId)}/case`,
        method: 'GET',
      });
      if (!live) return;
      if (result.ok) {
        const target = result.data.case;
        // Another case is read by `useCase` itself.
        if (target && target.case_id === current.current.caseId) void current.current.refresh();
        setFound({ key, target, error: null });
      } else {
        // A failed re-read keeps the case already shown.
        setFound((last) =>
          last?.key === key && last.target ? last : { key, target: null, error: result.error },
        );
      }
      if (turnRunning) timer = setTimeout(() => void locate(), TURN_POLL_MS);
    };
    void locate();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [basePath, key, sessionId, turnRunning, turns]);

  const playbook = playbooks.playbooks.find((item) => item.id === playbookId) ?? null;
  if (caseId) return { ...read, playbook };
  const error = shown?.error ?? null;
  const status = error ? 'unavailable' : key && !shown ? 'loading' : 'ready';
  return { ...read, status, case: null, error, playbook: null };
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
