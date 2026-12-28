// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp, useSessionCase, type CaseField, type CaseView } from '../src/react/index.js';

const field = (name: string, own: Partial<CaseField> = {}): CaseField => ({
  name,
  title: null,
  description: null,
  type: 'string',
  format: null,
  options: null,
  minimum: null,
  maximum: null,
  pattern: null,
  required: true,
  manual: true,
  editable: true,
  value: null,
  revision: null,
  ...own,
});

const collect = (id: string, fields: CaseField[]): CaseView['nodes'][number] => ({
  id,
  title: null,
  kind: 'collect',
  state: 'blocked',
  final: false,
  missing: [],
  fields,
  output: null,
  presentation: null,
  upstream: null,
  decision_id: null,
  decision_expired: false,
});

const caseOf = (id: string, playbook: string, nodes: CaseView['nodes']): CaseView => ({
  id,
  playbook_id: playbook,
  subject: null,
  created_at: null,
  updated_at: null,
  paused: null,
  nodes,
});

let actor: string;
let cases: Record<string, CaseView>;
let at: string | null;
/** The cases changed since the conversation started. */
let moved: string[];
let sent: string[];
let writes: { name: string; value: unknown; expected_revision: number | null }[];
let refusal: { status: number; code: string } | null;
/** What the Expert does during a turn. */
let onTurn: () => void;
let holdTurn: Promise<void> | null;
/** Whether naturali runs a turn no one here started. */
let generating: boolean;
/** Whether the person can pay when they continue a case. */
let payable: boolean;
let resumed: string[];

const answer = (caseId: string, name: string, value: unknown) => {
  for (const node of cases[caseId]!.nodes) {
    for (const item of node.fields) {
      if (item.name === name) Object.assign(item, { value, revision: (item.revision ?? 0) + 1 });
    }
  }
};

const read = (id: string) => {
  const view = structuredClone(cases[id]!);
  for (const node of view.nodes) {
    if (node.kind !== 'collect') continue;
    node.missing = node.fields
      .filter((item) => item.required && item.manual && item.value === null)
      .map((item) => item.name);
    node.state = node.missing.length ? 'blocked' : 'done';
  }
  return view;
};

const playbook = (id: string, name: string, entry: boolean) => ({
  id,
  name,
  description: null,
  entry,
  per_actor: true,
  subject: null,
});

beforeEach(() => {
  window.history.replaceState(null, '', '/?session=sess_1');
  window.localStorage.clear();
  window.sessionStorage.clear();
  const many = Array.from({ length: 30 }, (_, index) => field(`field_${index + 1}`));
  cases = {
    case_1: caseOf('case_1', 'pbk_1', [
      collect('contract', [...many, field('notes', { required: false })]),
      collect('hours', [field('overtime', { type: 'number' })]),
    ]),
    case_2: caseOf('case_2', 'pbk_2', [collect('period', [field('first_day')])]),
  };
  actor = 'actor_ana';
  at = 'case_1';
  moved = ['case_1'];
  sent = [];
  writes = [];
  refusal = null;
  onTurn = () => {};
  holdTurn = null;
  generating = false;
  payable = true;
  resumed = [];
  const session = {
    id: 'sess_1',
    name: 'Severance',
    status: 'open',
    created_at: '2026-12-10T10:00:00.000Z',
    last_activity_at: null,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = input.replace('/api/experts/', '');
      const body = init?.body ? JSON.parse(init.body as string) : null;
      if (path === 'session') return Response.json({ actor: { id: actor, email: null } });
      if (path === 'chat/sessions') return Response.json({ sessions: [session], next_cursor: null });
      if (path === 'data/playbooks') {
        return Response.json({
          playbooks: [playbook('pbk_1', 'severance', true), playbook('pbk_2', 'vacation', false)],
        });
      }
      if (path === 'chat/sessions/sess_1/case') {
        return Response.json({
          case: at && { playbook_id: cases[at]!.playbook_id, case_id: at },
        });
      }
      if (path === 'chat/sessions/sess_1/cases') {
        return Response.json({ cases: moved.map((id) => ({ ...cases[id]!, nodes: undefined })) });
      }
      if (path === 'chat/sessions/sess_1/messages') {
        if (init?.method !== 'POST') return Response.json({ messages: [], generating });
        sent.push(body.message);
        onTurn();
        await holdTurn;
        return new Response('event: done\ndata: {"status":"completed"}\n\n', {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      const [, stopped] = path.match(/cases\/(\w+)\/resume$/) ?? [];
      if (stopped) {
        resumed.push(stopped);
        if (refusal) {
          const { status, code } = refusal;
          refusal = null;
          return Response.json({ error: { code, message: code } }, { status });
        }
        if (payable) cases[stopped]!.paused = null;
        return Response.json({ case: read(stopped) });
      }
      const [, caseId, write] = path.match(/cases\/(\w+)(\/inputs)?$/) ?? [];
      if (!caseId) return Response.json({}, { status: 404 });
      if (write) {
        writes.push(...body.inputs);
        if (refusal) {
          const { status, code } = refusal;
          refusal = null;
          return Response.json({ error: { code, message: code } }, { status });
        }
        for (const item of body.inputs) answer(caseId, item.name, item.value);
      }
      return Response.json({ case: read(caseId) });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const panel = async () => {
  await screen.findByText(/^\d+ of 31 answers$/);
  return screen.getByRole('region', { name: 'Severance' });
};
const say = async (user: ReturnType<typeof userEvent.setup>, message: string) => {
  await user.type(screen.getByPlaceholderText('Write a message'), `${message}{Enter}`);
};

describe('the case beside the chat', () => {
  it('opens the next few fields, not the whole playbook', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    expect(within(side).getAllByRole('textbox')).toHaveLength(4);
    expect(within(side).getByText('0 of 31 answers')).toBeTruthy();
    expect(within(side).getByText('○ 1 step to go')).toBeTruthy();

    await user.click(within(side).getByRole('button', { name: 'Show 27 more fields of this step' }));
    expect(within(side).getAllByRole('textbox')).toHaveLength(31);
  });

  it('counts only what is asked, not a value another step answers', async () => {
    cases.case_1!.nodes.push(
      collect('order', [field('field_1', { manual: false, editable: false })]),
    );
    render(<ExpertsApp />);
    const side = await screen.findByRole('region', { name: 'Severance' });
    expect(await within(side).findByText('0 of 31 answers')).toBeTruthy();
  });

  it('saves a field as it is left, without a turn, and continues when the person asks', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    expect(within(side).queryByRole('button', { name: 'Continue' })).toBeNull();

    await user.type(within(side).getByLabelText('Field 1'), 'one');
    expect(writes).toEqual([]);
    await user.tab();
    expect(await within(side).findByText('1 answer saved')).toBeTruthy();
    expect(writes).toEqual([
      { node_id: 'contract', name: 'field_1', value: 'one', expected_revision: null },
    ]);
    // The person goes on in the next field, and the one saved stays in place.
    expect(document.activeElement).toBe(within(side).getByLabelText('Field 2'));
    expect((within(side).getByLabelText('Field 1') as HTMLInputElement).value).toBe('one');
    expect(within(side).getByLabelText('Field 5')).toBeTruthy();
    expect(sent).toEqual([]);

    await user.click(within(side).getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(sent).toEqual(['I answered beside the chat: Field 1. Let’s continue.']));
    await waitFor(() => expect(within(side).queryByRole('button', { name: 'Continue' })).toBeNull());
    expect(within(side).queryByLabelText('Field 1')).toBeNull();
  });

  it('keeps the answers to hand over while the details are closed', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    await user.type(within(await panel()).getByLabelText('Field 1'), 'one{Enter}');
    await screen.findByText('1 answer saved');
    const toggle = screen.getByRole('button', { name: 'Details' });
    await user.click(toggle);
    expect(screen.queryByText('1 answer saved')).toBeNull();
    await user.click(toggle);
    expect(await screen.findByText('1 answer saved')).toBeTruthy();
  });

  it('keeps them through a reload onto a running turn, and hands them over after it', async () => {
    const user = userEvent.setup();
    const first = render(<ExpertsApp />);
    await user.type(within(await panel()).getByLabelText('Field 1'), 'one{Enter}');
    await screen.findByText('1 answer saved');
    first.unmount();

    generating = true;
    render(<ExpertsApp />);
    const go = await screen.findByRole('button', { name: 'Continue' });
    await waitFor(() => expect(go).toHaveProperty('disabled', true));
    generating = false;
    await waitFor(() => expect(go).toHaveProperty('disabled', false), { timeout: 3_000 });
    await user.click(go);
    await waitFor(() =>
      expect(sent).toEqual(['I answered beside the chat: Field 1. Let’s continue.']),
    );
  });

  it('keeps the answers to hand over when the page reloads, until they are handed over', async () => {
    const user = userEvent.setup();
    const first = render(<ExpertsApp />);
    await user.type(within(await panel()).getByLabelText('Field 1'), 'one{Enter}');
    await screen.findByText('1 answer saved');
    first.unmount();

    const again = render(<ExpertsApp />);
    await user.type(within(await panel()).getByLabelText('Field 2'), 'two{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(sent).toEqual(['I answered beside the chat: Field 1, Field 2. Let’s continue.']),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull());
    again.unmount();

    render(<ExpertsApp />);
    await panel();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('never hands over the answers of the person signed in before', async () => {
    const user = userEvent.setup();
    const first = render(<ExpertsApp />);
    await user.type(within(await panel()).getByLabelText('Field 1'), 'one{Enter}');
    await screen.findByText('1 answer saved');
    first.unmount();
    expect(Object.values(window.sessionStorage).join()).not.toContain('one');

    actor = 'actor_bia';
    render(<ExpertsApp />);
    await panel();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('shows what the Expert writes and follows it into another playbook', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    onTurn = () => answer('case_1', 'field_2', 'from the chat');
    await say(user, 'It is two');
    await waitFor(() =>
      expect((within(side).getByLabelText('Field 2') as HTMLInputElement).value).toBe('from the chat'),
    );
    expect(within(side).queryByRole('button', { name: 'Continue' })).toBeNull();

    onTurn = () => {
      at = 'case_2';
    };
    await say(user, 'And my vacation?');
    const other = await screen.findByRole('region', { name: 'Vacation' });
    expect(within(other).getByLabelText('First day')).toBeTruthy();
  });

  const toVacation = () => {
    at = 'case_2';
    moved = ['case_1', 'case_2'];
  };

  it('stays on the case the person is answering when the Expert moves, and says so', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    let finish = () => {};
    holdTurn = new Promise((resolve) => {
      finish = resolve;
    });
    await say(user, 'And my vacation?');
    await user.type(within(side).getByLabelText('Field 1'), 'half');
    toVacation();
    finish();
    await screen.findByText('The expert is on Vacation now.');
    expect((screen.getByLabelText('Field 1') as HTMLInputElement).value).toBe('half');
    expect(writes).toEqual([]);

    // Going there saves what was typed, in the case it was typed in.
    await user.click(screen.getByRole('button', { name: 'Go there' }));
    expect(await screen.findByLabelText('First day')).toBeTruthy();
    expect(writes).toEqual([
      { node_id: 'contract', name: 'field_1', value: 'half', expected_revision: null },
    ]);
    expect(cases.case_1!.nodes[0]!.fields[0]!.value).toBe('half');
    expect(screen.queryByText('The expert is on Vacation now.')).toBeNull();
    expect(await screen.findByText('1 answer saved in Severance')).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(sent.at(-1)).toBe(
        'I answered beside the chat: Field 1 (Severance). Let’s continue.',
      ),
    );
  });

  it('follows the Expert once the person has left the fields', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    await user.type(within(side).getByLabelText('Field 1'), 'one{Enter}');
    await within(side).findByText('1 answer saved');
    onTurn = toVacation;
    await user.click(within(side).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByLabelText('First day')).toBeTruthy();
    expect(screen.queryByText(/The expert is on/)).toBeNull();
  });

  it('lets the person go back to another case of the conversation, until the Expert moves', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    await panel();
    expect(screen.queryByRole('button', { name: /This conversation/ })).toBeNull();
    onTurn = toVacation;
    await say(user, 'And my vacation?');
    await screen.findByLabelText('First day');

    const open = () => user.click(screen.getByRole('button', { name: 'This conversation (2)' }));
    await screen.findByRole('button', { name: 'This conversation (2)' });
    await open();
    expect(screen.getByRole('button', { name: /^Vacation/, current: true }).textContent).toContain(
      'the expert is here',
    );
    await user.click(screen.getByRole('button', { name: 'Severance', current: false }));
    await panel();
    expect(screen.getByText('The expert is on Vacation now.')).toBeTruthy();

    // A turn in which the Expert stays where it is leaves the person's choice.
    const located = () =>
      vi.mocked(fetch).mock.calls.filter(([path]) => String(path).endsWith('/case')).length;
    const before = located();
    onTurn = () => {};
    await say(user, 'One moment');
    // Once as the turn starts and once as it ends.
    await waitFor(() => expect(located()).toBeGreaterThanOrEqual(before + 2));
    expect(screen.getByLabelText('Field 1')).toBeTruthy();

    onTurn = () => {
      at = 'case_1';
    };
    await say(user, 'Back to it');
    await waitFor(() => expect(screen.queryByText(/The expert is on/)).toBeNull());
    expect(screen.getByLabelText('Field 1')).toBeTruthy();
  });

  it('never replaces what the person is typing, nor overwrites the Expert’s answer with it', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    let finish = () => {};
    holdTurn = new Promise((resolve) => {
      finish = resolve;
    });
    await say(user, 'Go');
    await user.type(within(side).getByLabelText('Field 1'), 'mine');
    answer('case_1', 'field_1', 'from the chat');
    finish();
    await within(side).findByText('1 of 31 answers');
    expect((within(side).getByLabelText('Field 1') as HTMLInputElement).value).toBe('mine');

    refusal = { status: 409, code: 'PLAYBOOK_INPUT_CONFLICT' };
    await user.tab();
    await within(side).findByRole('alert');
    expect(writes.at(-1)?.expected_revision).toBeNull();
    expect((within(side).getByLabelText('Field 1') as HTMLInputElement).value).toBe('from the chat');
  });

  it('shows the answer that counts after a conflict, and says why', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    answer('case_1', 'field_1', 'theirs');
    refusal = { status: 409, code: 'PLAYBOOK_INPUT_CONFLICT' };
    await user.type(within(side).getByLabelText('Field 1'), 'mine{Enter}');
    expect((await within(side).findByRole('alert')).textContent).toContain('changed');
    expect((within(side).getByLabelText('Field 1') as HTMLInputElement).value).toBe('theirs');
    expect(within(side).queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('keeps a refused answer to correct', async () => {
    const user = userEvent.setup();
    render(<ExpertsApp />);
    const side = await panel();
    refusal = { status: 400, code: 'PLAYBOOK_INPUT_INVALID' };
    await user.type(within(side).getByLabelText('Field 1'), 'bad{Enter}');
    expect(await within(side).findByRole('alert')).toBeTruthy();
    expect((within(side).getByLabelText('Field 1') as HTMLInputElement).value).toBe('bad');
  });

  describe('stopped for lack of credits', () => {
    const BUY = 'https://pay.example.com/credits';
    const stop = () => {
      cases.case_1!.nodes.push({
        ...collect('letter', []),
        title: 'Letter',
        kind: 'execute',
        state: 'running',
      });
      cases.case_1!.paused = 'credits';
    };

    it('says so with where to buy them, and continues', async () => {
      const user = userEvent.setup();
      stop();
      render(<ExpertsApp buyCreditsUrl={BUY} />);
      const side = await panel();
      expect(within(side).getByText(/You ran out of credits/)).toBeTruthy();
      expect(within(side).getByRole('link', { name: 'Buy credits' }).getAttribute('href')).toBe(BUY);
      expect(within(side).getByText('Letter · Stopped')).toBeTruthy();

      await user.click(within(side).getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(within(side).queryByText(/You ran out of credits/)).toBeNull());
      expect(resumed).toEqual(['case_1']);
      expect(sent).toEqual([]);
      expect(within(side).getByText('Letter · Working')).toBeTruthy();
    });

    it('hands answers to the Expert only once it continues', async () => {
      const user = userEvent.setup();
      stop();
      render(<ExpertsApp buyCreditsUrl={BUY} />);
      const side = await panel();
      await user.type(within(side).getByLabelText('Field 1'), 'one{Enter}');
      await within(side).findByText('1 of 31 answers');
      await user.click(within(side).getByRole('button', { name: 'Continue' }));
      expect(await within(side).findByText('1 answer saved')).toBeTruthy();
      await user.click(within(side).getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(resumed).toEqual(['case_1']);
    });

    it('stays when the person still cannot pay, and says when it could not continue', async () => {
      const user = userEvent.setup();
      stop();
      payable = false;
      render(<ExpertsApp buyCreditsUrl={BUY} />);
      const side = await panel();
      const go = within(side).getByRole('button', { name: 'Continue' });
      await user.click(go);
      await waitFor(() => expect(resumed).toHaveLength(1));
      expect(within(side).getByText(/You ran out of credits/)).toBeTruthy();
      expect(within(side).queryByRole('alert')).toBeNull();

      refusal = { status: 409, code: 'PROJECT_PAUSED' };
      await waitFor(() => expect(go).toHaveProperty('disabled', false));
      await user.click(go);
      expect((await within(side).findByRole('alert')).textContent).toContain('could not be continued');
    });

    it('shows on the data page, in the person’s language', async () => {
      const user = userEvent.setup();
      stop();
      window.history.replaceState(null, '', '/data?playbook=pbk_1&case=case_1');
      render(<ExpertsApp locale="pt-BR" buyCreditsUrl={BUY} />);
      const page = await screen.findByRole('main');
      expect(await within(page).findByText(/Seus créditos acabaram/)).toBeTruthy();
      expect(within(page).getByRole('link', { name: 'Comprar créditos' }).getAttribute('href')).toBe(
        BUY,
      );
      expect(within(page).getByText('Parou')).toBeTruthy();
      await user.click(within(page).getByRole('button', { name: 'Continuar' }));
      await waitFor(() => expect(within(page).queryByText(/Seus créditos acabaram/)).toBeNull());
      expect(within(page).getByText('Trabalhando')).toBeTruthy();
    });

    it('says nothing of credits on another pause', async () => {
      stop();
      cases.case_1!.paused = 'other';
      render(<ExpertsApp buyCreditsUrl={BUY} />);
      const side = await panel();
      expect(within(side).queryByText(/You ran out of credits/)).toBeNull();
      expect(within(side).queryByRole('button', { name: 'Continue' })).toBeNull();
    });
  });

  it('shows the conversation’s facts while it has no case', async () => {
    at = null;
    render(<ExpertsApp />);
    const details = await screen.findByRole('region', { name: 'Details' });
    expect(await within(details).findByRole('heading', { name: 'Severance' })).toBeTruthy();
    expect(within(details).queryByRole('textbox')).toBeNull();
  });

  it('tells the app which playbook the Expert is working on', async () => {
    const Own = () => {
      const { playbook: working, case: open } = useSessionCase();
      return <p>{working ? `${working.name} ${open?.id ?? ''}` : 'none'}</p>;
    };
    render(<ExpertsApp components={{ SessionDetails: Own }} />);
    expect(await screen.findByText('severance case_1')).toBeTruthy();
  });
});
