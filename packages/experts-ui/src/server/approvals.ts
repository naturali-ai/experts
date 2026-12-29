import {
  APPROVAL_MODES,
  type ApprovalModeId,
  type ApprovalModeView,
  type ApprovalStatus,
  type ApprovalView,
} from '../shared/approvals.js';
import type { ClientFor } from './client.js';
import { isRecord } from './definitions.js';
import { errorResponse, json } from './errors.js';
import { isYes } from './isYes.js';
import { call, type Outcome, type Refusal } from './sdk.js';

/** The operation the assistant wants to run, as naturali holds it. */
export type ApprovalAction = {
  /** The operation's name, such as `update-project`; empty when naturali names none. */
  action: string;
  /** The tool it belongs to (`tool_…`). */
  toolId: string | null;
  arguments: Record<string, unknown>;
};

/** Lets each person choose how the assistant asks before it changes something. */
export type ApprovalsConfig = {
  /** The modes a person may choose from. */
  modes: ApprovalModeId[];
  /** The mode of a person who chose none. Default `click`. */
  default?: ApprovalModeId;
  /**
   * The policy (`pol_…`) that lets a person's access token read and answer
   * their own held actions, beside the Expert's generated one.
   */
  policyId: string;
  /** The mode the actor chose, or `null` when they never did. A failed read must throw. */
  getMode: (args: { actorId: string }) => Promise<string | null>;
  setMode: (args: { actorId: string; mode: ApprovalModeId }) => Promise<void>;
  /** Whether the action needs a click in every mode. Default: every action does. */
  isSensitive?: (action: ApprovalAction) => boolean;
  /** What the card says the action does; `null` shows the operation and its data. */
  describe?: (action: ApprovalAction) => string | null;
};

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string };
type Held = {
  id: string;
  status: ApprovalStatus;
  action: ApprovalAction;
  expiresAt: string | null;
};

const APPROVAL_QUESTION = 'approval';
const REASON_MAX = 2000;
const PAGE_SIZE = 100;
// naturali takes no rejection without a reason, and the assistant reads it.
const NO_REASON = 'The person rejected it and gave no reason.';
const NOT_PENDING_CODES = new Set(['DECISION_NOT_PENDING', 'DECISION_EXPIRED']);

const isMode = (value: unknown): value is ApprovalModeId =>
  (APPROVAL_MODES as readonly unknown[]).includes(value);

/** The `default` in force; throws on a configuration that names no usable one. */
const readDefault = (config: ApprovalsConfig): ApprovalModeId => {
  const fail = (message: string) => new Error(`createExpertsHandler: \`approvals\` ${message}.`);
  if (!config.modes?.length || !config.modes.every(isMode)) {
    throw fail('needs `modes`, any of `read`, `reply` and `click`');
  }
  if (new Set(config.modes).size !== config.modes.length) throw fail('repeats a mode');
  if (!config.policyId) throw fail('needs `policyId`');
  if (typeof config.getMode !== 'function' || typeof config.setMode !== 'function') {
    throw fail('needs `getMode` and `setMode`');
  }
  const fallback = config.default ?? 'click';
  if (!config.modes.includes(fallback)) throw fail('needs a `default` among its `modes`');
  return fallback;
};

/**
 * The mode in force for what a person chose: a mode the app no longer offers
 * becomes the next stricter one it does, and `read` without one, never a
 * looser one.
 */
export const effectiveMode = (args: {
  chosen: string | null;
  modes: readonly ApprovalModeId[];
  fallback: ApprovalModeId;
}): ApprovalModeId => {
  if (args.chosen === null) return args.fallback;
  if (!isMode(args.chosen)) return 'read';
  const stricter = APPROVAL_MODES.slice(APPROVAL_MODES.indexOf(args.chosen));
  return stricter.find((mode) => args.modes.includes(mode)) ?? 'read';
};

const readTime = (value: unknown): string | null => {
  const time = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
  return time && !Number.isNaN(time.getTime()) ? time.toISOString() : null;
};

const readStatus = (data: Record<string, unknown>, expiresAt: string | null): ApprovalStatus => {
  if (data.status === 'pending') {
    return expiresAt && Date.parse(expiresAt) <= Date.now() ? 'expired' : 'pending';
  }
  if (data.status === 'expired') return 'expired';
  const answers = isRecord(data.answers_by_name) ? data.answers_by_name : {};
  const answer = answers[APPROVAL_QUESTION];
  if (data.status !== 'completed' || !isRecord(answer)) return 'closed';
  return answer.approved === true ? 'approved' : 'rejected';
};

/** A tool call a guardrail held; `false` for a decision about anything else. */
const readHeld = (data: unknown): Held | false | null => {
  if (!isRecord(data) || typeof data.id !== 'string') return null;
  if (!isRecord(data.source) || data.source.type !== 'generation') return false;
  if (!isRecord(data.proposed_action)) return false;
  const { action, tool_id: toolId, arguments: args } = data.proposed_action;
  const expiresAt = readTime(data.expires_at);
  return {
    id: data.id,
    status: readStatus(data, expiresAt),
    action: {
      action: typeof action === 'string' ? action : '',
      toolId: typeof toolId === 'string' ? toolId : null,
      arguments: isRecord(args) ? args : {},
    },
    expiresAt,
  };
};

const notFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such request.' });

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

const modeUnavailable = () =>
  errorResponse({
    status: 502,
    code: 'APPROVAL_MODE_UNAVAILABLE',
    message: 'The approval mode is unavailable right now.',
  });

const relay = (refusal: Refusal): Response => {
  if (refusal.status !== 403) {
    return errorResponse({ status: refusal.status, code: refusal.code, message: refusal.message });
  }
  // A token minted before `policyId` was set carries no grant until the next sign-in.
  console.error(
    `experts-ui: naturali refused an approval call (${refusal.code}); check \`approvals.policyId\``,
  );
  return errorResponse({
    status: 403,
    code: 'APPROVALS_NOT_GRANTED',
    message: 'Sign out and in again to answer requests.',
  });
};

/**
 * The person's held actions. naturali holds and runs them; the handler
 * decides which answers count under the person's mode. Every read and answer
 * carries the person's access token, so naturali confines it to their own.
 */
export const createApprovals = (args: {
  config: ApprovalsConfig;
  projectId: string;
  clientFor: ClientFor;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}) => {
  const { config, clientFor } = args;
  const fallback = readDefault(config);
  const modes = [...config.modes];
  const path = { project_id: args.projectId };

  /** The mode in force for `actorId`. Throws what `getMode` throws. */
  const modeOf = async (actorId: string): Promise<ApprovalModeId> =>
    effectiveMode({ chosen: await config.getMode({ actorId }), modes, fallback });

  /** The same, or `null` once the failure is logged. */
  const readMode = async (actorId: string): Promise<ApprovalModeId | null> => {
    try {
      return await modeOf(actorId);
    } catch (error) {
      console.error('experts-ui: `approvals.getMode` failed', error);
      return null;
    }
  };

  // What the app's own code cannot tell is taken as sensitive.
  const isSensitive = (action: ApprovalAction): boolean => {
    if (!config.isSensitive || !action.action) return true;
    try {
      return config.isSensitive(action) !== false;
    } catch (error) {
      console.error('experts-ui: `approvals.isSensitive` failed', error);
      return true;
    }
  };

  const describe = (action: ApprovalAction): string | null => {
    try {
      return config.describe?.(action) || null;
    } catch (error) {
      console.error('experts-ui: `approvals.describe` failed', error);
      return null;
    }
  };

  const view = (held: Held, mode: ApprovalModeId, alone: boolean): ApprovalView => {
    const sensitive = isSensitive(held.action);
    const pending = held.status === 'pending';
    return {
      id: held.id,
      status: held.status,
      description: describe(held.action),
      action: held.action.action || null,
      arguments: held.action.arguments,
      sensitive,
      can_approve: pending && mode !== 'read',
      accepts_reply: pending && mode === 'reply' && !sensitive && alone,
      expires_at: held.expiresAt,
    };
  };

  const listPending = (actor: Actor): Promise<Outcome<Held[]>> =>
    call({
      run: () =>
        clientFor(actor.accessToken).deciders.listDecisions({
          path,
          query: { status: ['pending'], source_type: ['generation'], limit: PAGE_SIZE },
        }),
      read: (data) => {
        if (!isRecord(data) || !Array.isArray(data.data)) return null;
        const items = data.data.map(readHeld);
        if (items.includes(null)) return null;
        return items.filter((item): item is Held => !!item && item.status === 'pending');
      },
    });

  const get = (actor: Actor, id: string): Promise<Outcome<Held | false>> =>
    call({
      run: () =>
        clientFor(actor.accessToken).deciders.getDecision({ path: { ...path, decision_id: id } }),
      read: readHeld,
    });

  const answer = (
    actor: Actor,
    id: string,
    given: { approved: true } | { approved: false; reason: string },
  ): Promise<Outcome<true>> =>
    call({
      run: () =>
        clientFor(actor.accessToken).deciders.answerDecision({
          path: { ...path, decision_id: id },
          body: { answers: [{ name: APPROVAL_QUESTION, ...given }] },
        }),
      read: () => true as const,
    });

  const modeView = (mode: ApprovalModeId) =>
    json({ status: 200, body: { mode, modes } satisfies ApprovalModeView });

  const list: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const held = await listPending(actor);
      if (!held.ok) return relay(held.refusal);
      const mode = held.value.length ? await readMode(actor.actorId) : fallback;
      if (!mode) return modeUnavailable();
      const alone = held.value.length === 1;
      return json({
        status: 200,
        body: { approvals: held.value.map((item) => view(item, mode, alone)) },
      });
    });

  const read: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const held = await get(actor, params.approvalId ?? '');
      if (!held.ok) return relay(held.refusal);
      if (!held.value) return notFound();
      const mode = await readMode(actor.actorId);
      if (!mode) return modeUnavailable();
      return json({ status: 200, body: { approval: view(held.value, mode, false) } });
    });

  const settle: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const { decision } = body;
    if (decision !== 'approve' && decision !== 'reject') {
      return invalid('`decision` must be `approve` or `reject`.');
    }
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length > REASON_MAX) {
      return invalid(`A reason takes at most ${REASON_MAX} characters.`);
    }
    return args.withActor(request, async (actor) => {
      const id = params.approvalId ?? '';
      const held = await get(actor, id);
      if (!held.ok) return relay(held.refusal);
      if (!held.value) return notFound();
      const mode = await readMode(actor.actorId);
      // A rejection changes nothing, so it needs no mode.
      if (decision === 'approve') {
        if (!mode) return modeUnavailable();
        if (mode === 'read') {
          return errorResponse({
            status: 403,
            code: 'APPROVAL_READ_ONLY',
            message: 'Your assistant is set to read only.',
          });
        }
      }
      const answered = await answer(
        actor,
        id,
        decision === 'approve'
          ? { approved: true }
          : { approved: false, reason: reason || NO_REASON },
      );
      if (!answered.ok) return relay(answered.refusal);
      const status = decision === 'approve' ? 'approved' : 'rejected';
      return json({
        status: 200,
        body: { approval: view({ ...held.value, status }, mode ?? 'read', false) },
      });
    });
  };

  const showMode: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const mode = await readMode(actor.actorId);
      return mode ? modeView(mode) : modeUnavailable();
    });

  const chooseMode: Serve = async (request) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const mode = modes.find((item) => item === body.mode);
    if (!mode) return invalid(`\`mode\` must be one of ${modes.join(', ')}.`);
    return args.withActor(request, async (actor) => {
      try {
        await config.setMode({ actorId: actor.actorId, mode });
      } catch (error) {
        console.error('experts-ui: `approvals.setMode` failed', error);
        return modeUnavailable();
      }
      return modeView(mode);
    });
  };

  /**
   * Whether `message` approves the request `id` the browser showed: a clear
   * yes, in mode `reply`, to the only pending request, which is not sensitive.
   * `approved` when the same yes already did. A failed read makes it an
   * ordinary message.
   */
  const readReply = async (
    actor: Actor,
    id: string,
    message: string,
  ): Promise<'approves' | 'approved' | null> => {
    if (!isYes(message)) return null;
    const mode = await readMode(actor.actorId);
    if (mode !== 'reply') return null;
    const pending = await listPending(actor);
    if (!pending.ok) return null;
    const [only] = pending.value;
    if (only?.id === id) {
      return pending.value.length === 1 && !isSensitive(only.action) ? 'approves' : null;
    }
    const held = await get(actor, id);
    return held.ok && held.value && held.value.status === 'approved' ? 'approved' : null;
  };

  /** Approves `id`; `closed` when it was answered or expired meanwhile. */
  const approve = async (actor: Actor, id: string): Promise<'approved' | 'closed' | Response> => {
    const answered = await answer(actor, id, { approved: true });
    if (answered.ok) return 'approved';
    return NOT_PENDING_CODES.has(answered.refusal.code) ? 'closed' : relay(answered.refusal);
  };

  const routes: Record<string, Partial<Record<string, Serve>>> = {
    approvals: { GET: list },
    'approvals/mode': { GET: showMode, POST: chooseMode },
    'approvals/:approvalId': { GET: read },
    'approvals/:approvalId/answer': { POST: settle },
  };

  return { modeOf, readReply, approve, routes };
};
