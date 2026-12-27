import type { ExpertsAppProps, ExpertsError } from '@naturali/experts-ui/react';
import { useState } from 'react';

/** What a hosted app may set; the host owns `basePath` and `paths`. */
export type ExpertApp = Omit<ExpertsAppProps, 'basePath' | 'paths'>;

export const defineApp = (app: ExpertApp): ExpertApp => app;

type ToolError = Pick<ExpertsError, 'status' | 'code'>;

/** Calls one of the tools the app lists, as the signed-in person. */
export const useTool = <T,>(name: string) => {
  const [state, setState] = useState<{ data: T | null; error: ToolError | null; pending: boolean }>({
    data: null,
    error: null,
    pending: false,
  });
  const call = async (input: Record<string, unknown>) => {
    setState((current) => ({ ...current, error: null, pending: true }));
    try {
      const response = await fetch(`/app/api/tools/${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      });
      const body = await response.json();
      setState(
        response.ok
          ? { data: body as T, error: null, pending: false }
          : { data: null, error: { status: response.status, code: body.error.code }, pending: false },
      );
    } catch {
      setState({ data: null, error: { status: 0, code: 'NETWORK_ERROR' }, pending: false });
    }
  };
  return { ...state, call };
};
