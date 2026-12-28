// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, useChat } from '../src/react/index.js';
import { createExpertsHandler } from '../src/server/index.js';
import { createKeyedNaturali } from './keyedNaturali.js';

const ORIGIN = 'https://app.example.com';

type Way = 'resend' | 'lose' | 'cut';

let naturali: ReturnType<typeof createKeyedNaturali>;
/** What happens on the way to the next POST of a path; every other one arrives once. */
let ways: { path: RegExp; way: Way }[];

const asked = (index = 0) =>
  naturali.sessions[index]?.messages.filter((message) => message.role === 'user') ?? [];
const turns = (index = 0) => naturali.sessions[index]?.turns ?? [];

beforeEach(async () => {
  naturali = createKeyedNaturali();
  ways = [];
  const { handler } = createExpertsHandler({
    apiKey: 'nat_sk_test',
    projectId: 'proj_1',
    sessionSecret: 's'.repeat(32),
    expertId: 'exp_1',
    fetch: naturali.fetch,
  });
  const serve = (path: string, init: { method: string; body?: string }, cookie: string) =>
    handler(
      new Request(`${ORIGIN}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
      }),
    );
  const signedIn = await serve(
    '/api/experts/sign-in/verify',
    { method: 'POST', body: JSON.stringify({ email: 'ana@example.com', code: '1' }) },
    '',
  );
  const cookie = signedIn.headers.get('set-cookie')?.split(';')[0] ?? '';
  vi.stubGlobal('fetch', async (path: string, init: { method?: string; body?: string } = {}) => {
    const { method = 'GET', body } = init;
    const deliver = () => serve(path, { method, body }, cookie);
    const index = method === 'POST' ? ways.findIndex((item) => item.path.test(path)) : -1;
    const [met] = index === -1 ? [] : ways.splice(index, 1);
    if (!met) return deliver();
    const first = await deliver();
    if (met.way === 'lose') throw new TypeError('Failed to fetch');
    if (met.way === 'cut') {
      return new Response('', { headers: { 'Content-Type': 'text/event-stream' } });
    }
    await first.text();
    for (let resent = 0; resent < 5; resent += 1) await (await deliver()).text();
    return deliver();
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const openChat = async () => {
  const view = renderHook(() => useChat());
  await vi.waitFor(() => expect(view.result.current.status).toBe('ready'));
  return {
    chat: () => view.result.current,
    send: (text: string) => act(() => view.result.current.send(text)),
    newConversation: () => act(() => view.result.current.newConversation()),
  };
};

const said = (messages: { role: string; content: string }[]) =>
  messages.map((message) => `${message.role}: ${message.content}`);

describe('a request the browser sends again', () => {
  it('opens one conversation, with one message and one turn', async () => {
    ways = [
      { path: /chat\/sessions$/, way: 'resend' },
      { path: /messages$/, way: 'resend' },
    ];
    const user = userEvent.setup();
    render(<Chat />);
    await user.type(await screen.findByLabelText('Message'), 'What next?{Enter}');
    expect(await screen.findByText('Answer 1.')).toBeTruthy();
    expect(screen.getAllByText('What next?')).toHaveLength(1);
    expect(naturali.sessions).toHaveLength(1);
    expect(asked()).toHaveLength(1);
    expect(turns()).toHaveLength(1);
  });

  it('opens one new conversation', async () => {
    const { newConversation } = await openChat();
    ways = [{ path: /chat\/sessions$/, way: 'resend' }];
    expect(await newConversation()).toBe(true);
    expect(naturali.sessions).toHaveLength(1);
  });
});

describe('the same thing done again on purpose', () => {
  it('says the same text in a new turn', async () => {
    const { chat, send } = await openChat();
    expect(await send('Yes')).toBe(true);
    expect(await send('Yes')).toBe(true);
    expect(said(chat().messages)).toEqual([
      'user: Yes',
      'assistant: Answer 1.',
      'user: Yes',
      'assistant: Answer 2.',
    ]);
    expect(turns()).toHaveLength(2);
  });

  it('opens another conversation', async () => {
    const { newConversation } = await openChat();
    await newConversation();
    await newConversation();
    expect(naturali.sessions).toHaveLength(2);
  });
});

describe('a person’s retry after a failure', () => {
  it('goes on in the conversation whose opening was not answered', async () => {
    const { chat, send } = await openChat();
    ways = [{ path: /chat\/sessions$/, way: 'lose' }];
    expect(await send('Hi')).toBe(false);
    expect(chat().error?.code).toBe('NETWORK_ERROR');
    expect(await send('Hi')).toBe(true);
    expect(naturali.sessions).toHaveLength(1);
  });

  it('opens a conversation of its own when the text changed', async () => {
    const { chat, send } = await openChat();
    ways = [{ path: /chat\/sessions$/, way: 'lose' }];
    await send('Hi');
    expect(await send('Hello')).toBe(true);
    expect(chat().error).toBeNull();
    expect(said(chat().messages)).toEqual(['user: Hello', 'assistant: Answer 1.']);
  });

  it('answers the same message in a new turn once the turn failed', async () => {
    const { chat, send } = await openChat();
    naturali.outcomes.push('failed', 'failed');
    expect(await send('Hi')).toBe(false);
    expect(await send('Hi')).toBe(false);
    expect(said(chat().messages)).toEqual(['user: Hi']);
    expect(await send('Hi')).toBe(true);
    expect(said(chat().messages)).toEqual(['user: Hi', 'assistant: Answer 3.']);
    expect(asked()).toHaveLength(1);
    expect(turns()).toHaveLength(3);
  });

  it('answers the same message once a refused turn may run', async () => {
    const { chat, send } = await openChat();
    naturali.outcomes.push('unpayable');
    expect(await send('Hi')).toBe(false);
    expect(chat().error?.code).toBe('ACTOR_SPEND_UNPAYABLE');
    expect(await send('Hi')).toBe(true);
    expect(said(chat().messages)).toEqual(['user: Hi', 'assistant: Answer 1.']);
    expect(turns()).toHaveLength(1);
  });

  it('shows the message once while the answer is on its way', async () => {
    const { chat, send } = await openChat();
    naturali.outcomes.push('failed');
    await send('Hi');
    let sent: Promise<boolean> | undefined;
    act(() => {
      sent = chat().send('Hi');
    });
    expect(chat().pending).toBe(true);
    expect(said(chat().messages)).toEqual(['user: Hi']);
    await act(async () => void (await sent));
  });

  it('finds the answer of a retry whose stream was cut', async () => {
    const { chat, send } = await openChat();
    naturali.outcomes.push('failed');
    await send('Hi');
    ways = [{ path: /messages$/, way: 'cut' }];
    expect(await send('Hi')).toBe(true);
    expect(chat().error).toBeNull();
    expect(said(chat().messages)).toEqual(['user: Hi', 'assistant: Answer 2.']);
  });

  it('says another text as a new message', async () => {
    const { send } = await openChat();
    naturali.outcomes.push('failed');
    await send('Hi');
    expect(await send('Hello')).toBe(true);
    expect(asked().map((message) => message.content)).toEqual(['Hi', 'Hello']);
  });

  it('is not one when the message was answered since', async () => {
    const { send } = await openChat();
    naturali.outcomes.push('failed');
    await send('Yes');
    await send('Yes');
    await send('Yes');
    expect(asked()).toHaveLength(2);
    expect(turns()).toHaveLength(3);
  });
});

it('makes its keys on a page without `crypto.randomUUID`', async () => {
  const { send } = await openChat();
  vi.stubGlobal('crypto', {
    subtle: crypto.subtle,
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  await send('Hi');
  const key = naturali.sessions[0]?.key;
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  await send('Bye');
  expect(new Set(asked().map((message) => message.key)).size).toBe(2);
});
