'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ApprovalModeId,
  ApprovalModeView,
  ApprovalsBody,
  ApprovalView,
} from '../shared/approvals.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts, type ExpertsContextValue } from './ExpertsProvider.js';
import type { ExpertsHandlerTarget } from './handler.js';
import type { ReadStatus } from './data.js';

export type ApprovalActionError = { approvalId: string; error: ExpertsError };

/** Answering a request: what every part showing one needs. */
export type ApprovalAnswers = {
  /** Runs the action; `false` when it could not be approved. */
  approve: (approvalId: string) => Promise<boolean>;
  /** Refuses the action; the assistant reads `reason`. */
  reject: (approvalId: string, reason?: string) => Promise<boolean>;
  /** The request being answered. */
  answering: string | null;
  /** Which answer failed last, and why. */
  actionError: ApprovalActionError | null;
};

export type UseApprovals = ApprovalAnswers & {
  status: ReadStatus;
  /** Whether the handler serves approvals; `false` until read. */
  enabled: boolean;
  /**
   * The requests waiting for the person. One answered here stays, with its new
   * status, until the list is read again.
   */
  approvals: ApprovalView[];
  error: ExpertsError | null;
  /** Reads the list again. */
  refresh: () => void;
};

const pathOf = (approvalId: string) => `approvals/${encodeURIComponent(approvalId)}`;

const signedInId = (experts: ExpertsContextValue | null) =>
  experts?.auth.status === 'signed-in' ? (experts.auth.actor?.id ?? null) : null;

/** Answers requests and hands each one's new state to `onChange`. */
const useAnswers = (
  handler: ExpertsHandlerTarget | null,
  onChange: (approval: ApprovalView) => void,
): ApprovalAnswers => {
  const [answering, setAnswering] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApprovalActionError | null>(null);

  const answer = useCallback(
    async (approvalId: string, body: { decision: 'approve' | 'reject'; reason?: string }) => {
      if (!handler) return false;
      setAnswering(approvalId);
      setActionError(null);
      const result = await callExperts<{ approval: ApprovalView }>({
        handler,
        path: `${pathOf(approvalId)}/answer`,
        method: 'POST',
        body,
      });
      if (result.ok) {
        onChange(result.data.approval);
      } else {
        setActionError({ approvalId, error: result.error });
        // Answered elsewhere, expired or under another mode: show how it stands.
        if (result.error.status === 409 || result.error.status === 403) {
          const read = await callExperts<{ approval: ApprovalView }>({
            handler,
            path: pathOf(approvalId),
            method: 'GET',
          });
          if (read.ok) onChange(read.data.approval);
        }
      }
      setAnswering(null);
      return result.ok;
    },
    [handler, onChange],
  );

  const approve = useCallback(
    (approvalId: string) => answer(approvalId, { decision: 'approve' }),
    [answer],
  );
  const reject = useCallback(
    (approvalId: string, reason?: string) =>
      answer(approvalId, { decision: 'reject', ...(reason ? { reason } : {}) }),
    [answer],
  );
  return { approve, reject, answering, actionError };
};

type ListRead = {
  actorId: string;
  status: ReadStatus;
  enabled: boolean;
  approvals: ApprovalView[];
  error: ExpertsError | null;
};

/** The same outside `<ExpertsProvider>`, where there are none. */
export const useApprovalsOf = (experts: ExpertsContextValue | null): UseApprovals => {
  const handler = experts?.handler ?? null;
  const actorId = signedInId(experts);
  // A turn is what holds an action, so the list is read again after each.
  const turns = experts?.turns ?? 0;
  const [read, setRead] = useState<ListRead | null>(null);
  const [version, setVersion] = useState(0);
  const current = read && read.actorId === actorId ? read : null;
  // An app without approvals is asked once.
  const off = current?.status === 'ready' && !current.enabled;

  useEffect(() => {
    if (!handler || !actorId || off) return;
    let live = true;
    void callExperts<ApprovalsBody>({ handler, path: 'approvals', method: 'GET' }).then(
      (result) => {
        if (!live) return;
        if (result.ok) {
          const { approvals } = result.data;
          setRead({ actorId, status: 'ready', enabled: true, approvals, error: null });
          return;
        }
        const { error } = result;
        const missing = error.status === 404;
        setRead((last) => ({
          actorId,
          status: missing ? 'ready' : 'unavailable',
          enabled: !missing && last?.actorId === actorId && last.enabled,
          approvals: [],
          error: missing ? null : error,
        }));
      },
    );
    return () => {
      live = false;
    };
  }, [actorId, handler, off, turns, version]);

  const refresh = useCallback(() => setVersion((count) => count + 1), []);
  const replace = useCallback(
    (approval: ApprovalView) =>
      setRead((last) =>
        last && {
          ...last,
          approvals: last.approvals.map((item) => (item.id === approval.id ? approval : item)),
        },
      ),
    [],
  );
  const answers = useAnswers(handler, replace);

  return {
    status: current?.status ?? 'loading',
    enabled: current?.enabled ?? false,
    approvals: current?.approvals ?? [],
    error: current?.error ?? null,
    refresh,
    ...answers,
  };
};

/** The actions the assistant wants to run that wait for the signed-in person. */
export const useApprovals = (): UseApprovals => useApprovalsOf(useExperts());

export type UseApproval = ApprovalAnswers & {
  status: ReadStatus;
  /** The request; `null` when there is none the person may see. */
  approval: ApprovalView | null;
  error: ExpertsError | null;
};

type OneRead = {
  key: string;
  status: ReadStatus;
  approval: ApprovalView | null;
  error: ExpertsError | null;
};

/** One request, whatever its status, such as the one a link names. */
export const useApproval = (approvalId: string): UseApproval => {
  const experts = useExperts();
  const { handler } = experts;
  const actorId = signedInId(experts);
  const key = `${actorId}:${approvalId}`;
  const [read, setRead] = useState<OneRead | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<{ approval: ApprovalView }>({
      handler,
      path: pathOf(approvalId),
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      if (result.ok) {
        setRead({ key, status: 'ready', approval: result.data.approval, error: null });
        return;
      }
      const missing = result.error.status === 404;
      setRead({
        key,
        status: missing ? 'ready' : 'unavailable',
        approval: null,
        error: missing ? null : result.error,
      });
    });
    return () => {
      live = false;
    };
  }, [actorId, approvalId, handler, key]);

  const replace = useCallback(
    (approval: ApprovalView) =>
      setRead((last) => (last?.approval?.id === approval.id ? { ...last, approval } : last)),
    [],
  );
  const answers = useAnswers(handler, replace);
  const current = read?.key === key ? read : null;
  return {
    status: current?.status ?? 'loading',
    approval: current?.approval ?? null,
    error: current?.error ?? null,
    ...answers,
  };
};

export type UseApprovalMode = {
  status: ReadStatus;
  /** Whether the handler serves approvals; `false` until read. */
  enabled: boolean;
  /** The mode in force. */
  mode: ApprovalModeId | null;
  /** The modes the person may choose. */
  modes: ApprovalModeId[];
  error: ExpertsError | null;
  /** Chooses a mode, in every channel; `false` when it was not saved. */
  select: (mode: ApprovalModeId) => Promise<boolean>;
  /** The mode being saved. */
  pending: ApprovalModeId | null;
  /** Why the last choice was not saved. */
  actionError: ExpertsError | null;
};

type ModeRead = {
  actorId: string;
  status: ReadStatus;
  enabled: boolean;
  view: ApprovalModeView | null;
  error: ExpertsError | null;
};

const NO_MODES: ApprovalModeId[] = [];

/** How the signed-in person lets the assistant change things, and choosing it. */
export const useApprovalMode = (): UseApprovalMode => {
  const experts = useExperts();
  const { handler } = experts;
  const actorId = signedInId(experts);
  const [read, setRead] = useState<ModeRead | null>(null);
  const [pending, setPending] = useState<ApprovalModeId | null>(null);
  const [actionError, setActionError] = useState<ExpertsError | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<ApprovalModeView>({ handler, path: 'approvals/mode', method: 'GET' }).then(
      (result) => {
        if (!live) return;
        if (result.ok) {
          setRead({ actorId, status: 'ready', enabled: true, view: result.data, error: null });
          return;
        }
        const missing = result.error.status === 404;
        setRead({
          actorId,
          status: missing ? 'ready' : 'unavailable',
          enabled: !missing,
          view: null,
          error: missing ? null : result.error,
        });
      },
    );
    return () => {
      live = false;
    };
  }, [actorId, handler]);

  const select = useCallback(
    async (mode: ApprovalModeId) => {
      if (!actorId) return false;
      setPending(mode);
      setActionError(null);
      const result = await callExperts<ApprovalModeView>({
        handler,
        path: 'approvals/mode',
        method: 'POST',
        body: { mode },
      });
      setPending(null);
      if (!result.ok) {
        setActionError(result.error);
        return false;
      }
      setRead({ actorId, status: 'ready', enabled: true, view: result.data, error: null });
      return true;
    },
    [actorId, handler],
  );

  const current = read && read.actorId === actorId ? read : null;
  return useMemo(
    () => ({
      status: current?.status ?? 'loading',
      enabled: current?.enabled ?? false,
      mode: current?.view?.mode ?? null,
      modes: current?.view?.modes ?? NO_MODES,
      error: current?.error ?? null,
      select,
      pending,
      actionError,
    }),
    [actionError, current, pending, select],
  );
};
