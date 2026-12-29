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
import { readPage } from '../src/react/ExpertsProvider.js';
import {
  compileViews,
  compiledViewHref,
  matchView,
  parseViewParams,
} from '../src/react/views.js';

const PAGES = {
  chat: '/',
  data: '/data',
  mcp: '/mcp',
  accounts: '/accounts',
  services: '/services',
  credits: '/credits',
  groupMembers: '/group-members',
  approvals: '/approvals', deleteAccount: '/delete-account',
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

  it('compiles a view with only an inline component', () => {
    const [compiled] = compileViews([view('chart', { panel: undefined, inline: Nothing })], PAGES);
    expect(compiled!.inline).toBe(Nothing);
    expect(compiled!.segments).toBeNull();
  });

  it.each<[string, ExpertsView[], string]>([
    [
      'no panel, page or inline',
      [view('x', { panel: undefined })],
      'View "x": give it a panel, a page, an inline component or any of them.',
    ],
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
      'the page of one approval',
      [view('x', { path: '/approvals/:id' })],
      'View "x": path "/approvals/:id" takes the library\'s approvals page (/approvals/{id}).',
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
        [view('a', { path: '/projects/:a' }), view('b', { path: '/projects/new' }), view('c', { path: '/:x/:y' })],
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

describe('matchView', () => {
  const project = view('project', { path: '/projects/:project', page: Nothing });
  const create = view('create', { path: '/projects/new', page: Nothing });
  const match = (views: ExpertsView[], pathname: string, search: URLSearchParams | string = '') => {
    const found = matchView(compileViews(views, PAGES), pathname, search);
    return found ? { id: found.view.id, params: found.params } : null;
  };

  it('matches a view\'s path and reads its params', () => {
    expect(match([runs], '/projects/p_1/runs')).toEqual({ id: 'runs', params: { project: 'p_1' } });
    expect(match([runs], '/projects/p_1')).toBeNull();
    expect(match([runs], '/projects/p_1/runs/more')).toBeNull();
    expect(match([runs], '/teams/p_1/runs')).toBeNull();
  });

  it('matches only views with a page', () => {
    expect(match([view('notes', { path: '/notes' })], '/notes')).toBeNull();
  });

  it('decodes each segment, and matches nothing on a malformed one', () => {
    expect(match([runs], '/projects/a%20b%2Fc/runs')?.params).toEqual({ project: 'a b/c' });
    expect(match([runs], '/projects/S%C3%A3o/runs')?.params).toEqual({ project: 'São' });
    expect(match([runs], '/projects/%E0%A4%A/runs')).toBeNull();
    expect(match([runs], '/projects/%/runs')).toBeNull();
    const accents = view('reports', { path: '/relatórios', page: Nothing });
    expect(match([accents], new URL('http://x/relatórios').pathname)?.id).toBe('reports');
  });

  it('matches nothing on an empty segment', () => {
    expect(match([runs], '/projects//runs')).toBeNull();
    expect(match([runs], '//projects/p/runs')).toBeNull();
  });

  it('trims trailing slashes', () => {
    expect(match([runs], '/projects/p_1/runs/')?.params).toEqual({ project: 'p_1' });
    expect(match([runs], '/projects/p_1/runs///')?.params).toEqual({ project: 'p_1' });
  });

  it('prefers a static segment to a param, in any order', () => {
    expect(match([project, create], '/projects/new')?.id).toBe('create');
    expect(match([create, project], '/projects/new')?.id).toBe('create');
    expect(match([project, create], '/projects/p_1')).toEqual({
      id: 'project',
      params: { project: 'p_1' },
    });
    const a = view('a', { path: '/:team/runs/:id', page: Nothing });
    const b = view('b', { path: '/:team/:kind/latest', page: Nothing });
    expect(match([b, a], '/t/runs/latest')?.id).toBe('a');
  });

  it('takes the query as optional params, the path\'s first', () => {
    expect(match([runs], '/projects/p_1/runs', '?status=failed&after=2026-12-01')?.params).toEqual({
      project: 'p_1',
      status: 'failed',
      after: '2026-12-01',
    });
    expect(match([runs], '/projects/p_1/runs', 'project=p_2&q=S%C3%A3o+Paulo')?.params).toEqual({
      project: 'p_1',
      q: 'São Paulo',
    });
    expect(
      match([runs], '/projects/p_1/runs', new URLSearchParams('status=a&status=b'))?.params,
    ).toEqual({ project: 'p_1', status: 'a' });
  });

  it('leaves the library\'s own params and empty values out', () => {
    expect(
      match(
        [runs],
        '/projects/p_1/runs',
        '?session=s&playbook=pb&case=c&consent_request=cr&status=',
      )?.params,
    ).toEqual({ project: 'p_1' });
  });

  it('keeps params named like an object\'s own keys', () => {
    expect(
      match([runs], '/projects/p_1/runs', '?toString=a&__proto__=b&constructor=c')?.params,
    ).toEqual(Object.fromEntries([['project', 'p_1'], ['toString', 'a'], ['__proto__', 'b'], ['constructor', 'c']]));
  });

  it('applies parse, and matches nothing when it rejects', () => {
    const parse = vi.fn((params: ViewParams) =>
      /^p_\d+$/.test(params.project ?? '') ? { project: params.project! } : null,
    );
    const checked = { ...runs, parse };
    expect(match([checked], '/projects/p_1/runs', '?junk=x')).toEqual({
      id: 'runs',
      params: { project: 'p_1' },
    });
    expect(parse).toHaveBeenCalledWith({ junk: 'x', project: 'p_1' });
    expect(match([checked], '/projects/..%2Fetc/runs')).toBeNull();
  });

  it('gives the URL to the most specific view even when its parse rejects', () => {
    const strict = { ...create, parse: () => null };
    expect(match([project, strict], '/projects/new')).toBeNull();
  });

  it('reads back what viewHref writes', () => {
    const params = { project: 'a b/c', q: 'São Paulo & co', status: 'failed' };
    const url = new URL(href(runs, params)!, 'http://x');
    expect(match([runs], url.pathname, url.searchParams)?.params).toEqual(params);
  });
});

describe('readPage', () => {
  const views = compileViews(
    [runs, view('report', { path: '/reports/:year', page: Nothing, parse: (p) => (/^\d{4}$/.test(p.year ?? '') ? p : null) })],
    PAGES,
  );
  const read = (location: string, paths = PAGES) => readPage(location, paths, views);

  it('lets an AI client\'s request to connect win on any path', () => {
    for (const path of ['/', '/data', '/projects/p/runs', '/nowhere']) {
      expect(read(`${path}?consent_request=cr_1`)).toEqual({ kind: 'consent', requestId: 'cr_1' });
    }
  });

  it('reads the library\'s pages', () => {
    expect(read('/?session=s_1')).toEqual({ kind: 'chat' });
    expect(read('/data?playbook=pb&case=c')).toEqual({ kind: 'data', playbookId: 'pb', caseId: 'c' });
    expect(read('/data/')).toEqual({ kind: 'data', playbookId: null, caseId: null });
    expect(read('/mcp')).toEqual({ kind: 'mcp' });
    expect(read('/accounts')).toEqual({ kind: 'accounts' });
    expect(read('/delete-account')).toEqual({ kind: 'delete-account' });
  });

  it('reads a view\'s page with its params', () => {
    expect(read('/projects/p%201/runs?status=failed&session=s_1')).toEqual({
      kind: 'view',
      viewId: 'runs',
      params: { project: 'p 1', status: 'failed' },
    });
  });

  it('is not found on any other path, and on params parse rejects', () => {
    expect(read('/nowhere')).toEqual({ kind: 'not-found' });
    expect(read('/projects/p/runs/extra')).toEqual({ kind: 'not-found' });
    expect(read('/reports/next')).toEqual({ kind: 'not-found' });
    expect(read('//evil.example/x')).toEqual({ kind: 'not-found' });
  });

  it('shows the chat only at paths.chat', () => {
    const paths = { ...PAGES, chat: '/app' };
    expect(read('/app/', paths)).toEqual({ kind: 'chat' });
    expect(read('/', paths)).toEqual({ kind: 'not-found' });
    expect(read('/app/x', paths)).toEqual({ kind: 'not-found' });
  });

  it('is the chat on any other path where the app routes the chat itself', () => {
    expect(readPage('/sessions/s_1', PAGES, views, 'chat')).toEqual({ kind: 'chat' });
    expect(readPage('/reports/next', PAGES, views, 'chat')).toEqual({ kind: 'chat' });
    expect(readPage('/reports/2026', PAGES, views, 'chat')).toEqual({
      kind: 'view',
      viewId: 'report',
      params: { year: '2026' },
    });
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

  it('reads a path no page has as not found, or as the chat with sessionId', () => {
    window.history.replaceState(null, '', '/sessions/s_1');
    const own = renderHook(() => useExperts(), { wrapper: wrapper([runs]) });
    expect(own.result.current.page).toEqual({ kind: 'not-found' });
    own.unmount();
    const routed = renderHook(() => useExperts(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ExpertsProvider sessionId="s_1" onSelectSession={() => {}} views={[runs]}>
          {children}
        </ExpertsProvider>
      ),
    });
    expect(routed.result.current.page).toEqual({ kind: 'chat' });
    const pushState = vi.spyOn(window.history, 'pushState');
    routed.result.current.selectSession('s_2');
    expect(pushState).not.toHaveBeenCalled();
    pushState.mockRestore();
  });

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
    // Nothing to show: what is open stays.
    act(() => result.current.openPanel('runs', {}));
    act(() => result.current.openPanel('page-only', { a: '1' }));
    act(() => result.current.openPanel('unknown'));
    expect(result.current.sidePanel).toEqual({ viewId: 'runs', params: { project: 'p_1' } });
    act(() => result.current.closePanel());
    expect(result.current.sidePanel).toBeNull();
  });
});
