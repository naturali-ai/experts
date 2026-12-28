// @vitest-environment jsdom
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BootSettings } from '../src/boot/contract.js';
import { start } from '../src/boot/start.js';
import { defineApp } from '../src/react/index.js';

const SCREENS = '/app/screens/abc/app.js';

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  window.history.replaceState(null, '', '/app');
  document.body.innerHTML = '';
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) =>
      Response.json(
        input === '/app/api/experts/session'
          ? { actor: { id: 'actor_ana', email: 'ana@example.com' } }
          : input === '/app/api/experts/chat/sessions'
            ? { sessions: [], next_cursor: null }
            : {},
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settings: BootSettings = {
  basePath: '/app/api/experts',
  mount: '/app',
  paths: { chat: '/app', data: '/app/data' },
  initialLocale: 'en',
};

const Note = () => <p>The note</p>;

const app = defineApp({
  views: [{ id: 'note', title: 'Note', path: '/note', page: Note }],
  messages: { en: { 'experts.shell.brand': 'Bundle', 'experts.shell.newSession': 'Begin' } },
});

const open = async (own: BootSettings, load?: (url: string) => Promise<unknown>) => {
  const root = document.createElement('div');
  root.dataset.expertsApp = JSON.stringify({ ...settings, ...own });
  document.body.append(root);
  await act(() => start(root, load));
  return root;
};

const composer = () => document.querySelector('textarea');

describe('boot', () => {
  it('renders the plain app from the settings', async () => {
    const load = vi.fn();
    await open({ messages: { en: { 'experts.shell.brand': 'Record' } } }, load);
    await vi.waitFor(() => expect(composer()).not.toBeNull());
    expect(document.body.textContent).toContain('Record');
    expect(load).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("speaks the settings' language", async () => {
    const root = await open({ initialLocale: 'pt-BR' });
    await vi.waitFor(() => expect(root.querySelector('[lang="pt-BR"]')).not.toBeNull());
  });

  it('ignores a key that is no setting', async () => {
    const unknown = { className: 'unknown', app: { className: 'unknown' } };
    const root = await open({ ...settings, ...unknown });
    await vi.waitFor(() => expect(composer()).not.toBeNull());
    expect(root.querySelector('.unknown')).toBeNull();
  });

  it('renders the views of the bundle under the mount', async () => {
    window.history.replaceState(null, '', '/app/note');
    const load = vi.fn(async () => ({ default: app }));
    await open({ screens: SCREENS }, load);
    await vi.waitFor(() => expect(document.body.textContent).toContain('The note'));
    expect(load).toHaveBeenCalledWith(new URL(SCREENS, document.baseURI).href);
  });

  it("puts the settings' messages over the bundle's, text by text", async () => {
    await open(
      { screens: SCREENS, messages: { en: { 'experts.shell.brand': 'Record' } } },
      async () => ({ default: app }),
    );
    await vi.waitFor(() => expect(composer()).not.toBeNull());
    expect(document.body.textContent).toContain('Record');
    expect(document.body.textContent).not.toContain('Bundle');
    expect(document.body.textContent).toContain('Begin');
  });

  const broken: [string, () => Promise<unknown>, string][] = [
    ['does not load', () => Promise.reject(new Error('404')), '404'],
    ['has no default export', async () => ({ app }), 'default export'],
    ['exports a component', async () => ({ default: Note }), 'default export'],
    ['exports an element', async () => ({ default: <Note /> }), 'default export'],
    ['exports a list', async () => ({ default: [app] }), 'default export'],
    [
      'has a view the provider refuses',
      async () => ({ default: { ...app, views: [{ id: 'x', title: 'X', path: 'x', page: Note }] } }),
      'must start with "/"',
    ],
    [
      "has a view on the library's page",
      async () => ({
        default: { ...app, views: [{ id: 'x', title: 'X', path: '/data', page: Note }] },
      }),
      "takes the library's data page",
    ],
    ['has views that are no list', async () => ({ default: { views: 1 } }), 'views'],
  ];

  it.each(broken)('renders the chat, and logs, when the bundle %s', async (_, load, logged) => {
    await open({ screens: SCREENS }, load);
    await vi.waitFor(() => expect(composer()).not.toBeNull());
    expect(error.mock.calls.flat().map(String).join('\n')).toContain(logged);
  });

  it.each([
    ['no JSON', 'nope'],
    ['no object', '"text"'],
    ['nothing', ''],
  ])('names the attribute when it holds %s', async (_, value) => {
    const root = document.createElement('div');
    root.dataset.expertsApp = value;
    await expect(start(root)).rejects.toThrow('data-experts-app');
  });
});
