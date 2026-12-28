import type { ClientFor } from './client.js';
import type { CaseSummary, InputWrite } from '../shared/cases.js';
import { isRecord } from './definitions.js';
import { call } from './sdk.js';

const CASES_PAGE_SIZE = 50;

// The one question naturali asks on a playbook decision node's decision.
const APPROVAL_QUESTION = 'approval';

const readSummary = (value: unknown): CaseSummary | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.playbook_id !== 'string') {
    return null;
  }
  const time = (field: unknown) =>
    typeof field === 'string' && !Number.isNaN(Date.parse(field)) ? field : null;
  return {
    id: value.id,
    playbook_id: value.playbook_id,
    subject: typeof value.subject === 'string' && value.subject ? value.subject : null,
    created_at: time(value.created_at),
    updated_at: time(value.updated_at),
  };
};

export type CaseRead = {
  data: unknown;
  playbookId: string;
  playbookVersion: number;
  /** Whether the pause is the case's own or its project's; `null` while neither stands. */
  pausedBy: 'case' | 'project' | null;
};

const pausedBy = (data: Record<string, unknown>): CaseRead['pausedBy'] => {
  if (data.pause_requested_at) return 'case';
  return data.automation_status === 'paused' ? 'project' : null;
};

/**
 * The person's cases, read with their access token: naturali keeps the token
 * to the actor's own cases in the Expert's playbooks.
 */
export const createCases = (args: { projectId: string; clientFor: ClientFor }) => {
  const path = { project_id: args.projectId };
  const client = args.clientFor;

  const list = (
    actor: { actorId: string; accessToken: string },
    playbookId: string,
    cursor: string | null,
  ) =>
    call({
      run: () =>
        client(actor.accessToken).playbooks.listPlaybookCases({
          path,
          query: {
            playbook_id: playbookId,
            actor_id: actor.actorId,
            limit: CASES_PAGE_SIZE,
            ...(cursor ? { cursor } : {}),
          },
        }),
      read: (data) => {
        if (!isRecord(data) || !Array.isArray(data.data)) return null;
        const items = data.data.map(readSummary);
        if (items.some((item) => item === null)) return null;
        const next = data.next_cursor;
        return {
          items: items as CaseSummary[],
          nextCursor: typeof next === 'string' && next ? next : null,
        };
      },
    });

  const get = (actor: { actorId: string; accessToken: string }, caseId: string) =>
    call({
      run: () =>
        client(actor.accessToken).playbooks.getPlaybookCase({
          path: { ...path, case_id: caseId },
          query: { actor_id: actor.actorId },
        }),
      read: (data): CaseRead | null =>
        isRecord(data) &&
        typeof data.playbook_id === 'string' &&
        typeof data.playbook_version === 'number'
          ? {
              data,
              playbookId: data.playbook_id,
              playbookVersion: data.playbook_version,
              pausedBy: pausedBy(data),
            }
          : null,
    });

  /** Opens the person's case on `subject`, or answers the one they have (`created: false`). */
  const create = async (
    actor: { actorId: string; accessToken: string },
    playbookId: string,
    subject: string,
  ) => {
    let created = false;
    const read = await call({
      run: async () => {
        const result = await client(actor.accessToken).playbooks.createPlaybookCase({
          path: { ...path, playbook_id: playbookId },
          body: { subject, actor_id: actor.actorId, reuse_existing: true },
        });
        created = result.response?.status === 201;
        return result;
      },
      read: readSummary,
    });
    return read.ok ? { ok: true as const, value: { summary: read.value, created } } : read;
  };

  const write = (actor: { accessToken: string }, caseId: string, inputs: InputWrite[]) =>
    call({
      run: () =>
        client(actor.accessToken).playbooks.writePlaybookCaseInputs({
          path: { ...path, case_id: caseId },
          body: { inputs },
        }),
      read: () => true as const,
    });

  /** Answers a decision node's pending decision: the case writes its confirmation or rejection. */
  const answer = (
    actor: { accessToken: string },
    args: { decisionId: string; approved: boolean; reason: string | null },
  ) =>
    call({
      run: () =>
        client(actor.accessToken).deciders.answerDecision({
          path: { ...path, decision_id: args.decisionId },
          body: {
            answers: [
              {
                name: APPROVAL_QUESTION,
                approved: args.approved,
                ...(args.reason ? { reason: args.reason } : {}),
              },
            ],
          },
        }),
      read: () => true as const,
    });

  return { list, get, create, write, answer };
};

export type Cases = ReturnType<typeof createCases>;
