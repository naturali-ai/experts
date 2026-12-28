// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, ExpertsProvider, useExperts, type ExpertsView } from '../src/react/index.js';

const ORIGIN = window.location.origin;

const runs: ExpertsView = {
  id: 'runs',
  title: 'Runs',
  path: '/projects/:project/runs',
  panel: () => null,
  page: () => null,
};

let experts: ReturnType<typeof useExperts>;
const Probe = () => {
  const value = useExperts();
  useLayoutEffect(() => {
    experts = value;
  });
  return null;
};

let stream: ReadableStreamDefaultController<Uint8Array> | null;

const answer = `[Alpha](${ORIGIN}/projects/p_1/runs) and [Beta](${ORIGIN}/projects/p_2/runs)`;

beforeEach(() => {
  window.history.replaceState(null, '', '/?session=sess_ana');
  stream = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      if (init?.method === 'POST') {
        return new Response(new ReadableStream({ start: (c) => void (stream = c) }), { status: 200 });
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

const show = async () => {
  render(
    <ExpertsProvider views={[runs]}>
      <Probe />
      <Chat />
    </ExpertsProvider>,
  );
  await screen.findByRole('link', { name: 'Beta' });
};

const say = (text: string) =>
  userEvent.type(screen.getByLabelText('Message'), `${text}{Enter}`);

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
