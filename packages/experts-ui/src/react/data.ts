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
import { contextIdOf } from './context.js';

export type ReadStatus = 'loading' | 'ready' | 'unavailable';

type Read<T> = { key: string | null; status: ReadStatus; data: T | null; error: ExpertsError | null };

// One GET per key; a key read for another actor or path is never shown.
const useRead = <T>(path: string | null): Omit<Read<T>, 'key'> => {
  const { handler, auth } = useExperts();
  const contextId = contextIdOf(auth);
  const key = contextId && path ? `${contextId} ${path}` : null;
  const [read, setRead] = useState<Read<T>>({ key: null, status: 'loading', data: null, error: null });

  useEffect(() => {
    if (!key || !path) return;
    let live = true;
    void callExperts<T>({ handler, path, method: 'GET' }).then((result) => {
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
  }, [handler, key, path]);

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
  const { handler } = useExperts();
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
      handler,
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
  }, [handler, cursor, path, pending]);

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
  /** A write, confirmation or resume is on its way. */
  pending: boolean;
  /** Why the last write, confirmation or resume was refused; cleared by the next. */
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
  /**
   * Continues a case stopped for lack of credits (`case.paused === 'credits'`);
   * any other is left as it is. `null` once done, also when the person still
   * cannot pay: the case then reads as stopped again.
   */
  resume: () => Promise<ExpertsError | null>;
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

// A stale executor with its inputs set runs again a moment after the write that
// made it stale; one whose refresh never comes stays so, and is read only a few times.
const STALE_POLLS = 5;
const isRerunning = (node: CaseView['nodes'][number]) =>
  node.state === 'stale' && node.kind === 'execute' && node.missing.length === 0;

type WriteCounts = Map<string, { started: number; ended: number }>;

const writesOf = (counts: WriteCounts, key: string) => {
  const count = counts.get(key) ?? { started: 0, ended: 0 };
  counts.set(key, count);
  return count;
};

/**
 * One of the person's cases, laid out by its playbook version; `null` reads
 * none. It is read again while a node is working or about to run again, so a
 * result shows once it is ready, less often while the case is stopped for lack
 * of credits, and once when a chat turn ends.
 */
export const useCase = (args: { playbookId: string; caseId: string } | null): UseCase => {
  const { handler, auth, turns, refreshCredits } = useExperts();
  const contextId = contextIdOf(auth);
  const path = args
    ? `data/playbooks/${encodeURIComponent(args.playbookId)}/cases/${encodeURIComponent(args.caseId)}`
    : null;
  const key = contextId && path ? `${contextId} ${path}` : null;
  const [state, setState] = useState<CaseState>({ key: null, status: 'loading', case: null, error: null });
  const [writing, setWriting] = useState(0);
  // Writes go one at a time; a read that overlaps one could miss it, and is dropped.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Counted by case: a write to the one just left drops no read of this one.
  const writes = useRef<WriteCounts>(new Map());
  // Kept by key, so another case or actor never shows this one's refusal or count.
  const [refused, setRefused] = useState<{ key: string; error: ExpertsError } | null>(null);
  // `stale`: the reads in a row that found only a node about to run again.
  const [polled, setPolled] = useState<{ key: string; count: number; stale: number } | null>(null);
  const polls = polled && polled.key === key ? polled.count : 0;
  const stalePolls = polled && polled.key === key ? polled.stale : 0;
  const live = useRef(key);
  useEffect(() => {
    live.current = key;
  });
  const actionError = refused && refused.key === key ? refused.error : null;

  const load = useCallback(
    async (at: string, written?: true) => {
      if (!path) return;
      const { started, ended } = writesOf(writes.current, at);
      const result = await callExperts<{ case: CaseView }>({ handler, path, method: 'GET' });
      if (live.current !== at) return;
      const overlaps = started !== ended || writesOf(writes.current, at).started !== started;
      if (!written && overlaps) return;
      setState((current) => {
        if (result.ok) return { key: at, status: 'ready', case: result.data.case, error: null };
        // A failed re-read keeps the case already shown.
        return current.key === at && current.case
          ? current
          : { key: at, status: 'unavailable', case: null, error: result.error };
      });
    },
    [handler, path],
  );

  // One read for a new case and one for each chat turn that ends.
  useEffect(() => {
    if (key) void load(key);
  }, [key, load, turns]);

  const shown = state.key === key && key ? state : null;
  const busy = !!shown?.case?.nodes.some(isWorking);
  const rerunning = !busy && !!shown?.case?.nodes.some(isRerunning);
  const working = busy || (rerunning && stalePolls < STALE_POLLS);
  const stopped = shown?.case?.paused === 'credits';
  useEffect(() => {
    if (!key || !working) return;
    const timer = setTimeout(() => {
      setPolled({ key, count: polls + 1, stale: rerunning ? stalePolls + 1 : 0 });
      void load(key);
    }, polls < FAST_POLLS && !stopped ? POLL_MS : SLOW_POLL_MS);
    return () => clearTimeout(timer);
  }, [key, load, polls, stalePolls, working, rerunning, stopped, shown?.case]);

  // An executor that starts or ends may have been paid for, with no chat turn to tell it.
  const executors = shown?.case
    ? shown.case.nodes
        .filter((node) => node.kind === 'execute')
        .map((node) => `${node.id}:${node.state}`)
        .join()
    : null;
  const lastExecutors = useRef<{ key: string; states: string } | null>(null);
  useEffect(() => {
    if (!key || executors === null) return;
    const last = lastExecutors.current;
    lastExecutors.current = { key, states: executors };
    if (last?.key === key && last.states !== executors) refreshCredits();
  }, [key, executors, refreshCredits]);

  const act = useCallback(
    async (target: string, body: unknown): Promise<ExpertsError | null> => {
      if (!key) return { status: 0, code: 'UNAUTHENTICATED', message: 'Sign in first.' };
      const run = async () => {
        setRefused(null);
        const result = await callExperts<{ case: CaseView }>({
          handler,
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
      const count = writesOf(writes.current, key);
      count.started += 1;
      setWriting((pending) => pending + 1);
      const done = queue.current.then(run).finally(() => {
        count.ended += 1;
        setWriting((pending) => pending - 1);
      });
      queue.current = done.catch(() => undefined);
      return done;
    },
    [handler, key, load, path],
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

  const resume = useCallback(() => act('resume', {}), [act]);

  return {
    status: shown ? shown.status : 'loading',
    case: shown?.case ?? null,
    error: shown?.error ?? null,
    pending: writing > 0,
    actionError,
    refresh,
    write,
    confirm,
    resume,
  };
};

/** A case of the open conversation. */
export type SessionCaseRef = {
  id: string;
  /** `null` until the Expert's playbooks are read. */
  playbook: PlaybookView | null;
  subject: string | null;
};

type SessionCaseItem = Pick<CaseSummary, 'id' | 'playbook_id' | 'subject'>;

export type UseSessionCase = UseCase & {
  /** The playbook of the case shown; `null` while there is none. */
  playbook: PlaybookView | null;
  /** The conversation's cases, in the order they were opened. */
  cases: SessionCaseRef[];
  /** The case the Expert is working on: the one shown, unless the person chose another or was answering. */
  expertCase: SessionCaseRef | null;
  /** Shows a case of the conversation until the Expert moves to another; the Expert's own follows it again. */
  select: (caseId: string) => void;
  /** While `true`, the Expert moving on does not change the case shown. */
  hold: (answering: boolean) => void;
};

const TURN_POLL_MS = 3000;

/**
 * The case the open conversation is working on, and its playbook: read again
 * while the Expert answers and when the answer ends, so it follows the Expert
 * into another playbook. `ready` with no `case` is a conversation without one.
 * What `select` and `hold` keep on screen is this call's own.
 */
export const useSessionCase = (): UseSessionCase => {
  const { handler, auth, sessionId, turns, turnRunning } = useExperts();
  const contextId = contextIdOf(auth);
  const key = contextId && sessionId ? `${contextId} ${sessionId}` : null;
  const [found, setFound] = useState<{
    key: string;
    target: SessionCaseTarget | null;
    /** The case kept on screen while the Expert is on another. */
    kept: SessionCaseTarget | null;
    error: ExpertsError | null;
  } | null>(null);
  const [listed, setListed] = useState<{ key: string; cases: SessionCaseItem[] } | null>(null);
  const at = found && found.key === key ? found : null;
  const target = at?.target ?? null;
  const shown = at?.kept ?? target;
  const playbookId = shown?.playbook_id ?? null;
  const caseId = shown?.case_id ?? null;
  const targetId = target?.case_id ?? null;
  const playbooks = usePlaybooks();
  const read = useCase(playbookId && caseId ? { playbookId, caseId } : null);

  const answering = useRef(false);
  const hold = useCallback((on: boolean) => {
    answering.current = on;
  }, []);
  const refresh = useRef(read.refresh);
  useEffect(() => {
    refresh.current = read.refresh;
  });
  // `useCase` reads its case when a turn ends; locating then reads it no second time.
  const located = useRef(turns);

  useEffect(() => {
    if (!key || !sessionId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let turnEnded = located.current !== turns;
    located.current = turns;
    const locate = async () => {
      const result = await callExperts<{ case: SessionCaseTarget | null }>({
        handler,
        path: `chat/sessions/${encodeURIComponent(sessionId)}/case`,
        method: 'GET',
      });
      if (!live) return;
      if (result.ok) {
        const next = result.data.case;
        const held = answering.current;
        setFound((last) => {
          const before = last?.key === key ? last : null;
          const moved = before?.target?.case_id !== next?.case_id;
          const onScreen = before && (before.kept ?? before.target);
          const kept = !moved ? before?.kept : held ? onScreen : null;
          return {
            key,
            target: next,
            kept: kept && kept.case_id !== next?.case_id ? kept : null,
            error: null,
          };
        });
        // A case that comes on screen now is read by `useCase` itself.
        if (!turnEnded) void refresh.current();
      } else {
        // A failed re-read keeps the case already shown.
        setFound((last) =>
          last?.key === key && last.target
            ? last
            : { key, target: null, kept: null, error: result.error },
        );
      }
      turnEnded = false;
      if (turnRunning) timer = setTimeout(() => void locate(), TURN_POLL_MS);
    };
    void locate();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [handler, key, sessionId, turnRunning, turns]);

  // Listed again as the Expert moves and when a turn ends. A case once listed
  // stays, such as one the Expert only opened.
  useEffect(() => {
    if (!key || !sessionId || !targetId) return;
    let live = true;
    void callExperts<{ cases: CaseSummary[] }>({
      handler,
      path: `chat/sessions/${encodeURIComponent(sessionId)}/cases`,
      method: 'GET',
    }).then((result) => {
      if (!live || !result.ok) return;
      setListed((last) => {
        const { cases } = result.data;
        const known = last?.key === key ? last.cases : [];
        const newer = new Map(cases.map((item) => [item.id, item]));
        return {
          key,
          cases: [
            ...known.map((item) => newer.get(item.id) ?? item),
            ...cases.filter((item) => !known.some((other) => other.id === item.id)),
          ],
        };
      });
    });
    return () => {
      live = false;
    };
  }, [handler, key, sessionId, targetId, turns]);

  const items = listed && listed.key === key ? listed.cases : [];
  const refOf = (item: SessionCaseItem): SessionCaseRef => ({
    id: item.id,
    playbook: playbooks.playbooks.find((playbook) => playbook.id === item.playbook_id) ?? null,
    subject: item.subject,
  });
  const refAt = (place: SessionCaseTarget) =>
    refOf(
      items.find((item) => item.id === place.case_id) ?? {
        id: place.case_id,
        playbook_id: place.playbook_id,
        subject: null,
      },
    );
  const cases = items.map(refOf);
  for (const place of [target, shown]) {
    if (place && !cases.some((item) => item.id === place.case_id)) cases.push(refAt(place));
  }

  const select = (id: string) => {
    const item = items.find((other) => other.id === id);
    setFound((last) => {
      if (!last || last.key !== key) return last;
      if (last.target?.case_id === id) return { ...last, kept: null };
      return item ? { ...last, kept: { playbook_id: item.playbook_id, case_id: id } } : last;
    });
  };

  const own = {
    cases,
    expertCase: target ? refAt(target) : null,
    select,
    hold,
  };
  if (shown) return { ...read, ...own, playbook: refAt(shown).playbook };
  const error = at?.error ?? null;
  const status = error ? 'unavailable' : key && !at ? 'loading' : 'ready';
  return { ...read, ...own, status, case: null, error, playbook: null };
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
  const { handler, openData } = useExperts();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExpertsError | null>(null);

  const open = useCallback(
    async (args: { playbookId: string; subject?: string }) => {
      setPending(true);
      setError(null);
      const opened = await callExperts<{ case: CaseSummary }>({
        handler,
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
    [handler, openData],
  );

  return { open, pending, error };
};
