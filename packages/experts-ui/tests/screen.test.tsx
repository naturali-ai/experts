// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, ExpertsProvider, useExperts, type ExpertsView } from '../src/react/index.js';

const ORIGIN = window.location.origin;

const runs: ExpertsView = {
  id: 'runs',
  title: 'Runs',
  path: '/projects/:project/runs',
  panel: () => null,
  page: () => null,
  label: ({ project }) => `Runs of ${project}`,
};

let experts: ReturnType<typeof useExperts>;
const Probe = () => {
  const value = useExperts();
  useEffect(() => {
    experts = value;
  });
  return null;
};

let bodies: unknown[];
let turnStatus: number;
let stream: ReadableStreamDefaultController<Uint8Array> | null;
let held: boolean;

const answer = `[Alpha](${ORIGIN}/projects/p_1/runs) and [Beta](${ORIGIN}/projects/p_2/runs)`;

beforeEach(() => {
  window.history.replaceState(null, '', '/?session=sess_ana');
  bodies = [];
  turnStatus = 200;
  stream = null;
  held = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      if (init?.method === 'POST') {
        bodies.push(JSON.parse(init.body as string));
        if (held) {
          return new Response(new ReadableStream({ start: (c) => void (stream = c) }), { status: 200 });
        }
        return turnStatus === 200
          ? new Response('event: done\ndata: {"status":"completed"}\n\n', { status: 200 })
          : json({ error: { code: 'QUOTA_EXCEEDED', message: 'Wait.' } }, turnStatus);
      }
      if (input.endsWith('/messages')) {
        return json({ messages: [{ id: 'm', role: 'assistant', content: answer }] });
      }
      return json({}, 401);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = async (shareScreen = true) => {
  render(
    <ExpertsProvider views={[runs]} shareScreen={shareScreen}>
      <Probe />
      <Chat />
    </ExpertsProvider>,
  );
  await screen.findByRole('link', { name: 'Beta' });
};

const tray = () => screen.queryByRole('list', { name: 'Sent with the message' });
const inTray = () =>
  tray() ? within(tray()!).getAllByRole('listitem').map((item) => item.textContent) : [];
const say = (text: string) =>
  userEvent.type(screen.getByLabelText('Message'), `${text}{Enter}`);
const view = (project: string) => ({ view: 'runs', params: { project } });

describe('the screen a message carries', () => {
  it('sends nothing and offers nothing unless the app shares it', async () => {
    await show(false);
    act(() => experts.openPanel('runs', { project: 'p_1' }));
    expect(tray()).toBeNull();
    expect(screen.queryByRole('button', { name: /to the message/ })).toBeNull();
    await say('Hi');
    expect(bodies).toEqual([{ message: 'Hi' }]);
  });

  it('sends the open view and the ones added, then starts over', async () => {
    const user = userEvent.setup();
    await show();
    act(() => experts.openPanel('runs', { project: 'p_1' }));
    expect(inTray()).toEqual(['Runs of p_1']);
    const sent = screen.getByRole('button', { name: 'Alpha goes with the message' });
    expect((sent as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Add Beta to the message' }));
    expect(inTray()).toEqual(['Runs of p_1', 'Beta']);

    await say('Compare');
    expect(bodies).toEqual([
      { message: 'Compare', screen: { open: view('p_1'), attached: [view('p_2')] } },
    ]);
    await waitFor(() => expect(inTray()).toEqual(['Runs of p_1']));
  });

  it('leaves the open view out until a view is opened again', async () => {
    const user = userEvent.setup();
    await show();
    act(() => experts.openPanel('runs', { project: 'p_1' }));
    await user.click(screen.getByRole('button', { name: 'Remove Runs of p_1 from the message' }));
    expect(tray()).toBeNull();
    await say('One');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy());
    expect(tray()).toBeNull();
    act(() => experts.openPanel('runs', { project: 'p_1' }));
    expect(inTray()).toEqual(['Runs of p_1']);
    expect(bodies).toEqual([{ message: 'One', screen: { open: null, attached: [] } }]);
  });

  it('gives the added views back when the message is refused', async () => {
    const user = userEvent.setup();
    turnStatus = 429;
    await show();
    await user.click(screen.getByRole('button', { name: 'Add Beta to the message' }));
    await say('Hi');
    await screen.findByRole('alert');
    expect(inTray()).toEqual(['Beta']);
  });

  it('carries at most ten added views, and none too large to send', async () => {
    await show();
    act(() => {
      for (let index = 10; index < 25; index += 1) experts.screen!.attach('runs', { project: `p_${index}` });
    });
    expect(inTray()).toHaveLength(10);
    const add = screen.getByRole('button', { name: 'Add Beta to the message' });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    expect(experts.screen!.stateOf('runs', { project: 'x'.repeat(600) })).toBe('unavailable');
  });
});

describe('the conversation’s scroll', () => {
  it('follows the answer only while the person is at the end', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const markerAt = (top: number) =>
      rect.mockImplementation(function (this: Element) {
        return { top: this.className === 'experts-chat__end' ? top : 0, bottom: 500 } as DOMRect;
      });
    const write = async (text: string) => {
      const data = JSON.stringify({ text });
      stream!.enqueue(new TextEncoder().encode(`event: text\ndata: ${data}\n\n`));
      await screen.findByText(new RegExp(text.trim()));
    };
    held = true;
    try {
      await show();
      const box = document.querySelector('.experts-chat__scroll')!;
      const scrollTo = (top: number) => {
        markerAt(top);
        box.dispatchEvent(new Event('scroll'));
        scrolled.mockClear();
      };
      scrollTo(900);
      await say('Hi'); // sending goes back to the end
      await waitFor(() => expect(stream).toBeTruthy());
      expect(scrolled).toHaveBeenCalled();

      scrollTo(900); // up, to read
      await write('first');
      expect(scrolled).not.toHaveBeenCalled();
      scrollTo(520); // back near the end
      await write(' second');
      expect(scrolled).toHaveBeenCalled();

      scrollTo(900);
      act(() => experts.selectSession('sess_bia')); // another conversation opens at its end
      await waitFor(() => expect(scrolled).toHaveBeenCalled());
    } finally {
      rect.mockRestore();
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });
});
