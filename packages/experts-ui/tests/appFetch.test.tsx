// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, ExpertsProvider, SessionList, SignIn, useExperts } from '../src/react/index.js';

const BASE = 'https://api.example.com/v1/assistant';
const ANA = { id: 'actor_ana', email: 'ana@example.com', name: null };
const SESSION = {
  id: 'sess_1',
  name: 'Projects',
  status: 'open',
  created_at: '2026-01-01T00:00:00Z',
  last_activity_at: '2026-01-01T00:00:00Z',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const stream = () =>
  new Response(
    'event: text\ndata: {"text":"Two projects."}\n\nevent: done\ndata: {"message":{"id":"m2","role":"assistant","content":"Two projects."}}\n\n',
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );

type Call = { url: string; method: string; authorization: string | null };

let calls: Call[];
let signedIn: boolean;
let globalFetch: ReturnType<typeof vi.fn>;

const appFetch = (token: string) => async (url: string, init: RequestInit) => {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const method = init.method ?? 'GET';
  calls.push({ url, method, authorization: headers.get('Authorization') });
  const path = url.replace(`${BASE}/`, '');
  if (path === 'session') return json(200, { actor: signedIn ? ANA : null });
  if (!signedIn) return json(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in.' } });
  if (path === 'chat/sessions') return json(200, { sessions: [SESSION], next_cursor: null });
  if (path === 'chat/sessions/sess_1/messages') {
    return method === 'POST' ? stream() : json(200, { messages: [], generating: false });
  }
  return json(404, { error: { code: 'NOT_FOUND', message: 'No such route.' } });
};

const paths = () => calls.map((call) => `${call.method} ${call.url.replace(`${BASE}/`, '')}`);

const Status = () => <output>{useExperts().auth.status}</output>;

const App = (props: { token: string }) => (
  <ExpertsProvider
    basePath={BASE}
    fetch={appFetch(props.token)}
    sessionId="sess_1"
    onSelectSession={() => {}}
  >
    <Status />
    <SessionList />
    <Chat />
  </ExpertsProvider>
);

beforeEach(() => {
  calls = [];
  signedIn = true;
  globalFetch = vi.fn(async () => json(500, {}));
  vi.stubGlobal('fetch', globalFetch);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the app’s own fetch', () => {
  it('sends every call, the streamed turn included', async () => {
    const user = userEvent.setup();
    render(<App token="one" />);
    await screen.findByText('Projects');
    await user.type(await screen.findByRole('textbox'), 'Which projects?{Enter}');
    await screen.findByText('Two projects.');

    expect(paths()).toEqual(
      expect.arrayContaining([
        'GET session',
        'GET chat/sessions',
        'GET chat/sessions/sess_1/messages',
        'POST chat/sessions/sess_1/messages',
      ]),
    );
    expect(calls.every((call) => call.authorization === 'Bearer one')).toBe(true);
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it('uses the fetch of the latest render, and reads nothing again for a new one', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<App token="one" />);
    await screen.findByText('Projects');
    const box = await screen.findByRole('textbox');
    const before = calls.length;

    rerender(<App token="two" />);
    expect(calls).toHaveLength(before);

    await user.type(box, 'Which projects?{Enter}');
    await screen.findByText('Two projects.');
    expect(calls.length).toBeGreaterThan(before);
    expect(calls.slice(before).every((call) => call.authorization === 'Bearer two')).toBe(true);
  });

  it('signs the person out when a call answers 401 and the session is gone', async () => {
    const user = userEvent.setup();
    render(<App token="one" />);
    await screen.findByText('Projects');
    const box = await screen.findByRole('textbox');
    signedIn = false;
    await user.type(box, 'Which projects?{Enter}');

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('signed-out'));
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it('serves <SignIn/> and <Chat/> on their own', async () => {
    render(
      <>
        <SignIn basePath={BASE} fetch={appFetch('one')} />
        <Chat basePath={BASE} fetch={appFetch('one')} />
      </>,
    );
    await waitFor(() =>
      expect(paths()).toEqual(expect.arrayContaining(['GET session', 'GET chat/session'])),
    );
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it('is reached from one module: no other calls the network', () => {
    const root = join(import.meta.dirname, '../src/react');
    const callers = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) => /(^|[^.\w])fetch\(|(window|globalThis)\.fetch|XMLHttpRequest|EventSource/.test(readFileSync(join(root, file), 'utf8')));
    expect(callers).toEqual([]);
  });
});
