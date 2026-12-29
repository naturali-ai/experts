// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExpertsProvider, useCase, useCredits, useExperts, useSessionCase } from '../src/react/index.js';

let node: { id: string; kind: string; state: string; decision_id: string | null; missing: string[] };
let paused: string | null;
let reads: number;
let balance: string;
let creditReads: number;
/** What continuing the case does, before it answers the case. */
let onResume: () => Response | void;
let resumes: number;

beforeEach(() => {
  vi.useFakeTimers();
  node = { id: 'draft', kind: 'execute', state: 'running', decision_id: null, missing: [] };
  paused = null;
  reads = 0;
  balance = '100.00';
  creditReads = 0;
  onResume = () => {
    paused = null;
  };
  resumes = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const path = input.replace('/api/experts/', '');
      if (path === 'session') return Response.json({ actor: { id: 'actor_ana', email: null } });
      if (path === 'chat/sessions') return Response.json({ sessions: [], next_cursor: null });
      if (path === 'data/playbooks') return Response.json({ playbooks: [] });
      if (path === 'chat/sessions/sess_1/case') {
        return Response.json({ case: { playbook_id: 'pbk_1', case_id: 'case_1' } });
      }
      if (path === 'credits') {
        creditReads += 1;
        return Response.json({ credits: { balance, min_balance: '0.00', frozen: false } });
      }
      if (path === 'chat/sessions/sess_1/cases') return Response.json({ cases: [] });
      const view = () => Response.json({ case: { id: 'case_1', paused, nodes: [node] } });
      if (path === 'data/playbooks/pbk_1/cases/case_1/resume') {
        resumes += 1;
        return onResume() ?? view();
      }
      reads += 1;
      return view();
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const State = () => {
  const read = useCase({ playbookId: 'pbk_1', caseId: 'case_1' });
  const shown = read.case?.nodes[0];
  return (
    <>
      <p>{shown?.decision_id ?? shown?.state ?? read.status}</p>
      <p>paused: {String(read.case?.paused)}</p>
      <p>refused: {String(read.actionError?.code)}</p>
      <TurnEnds />
      <button type="button" onClick={() => void read.resume()}>
        Resume
      </button>
    </>
  );
};

const TurnEnds = () => {
  const { turnEnded } = useExperts();
  return (
    <button type="button" onClick={() => turnEnded('sess_1')}>
      End turn
    </button>
  );
};

// One `act` holds React's updates until it ends, so each second takes its own.
const pass = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 1000) {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }
};

it('shows the result of a node that works for minutes, reading less often after the first', async () => {
  render(
    <ExpertsProvider>
      <State />
    </ExpertsProvider>,
  );
  await pass(60_000);
  const firstMinute = reads;
  await pass(120_000);
  expect(screen.getByText('running')).toBeTruthy();
  expect(reads - firstMinute).toBeLessThan(firstMinute);

  node = { ...node, state: 'done' };
  await pass(10_000);
  expect(screen.getByText('done')).toBeTruthy();

  const settled = reads;
  await pass(60_000);
  expect(reads).toBe(settled);
});

it('reads on until a ready decision can be answered', async () => {
  node = { id: 'review', kind: 'decision', state: 'ready', decision_id: null, missing: [] };
  render(
    <ExpertsProvider>
      <State />
    </ExpertsProvider>,
  );
  await pass(1000);
  expect(screen.getByText('ready')).toBeTruthy();

  node = { ...node, decision_id: 'dec_1' };
  await pass(3000);
  expect(screen.getByText('dec_1')).toBeTruthy();

  const settled = reads;
  await pass(60_000);
  expect(reads).toBe(settled);
});

it('reads on until a ready executor has run', async () => {
  node = { ...node, state: 'ready' };
  render(
    <ExpertsProvider>
      <State />
    </ExpertsProvider>,
  );
  await pass(1000);
  node = { ...node, state: 'done' };
  await pass(3000);
  expect(screen.getByText('done')).toBeTruthy();
});

const open = async () => {
  render(
    <ExpertsProvider>
      <State />
    </ExpertsProvider>,
  );
  await pass(1000);
};
const resume = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await act(() => vi.advanceTimersByTimeAsync(0));
};

it('tells a case stopped for lack of credits and reads it less often until it continues', async () => {
  await open();
  paused = 'credits';
  await pass(3000);
  expect(screen.getByText('paused: credits')).toBeTruthy();

  const stopped = reads;
  await pass(20_000);
  expect(reads - stopped).toBeLessThanOrEqual(2);

  await resume();
  expect(resumes).toBe(1);
  expect(screen.getByText('paused: null')).toBeTruthy();
  const continued = reads;
  await pass(10_000);
  expect(reads - continued).toBeGreaterThanOrEqual(4);
});

it('tells any other pause apart, and reads the case as before', async () => {
  paused = 'other';
  await open();
  expect(screen.getByText('paused: other')).toBeTruthy();
  const before = reads;
  await pass(10_000);
  expect(reads - before).toBeGreaterThanOrEqual(4);
});

it('shows the case stopped again when the person still cannot pay', async () => {
  paused = 'credits';
  await open();
  await resume();
  expect(screen.getByText('paused: null')).toBeTruthy();
  paused = 'credits';
  await pass(3000);
  expect(screen.getByText('paused: credits')).toBeTruthy();
});

it('keeps the case stopped and says why when it does not continue', async () => {
  paused = 'credits';
  await open();
  onResume = () =>
    Response.json({ error: { code: 'PROJECT_PAUSED', message: '' } }, { status: 409 });
  await resume();
  expect(screen.getByText('refused: PROJECT_PAUSED')).toBeTruthy();
  expect(screen.getByText('paused: credits')).toBeTruthy();
});

it('reads on while a stale executor with its inputs set runs again, and shows its result', async () => {
  node = { ...node, state: 'stale' };
  await open();
  expect(screen.getByText('stale')).toBeTruthy();
  node = { ...node, state: 'running' };
  await pass(3000);
  node = { ...node, state: 'done' };
  await pass(3000);
  expect(screen.getByText('done')).toBeTruthy();
});

it('stops reading a node that stays stale after a few reads', async () => {
  node = { ...node, state: 'stale' };
  await open();
  await pass(30_000);
  const settled = reads;
  expect(settled).toBeGreaterThan(1);
  await pass(60_000);
  expect(reads).toBe(settled);
});

it('never reads again a stale node missing a required input', async () => {
  node = { ...node, state: 'stale', missing: ['period'] };
  await open();
  const settled = reads;
  await pass(30_000);
  expect(reads).toBe(settled);
});

const endTurn = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'End turn' }));
  await pass(1000);
};

it('reads the case again once when a turn of the chat ends', async () => {
  node = { ...node, state: 'done' };
  await open();
  const settled = reads;
  await endTurn();
  expect(reads).toBe(settled + 1);
});

it('reads the case of the conversation once when a turn ends', async () => {
  window.history.replaceState(null, '', '/?session=sess_1');
  node = { ...node, state: 'done' };
  const Session = () => {
    const read = useSessionCase();
    return (
      <>
        <p>{read.case?.nodes[0]?.state ?? read.status}</p>
        <TurnEnds />
      </>
    );
  };
  render(
    <ExpertsProvider>
      <Session />
    </ExpertsProvider>,
  );
  await pass(1000);
  expect(screen.getByText('done')).toBeTruthy();
  const settled = reads;
  await endTurn();
  expect(reads).toBe(settled + 1);
  window.history.replaceState(null, '', '/');
});

const Balance = () => <p>balance: {useCredits().credits?.balance}</p>;

it('has the credits read again as an executor starts and ends, and not while it works', async () => {
  node = { ...node, state: 'ready' };
  render(
    <ExpertsProvider>
      <State />
      <Balance />
    </ExpertsProvider>,
  );
  await pass(1000);
  expect(screen.getByText('balance: 100.00')).toBeTruthy();
  expect(creditReads).toBe(1);

  node = { ...node, state: 'running' };
  await pass(3000);
  const started = creditReads;
  await pass(20_000);
  expect(creditReads).toBe(started);

  node = { ...node, state: 'done' };
  balance = '95.00';
  await pass(3000);
  expect(screen.getByText('balance: 95.00')).toBeTruthy();
  const ended = creditReads;
  await pass(60_000);
  expect(creditReads).toBe(ended);
});
