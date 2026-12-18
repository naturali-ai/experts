// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExpertsProvider,
  useExperts,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';
import { compileViews, compiledViewHref, parseViewParams } from '../src/react/views.js';

const PAGES = {
  chat: '/',
  data: '/data',
  mcp: '/mcp',
  accounts: '/accounts',
  deleteAccount: '/delete-account',
};

const Nothing = () => null;

const view = (id: string, rest: Partial<ExpertsView> = {}): ExpertsView => ({
  id,
  title: id,
  panel: Nothing,
  ...rest,
});

const runs = view('runs', { path: '/projects/:project/runs', page: Nothing });

const href = (target: ExpertsView, params: ViewParams) => {
  const [compiled] = compileViews([target], PAGES);
  return compiledViewHref(compiled!, params);
};

describe('compileViews', () => {
  it('compiles a path into static and param segments', () => {
    const [compiled] = compileViews([runs, view('notes')], PAGES);
    expect(compiled!.segments).toEqual([
      { kind: 'static', value: 'projects' },
      { kind: 'param', name: 'project' },
      { kind: 'static', value: 'runs' },
    ]);
    expect(compileViews([view('notes')], PAGES)[0]!.segments).toBeNull();
  });

  it.each<[string, ExpertsView[], string]>([
    ['neither panel nor page', [view('x', { panel: undefined })], 'View "x": give it a panel, a page or both.'],
    ['a page without a path', [view('x', { page: Nothing })], 'View "x": a view with a page needs a path.'],
    ['a path without a leading slash', [view('x', { path: 'runs' })], 'View "x": path "runs" must start with "/".'],
    ['an empty segment', [view('x', { path: '/projects//runs' })], 'View "x": path "/projects//runs" has an empty segment.'],
    ['a trailing slash', [view('x', { path: '/runs/' })], 'View "x": path "/runs/" has an empty segment.'],
    ['the root', [view('x', { path: '/' })], 'View "x": path "/" has an empty segment.'],
    [
      'a duplicate param',
      [view('x', { path: '/a/:id/b/:id' })],
      'View "x": path "/a/:id/b/:id" repeats the parameter "id".',
    ],
    ['a duplicate id', [view('x'), view('x')], 'View "x": another view has the same id.'],
    [
      'a library page',
      [view('x', { path: '/data' })],
      'View "x": path "/data" takes the library\'s data page (/data).',
    ],
    [
      'a param over a library page',
      [view('x', { path: '/:slug' })],
      'View "x": path "/:slug" takes the library\'s data page (/data).',
    ],
    [
      'the same shape',
      [
        view('a', { path: '/projects/:a/runs' }),
        view('b', { path: '/projects/:b/runs' }),
      ],
      'View "b": path "/projects/:b/runs" has the same shape as view "a".',
    ],
    ...['session', 'playbook', 'case', 'consent_request'].map(
      (name): [string, ExpertsView[], string] => [
        `the reserved param ${name}`,
        [view('x', { path: `/things/:${name}` })],
        `View "x": the parameter "${name}" is reserved (session, playbook, case, consent_request).`,
      ],
    ),
  ])('rejects %s', (_, views, message) => {
    expect(() => compileViews(views, PAGES)).toThrow(message);
  });

  it('accepts paths that differ by a static segment', () => {
    expect(() =>
      compileViews(
        [view('a', { path: '/projects/:a' }), view('b', { path: '/projects/new' })],
        PAGES,
      ),
    ).not.toThrow();
  });

  it('checks against the paths the app moved its pages to', () => {
    expect(() => compileViews([view('x', { path: '/chat' })], { ...PAGES, chat: '/chat' })).toThrow(
      'View "x": path "/chat" takes the library\'s chat page (/chat).',
    );
    expect(() => compileViews([view('x', { path: '/data' })], { ...PAGES, data: '/app/data' })).not.toThrow();
  });
});

describe('viewHref', () => {
  it('fills the path and puts the other params in the query, sorted', () => {
    expect(href(runs, { status: 'failed', project: 'p_123', after: '2026-12-01' })).toBe(
      '/projects/p_123/runs?after=2026-12-01&status=failed',
    );
    expect(href(runs, { project: 'p_123' })).toBe('/projects/p_123/runs');
  });

  it('encodes spaces, slashes and unicode', () => {
    expect(href(runs, { project: 'a b/c', q: 'São Paulo & co' })).toBe(
      '/projects/a%20b%2Fc/runs?q=S%C3%A3o%20Paulo%20%26%20co',
    );
  });

  it('is null without a required param, or with it empty', () => {
    expect(href(runs, {})).toBeNull();
    expect(href(runs, { project: '' })).toBeNull();
  });

  it('is null for a view without a page', () => {
    expect(href(view('notes', { path: '/notes' }), {})).toBeNull();
    expect(href(view('notes'), {})).toBeNull();
  });

  it('leaves the library\'s own params and empty values out of the query', () => {
    expect(href(runs, { project: 'p', session: 's', status: '' })).toBe('/projects/p/runs');
  });

  it('uses the params parse returns, and is null when parse rejects them', () => {
    const parse = vi.fn((params: ViewParams) =>
      /^p_\d+$/.test(params.project ?? '') ? { project: params.project!.toUpperCase() } : null,
    );
    const checked = { ...runs, parse };
    expect(href(checked, { project: 'p_1', junk: 'x' })).toBe('/projects/P_1/runs');
    expect(parse).toHaveBeenCalledWith({ project: 'p_1', junk: 'x' });
    expect(href(checked, { project: '../etc' })).toBeNull();
  });
});

describe('parseViewParams', () => {
  it('passes params through without parse', () => {
    expect(parseViewParams(view('x'), { a: '1' })).toEqual({ a: '1' });
  });

  it('respects null from parse', () => {
    const parse = vi.fn(() => null);
    expect(parseViewParams(view('x', { parse }), { a: '1' })).toBeNull();
    expect(parse).toHaveBeenCalledWith({ a: '1' });
  });
});

describe('the provider', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/?session=sess_1');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 401 })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const wrapper =
    (views: ExpertsView[]) =>
    ({ children }: { children: ReactNode }) => (
      <ExpertsProvider views={views}>{children}</ExpertsProvider>
    );

  it('throws at startup on an invalid view', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      render(
        <ExpertsProvider views={[view('x', { page: Nothing })]}>
          <p>never</p>
        </ExpertsProvider>,
      ),
    ).toThrow('View "x": a view with a page needs a path.');
  });

  it('answers viewHref and navigates inside the app with openView', () => {
    const { result } = renderHook(() => useExperts(), { wrapper: wrapper([runs]) });
    expect(result.current.viewHref('runs', { project: 'p 1', status: 'ok' })).toBe(
      '/projects/p%201/runs?status=ok',
    );
    expect(result.current.viewHref('runs')).toBeNull();
    expect(result.current.viewHref('missing', {})).toBeNull();

    const pushState = vi.spyOn(window.history, 'pushState');
    result.current.openView('runs', { project: 'p 1' });
    expect(window.location.pathname).toBe('/projects/p%201/runs');
    expect(window.location.search).toBe('');
    expect(pushState).toHaveBeenCalledTimes(1);

    result.current.openView('runs', {});
    expect(pushState).toHaveBeenCalledTimes(1);
    pushState.mockRestore();
  });

  it('opens a view in the side panel with its parsed params', () => {
    const parse = (params: ViewParams) => (params.project ? { project: params.project.trim() } : null);
    const { result } = renderHook(() => useExperts(), {
      wrapper: wrapper([{ ...runs, parse }, view('page-only', { panel: undefined, path: '/p', page: Nothing })]),
    });
    act(() => result.current.openPanel('runs', { project: ' p_1 ' }));
    expect(result.current.sidePanel).toEqual({ viewId: 'runs', params: { project: 'p_1' } });
    act(() => result.current.openPanel('runs', {}));
    expect(result.current.sidePanel).toEqual({ viewId: null, params: {} });
    act(() => result.current.openPanel('page-only', { a: '1' }));
    expect(result.current.sidePanel).toEqual({ viewId: null, params: {} });
    act(() => result.current.openPanel());
    expect(result.current.sidePanel).toEqual({ viewId: null, params: {} });
    act(() => result.current.closePanel());
    expect(result.current.sidePanel).toBeNull();
  });
});
