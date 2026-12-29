'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { callExperts, type ExpertsError } from './api.js';
import { contextIdOf } from './context.js';
import { useExperts } from './ExpertsProvider.js';

export type ToolResult<Output> = { ok: true; output: Output } | { ok: false; error: ExpertsError };

export type UseTool<Output> = {
  /**
   * Runs the tool for the signed-in person, once: a failed call is not sent
   * again. Never rejects; one the screen left behind answers `ABORTED`.
   */
  call: (input?: Record<string, unknown>) => Promise<ToolResult<Output>>;
  calling: boolean;
  /** What the latest call that worked answered; `null` before one did. */
  output: Output | null;
  /** Why the latest call failed; cleared by the next. */
  error: ExpertsError | null;
};

type Shown<Output> = { scope: string; calling: boolean; output: Output | null; error: ExpertsError | null };

/**
 * A tool the handler's `tools` option lists, by its name there. `Output` is
 * what the app expects of it, and is not checked.
 */
export const useTool = <Output = unknown>(name: string): UseTool<Output> => {
  const { auth, handler } = useExperts();
  // What one actor read is never shown to, or finished for, another.
  const scope = `${name}:${contextIdOf(auth) ?? ''}`;
  const [shown, setShown] = useState<Shown<Output> | null>(null);
  const running = useRef(new Set<AbortController>());
  const latest = useRef<AbortController | null>(null);

  useEffect(() => {
    const calls = running.current;
    return () => {
      for (const controller of calls) controller.abort();
      calls.clear();
    };
  }, [scope, handler]);

  const call = useCallback(
    async (input: Record<string, unknown> = {}): Promise<ToolResult<Output>> => {
      const controller = new AbortController();
      running.current.add(controller);
      latest.current = controller;
      const show = (next: Pick<Shown<Output>, 'calling' | 'error'> & { output?: Output }) => {
        if (controller.signal.aborted || latest.current !== controller) return;
        setShown((previous) => ({
          output: previous?.scope === scope ? previous.output : null,
          ...next,
          scope,
        }));
      };
      show({ calling: true, error: null });
      const result = await callExperts<{ output: Output }>({
        handler,
        path: `tools/${encodeURIComponent(name)}/call`,
        method: 'POST',
        body: { input },
        signal: controller.signal,
      });
      running.current.delete(controller);
      if (!result.ok) {
        show({ calling: false, error: result.error });
        return result;
      }
      const { output } = result.data;
      show({ calling: false, error: null, output });
      return { ok: true, output };
    },
    [handler, name, scope],
  );

  const current = shown?.scope === scope ? shown : null;
  return {
    call,
    calling: current?.calling ?? false,
    output: current?.output ?? null,
    error: current?.error ?? null,
  };
};
