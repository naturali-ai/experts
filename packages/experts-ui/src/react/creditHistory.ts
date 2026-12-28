'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CreditTransferView } from '../shared/credits.js';
import { callExperts, type ApiResult, type ExpertsError } from './api.js';
import type { ExpertsHandlerTarget } from './handler.js';
import type { ReadStatus } from './data.js';
import { useExperts } from './ExpertsProvider.js';
import { contextIdOf } from './context.js';

/** One movement of credits, or a day's usage summed under its newest one. */
export type CreditHistoryRow = CreditTransferView & {
  /** A day's usage with older movements of it still to load. */
  partial: boolean;
};

export type UseCreditHistory = {
  status: ReadStatus;
  /** Whether the handler serves credits; `false` until read and when it does not. */
  enabled: boolean;
  /** Newest first, the usage as one row per day of the person's time zone. */
  rows: CreditHistoryRow[];
  hasMore: boolean;
  loadMore: () => Promise<void>;
  /** An older page is on its way. */
  pending: boolean;
  error: ExpertsError | null;
};

type Page = { transfers: CreditTransferView[]; next_cursor: string | null };
type Read = Page & {
  contextId: string;
  status: ReadStatus;
  enabled: boolean;
  error: ExpertsError | null;
};

// A page of one day's usage alone adds no row: the next is read with it.
const PAGES_MAX = 5;

const dayOf = (iso: string | null): string => {
  const date = new Date(iso ?? '');
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

// In units of the last decimal, so no sum of many small debits is rounded.
const sum = (a: string, b: string): string => {
  const scale = Math.max(...[a, b].map((value) => value.split('.')[1]?.length ?? 0));
  const units = (value: string) => {
    const [whole = '0', decimals = ''] = value.split('.');
    return BigInt(whole + decimals.padEnd(scale, '0'));
  };
  const total = units(a) + units(b);
  const digits = String(total < 0n ? -total : total).padStart(scale + 1, '0');
  const at = digits.length - scale;
  return `${total < 0n ? '-' : ''}${digits.slice(0, at)}${scale ? `.${digits.slice(at)}` : ''}`;
};

const toRows = (transfers: CreditTransferView[], hasMore: boolean): CreditHistoryRow[] => {
  const rows: CreditHistoryRow[] = [];
  const days = new Map<string, CreditHistoryRow>();
  for (const item of transfers) {
    const day = dayOf(item.created_at);
    const usage = item.kind === 'usage' ? days.get(day) : undefined;
    if (usage) {
      usage.amount = sum(usage.amount, item.amount);
      continue;
    }
    const row = { ...item, partial: false };
    rows.push(row);
    if (item.kind === 'usage') days.set(day, row);
  }
  const oldest = transfers.at(-1);
  const open = hasMore && oldest ? days.get(dayOf(oldest.created_at)) : undefined;
  if (open) open.partial = true;
  return rows;
};

const readPages = async (handler: ExpertsHandlerTarget, from: string | null): Promise<ApiResult<Page>> => {
  const transfers: CreditTransferView[] = [];
  let cursor = from;
  for (let page = 0; page < PAGES_MAX; page += 1) {
    const result: ApiResult<Page> = await callExperts<Page>({
      handler,
      path: `credits/transfers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
      method: 'GET',
    });
    if (!result.ok) {
      // What was read before the failure stays, with the cursor to go on from.
      if (page === 0) return result;
      break;
    }
    transfers.push(...result.data.transfers);
    cursor = result.data.next_cursor;
    const [first] = transfers;
    const oneDay = transfers.every(
      (item) => item.kind === 'usage' && dayOf(item.created_at) === dayOf(first?.created_at ?? null),
    );
    if (!cursor || !oneDay) break;
  }
  return { ok: true, data: { transfers, next_cursor: cursor } };
};

const NONE: Page = { transfers: [], next_cursor: null };

/**
 * What came into and out of the active actor's credits. It starts again from
 * the newest after each chat turn, a purchase and a profile switch.
 */
export const useCreditHistory = (): UseCreditHistory => {
  const { handler, auth, turns, creditReads } = useExperts();
  const contextId = contextIdOf(auth);
  const [read, setRead] = useState<Read | null>(null);
  const [pending, setPending] = useState(false);
  // Moves with each start, so an older page asked before it is dropped.
  const start = useRef(0);

  useEffect(() => {
    if (!contextId) return;
    start.current += 1;
    const own = start.current;
    void readPages(handler, null).then((result) => {
      if (start.current !== own) return;
      setPending(false);
      setRead((previous) => {
        if (result.ok) return { contextId, status: 'ready', enabled: true, error: null, ...result.data };
        // The handler serves no credits route without a ledger.
        if (result.error.status === 404) {
          return { contextId, status: 'ready', enabled: false, error: null, ...NONE };
        }
        // A failed re-read keeps what is on screen.
        const kept = previous?.contextId === contextId ? previous : { enabled: false, ...NONE };
        return { ...kept, contextId, status: 'unavailable', error: result.error };
      });
    });
    return () => {
      start.current += 1;
    };
  }, [contextId, handler, turns, creditReads]);

  const shown = read !== null && read.contextId === contextId ? read : null;
  const cursor = shown?.next_cursor ?? null;

  const loadMore = useCallback(async () => {
    if (!cursor || pending) return;
    const own = start.current;
    setPending(true);
    const result = await readPages(handler, cursor);
    if (start.current !== own) return;
    setPending(false);
    setRead((current) => {
      if (!current) return current;
      if (!result.ok) return { ...current, error: result.error };
      return {
        ...current,
        error: null,
        transfers: [...current.transfers, ...result.data.transfers],
        next_cursor: result.data.next_cursor,
      };
    });
  }, [handler, cursor, pending]);

  const rows = useMemo(
    () => (shown ? toRows(shown.transfers, shown.next_cursor !== null) : []),
    [shown],
  );
  return {
    status: shown?.status ?? 'loading',
    enabled: shown?.enabled ?? false,
    rows,
    hasMore: cursor !== null,
    loadMore,
    pending,
    error: shown?.error ?? null,
  };
};
