// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsProvider, useExperts, useTool } from '../src/react/index.js';

type Pending = {
  path: string;
  body: unknown;
  signal: AbortSignal | null | undefined;
  answer: (status: number, body: unknown) => void;
};

let pending: Pending[];
let actor: { id: string; email: string; name: null } | null;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const appFetch = (url: string, init: RequestInit) => {
  const path = url.replace('/api/experts/', '');
  if (path === 'session') return Promise.resolve(json(200, { actor }));
  if (!path.startsWith('tools/')) {
    return Promise.resolve(json(200, { sessions: [], next_cursor: null }));
  }
  return new Promise<Response>((resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    pending.push({
      path,
      body: JSON.parse(String(init.body)) as unknown,
      signal: init.signal,
      answer: (status, body) => resolve(json(status, body)),
    });
  });
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <ExpertsProvider fetch={appFetch} sessionId={null} onSelectSession={() => {}}>
      {children}
    </ExpertsProvider>
  </StrictMode>
);

const open = async (name = 'quote') => {
  const view = renderHook(
    (props: { name: string }) => ({ tool: useTool<{ price: number }>(props.name), auth: useExperts().auth }),
    { wrapper, initialProps: { name } },
  );
  await waitFor(() => expect(view.result.current.auth.status).toBe('signed-in'));
  return view;
};

beforeEach(() => {
  pending = [];
  actor = { id: 'actor_ana', email: 'ana@example.com', name: null };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTool', () => {
  it('calls the tool by its name and answers its output', async () => {
    const { result } = await open();
    expect(result.current.tool).toMatchObject({ calling: false, output: null, error: null });
    let answered: unknown;
    act(() => {
      void result.current.tool.call({ sku: 'A1' }).then((value) => (answered = value));
    });
    expect(result.current.tool.calling).toBe(true);
    expect(pending[0]).toMatchObject({ path: 'tools/quote/call', body: { input: { sku: 'A1' } } });
    await act(async () => pending[0]?.answer(200, { output: { price: 12 } }));
    expect(answered).toEqual({ ok: true, output: { price: 12 } });
    expect(result.current.tool).toMatchObject({ calling: false, output: { price: 12 }, error: null });
  });

  it('answers a refusal, calls once, and keeps the last output', async () => {
    const { result } = await open();
    act(() => void result.current.tool.call());
    await act(async () => pending[0]?.answer(200, { output: { price: 12 } }));
    let answered: unknown;
    act(() => {
      void result.current.tool.call({ sku: 1 }).then((value) => (answered = value));
    });
    await act(async () =>
      pending[1]?.answer(400, { error: { code: 'VALIDATION_FAILED', message: 'sku must be a string.' } }),
    );
    const error = { status: 400, code: 'VALIDATION_FAILED', message: 'sku must be a string.' };
    expect(answered).toEqual({ ok: false, error });
    expect(result.current.tool).toMatchObject({ calling: false, output: { price: 12 }, error });
    expect(pending).toHaveLength(2);
  });

  it('shows the latest call, whichever answers last', async () => {
    const { result } = await open();
    act(() => {
      void result.current.tool.call({ sku: 'A' });
      void result.current.tool.call({ sku: 'B' });
    });
    await act(async () => pending[1]?.answer(200, { output: { price: 2 } }));
    await act(async () => pending[0]?.answer(200, { output: { price: 1 } }));
    expect(result.current.tool.output).toEqual({ price: 2 });
    expect(pending[0]?.signal?.aborted).toBe(false);
  });

  it('aborts its calls when the screen goes away', async () => {
    const { result, unmount } = await open();
    let answered: unknown;
    act(() => {
      void result.current.tool.call().then((value) => (answered = value));
    });
    unmount();
    expect(pending[0]?.signal?.aborted).toBe(true);
    await waitFor(() =>
      expect(answered).toMatchObject({ ok: false, error: { status: 0, code: 'ABORTED' } }),
    );
  });

  it('drops what it holds when another actor becomes active', async () => {
    const { result } = await open();
    act(() => void result.current.tool.call());
    await act(async () => pending[0]?.answer(200, { output: { price: 12 } }));
    act(() => void result.current.tool.call());
    actor = { id: 'actor_brand', email: 'ana@example.com', name: null };
    await act(async () => result.current.auth.reload());
    expect(result.current.auth.actor?.id).toBe('actor_brand');
    expect(pending[1]?.signal?.aborted).toBe(true);
    expect(result.current.tool).toMatchObject({ calling: false, output: null, error: null });
  });

  it('drops what it holds when it names another tool', async () => {
    const { result, rerender } = await open();
    act(() => void result.current.tool.call());
    await act(async () => pending[0]?.answer(200, { output: { price: 12 } }));
    rerender({ name: 'list-notes' });
    expect(result.current.tool.output).toBeNull();
    act(() => void result.current.tool.call());
    expect(pending[1]?.path).toBe('tools/list-notes/call');
  });
});
