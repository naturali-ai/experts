// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExpertsProvider, useCase } from '../src/react/index.js';

let state: string;
let reads: number;

beforeEach(() => {
  vi.useFakeTimers();
  state = 'running';
  reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const path = input.replace('/api/experts/', '');
      if (path === 'session') return Response.json({ actor: { id: 'actor_ana', email: null } });
      if (path === 'chat/sessions') return Response.json({ sessions: [], next_cursor: null });
      reads += 1;
      return Response.json({ case: { id: 'case_1', nodes: [{ id: 'draft', state }] } });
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
  return <p>{read.case?.nodes[0]?.state ?? read.status}</p>;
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

  state = 'done';
  await pass(10_000);
  expect(screen.getByText('done')).toBeTruthy();

  const settled = reads;
  await pass(60_000);
  expect(reads).toBe(settled);
});
