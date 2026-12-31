import type { ExpertsFetch } from '@naturali/experts-ui/react';
import * as data from './data.js';

/**
 * A handler with no server behind it: it answers the routes of
 * docs/reference/handler-routes.md from `data.ts`, and keeps what a person
 * writes until the story is shown again.
 */

/** A fragment, so a link that leaves for a provider leaves the story where it is. */
export const BASE_PATH = '#/api/experts';

type Call = { params: string[]; body: Record<string, unknown> };

/** JSON to answer, or what makes the response of a call. */
export type Answer = object | ((call: Call) => object | Promise<object>);

/** Answers by `METHOD path`, where `*` is one segment of the path. */
export type Answers = Record<string, Answer>;

export const refuse = (status: number, code: string, message = code) => () =>
  Response.json({ error: { code, message } }, { status });

/** What a route answers when the app does not offer it. */
export const absent = refuse(404, 'RESOURCE_NOT_FOUND');

/** A read that never ends. */
export const pending = () => new Promise<object>(() => {});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** An answer of the Expert, as the event stream of a turn. */
export const stream = (texts: string[], pause = 400) => {
  const encoder = new TextEncoder();
  const frame = (event: string, body: object) =>
    encoder.encode(`event: ${event}\ndata: ${JSON.stringify(body)}\n\n`);
  return new Response(
    new ReadableStream({
      start: async (controller) => {
        for (const text of texts) {
          await wait(pause);
          controller.enqueue(frame('text', { text }));
        }
        controller.enqueue(frame('done', { status: 'completed' }));
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
};

const REPLY = 'This answer comes from the story, not from an Expert.';

const defaults = (): Answers => {
  const state = structuredClone({
    actor: data.ANA as object | null,
    sessions: data.SESSIONS,
    messages: { [data.SESSION.id]: data.MESSAGES } as Record<string, object[]>,
    case: data.CASE,
    accounts: data.ACCOUNTS,
    services: data.SERVICES,
    mcp: data.MCP,
    profiles: data.PROFILES,
    members: data.MEMBERS,
    mode: 'click',
  });
  let count = 0;
  const id = (prefix: string) => `${prefix}_new_${(count += 1)}`;
  const empty = () => new Response(null, { status: 204 });
  const signOut = () => {
    state.actor = null;
    return empty();
  };
  const cases = () => ({ cases: [state.case], next_cursor: null });

  return {
    'GET session': () => ({
      actor: state.actor,
      sign_in: { email: true, providers: [{ id: 'google', name: 'Google' }] },
    }),
    'POST sign-in/code': () => empty(),
    'POST sign-in/verify': () => {
      state.actor = data.ANA;
      return { actor: data.ANA };
    },
    'POST sign-out': signOut,
    'POST account/delete': signOut,

    'GET chat/session': () => ({ session: state.sessions[0] ?? null }),
    'GET chat/sessions': () => ({ sessions: state.sessions, next_cursor: null }),
    'POST chat/sessions': ({ body }) => {
      const session = { ...data.SESSION, id: id('sess'), name: String(body.name ?? '') || null };
      state.sessions = [session, ...state.sessions];
      return { session };
    },
    'GET chat/sessions/*/messages': ({ params: [session = ''] }) => ({
      messages: state.messages[session] ?? [],
      generating: false,
    }),
    'POST chat/sessions/*/messages': ({ params: [session = ''], body }) => {
      state.messages[session] = [
        ...(state.messages[session] ?? []),
        { id: id('msg'), role: 'user', content: body.message },
        { id: id('msg'), role: 'assistant', content: REPLY },
      ];
      return stream([REPLY]);
    },
    'GET chat/sessions/*/case': ({ params: [session] }) => ({
      case:
        session === data.SESSION.id
          ? { playbook_id: state.case.playbook_id, case_id: state.case.id }
          : null,
    }),
    'GET chat/sessions/*/cases': ({ params: [session] }) => ({
      cases: session === data.SESSION.id ? [state.case] : [],
    }),

    'GET data/playbooks': { playbooks: data.PLAYBOOKS },
    'GET data/playbooks/*/cases': ({ params: [playbook] }) =>
      playbook === state.case.playbook_id ? cases() : { cases: [], next_cursor: null },
    'POST data/playbooks/*/cases': () => ({ case: state.case }),
    'GET data/playbooks/*/cases/*': () => ({ case: state.case }),
    'POST data/playbooks/*/cases/*/inputs': ({ body }) => {
      const inputs = body.inputs as { node_id: string; name: string; value: unknown }[];
      for (const input of inputs) {
        const node = state.case.nodes.find((item) => item.id === input.node_id);
        const field = node?.fields.find((item) => item.name === input.name);
        if (!node || !field) continue;
        field.value = input.value;
        field.revision = (field.revision ?? 0) + 1;
        node.missing = node.fields
          .filter((item) => item.required && item.value === null)
          .map((item) => item.name);
        node.state = node.missing.length ? 'blocked' : 'done';
      }
      // Once every answer is in, the person decides.
      if (state.case.nodes.every((item) => item.missing.length === 0)) {
        for (const node of state.case.nodes) {
          if (node.kind === 'decision') Object.assign(node, { state: 'ready', decision_id: 'dec_1' });
        }
      }
      return { case: state.case };
    },
    'POST data/playbooks/*/cases/*/nodes/*/confirmation': ({ params, body }) => {
      const node = state.case.nodes.find((item) => item.id === params[2]);
      if (node) {
        node.state = body.decision === 'approve' ? 'done' : 'rejected';
        node.decision_id = null;
      }
      return { case: state.case };
    },
    'POST data/playbooks/*/cases/*/resume': () => {
      state.case.paused = null;
      return { case: state.case };
    },

    'GET mcp': () => ({ mcp: state.mcp }),
    'POST mcp/clients/*/disconnect': ({ params: [client] }) => {
      state.mcp.clients = state.mcp.clients.filter((item) => item.id !== client);
      return empty();
    },
    'GET mcp/consent/*': { consent: data.CONSENT },
    'POST mcp/consent/*/approve': { redirect_url: '#allowed' },
    'POST mcp/consent/*/deny': { redirect_url: '#denied' },

    'GET accounts': () => ({ accounts: state.accounts }),
    'POST accounts/*/link': { authorize_url: '#link' },
    'POST accounts/*/code': { code: 'LINK-4821', url: null, expires_in: 600 },
    'POST accounts/*/unlink': ({ params: [provider] }) => {
      for (const item of state.accounts) if (item.id === provider) item.accounts = [];
      return empty();
    },
    'GET services': () => ({ services: state.services }),
    'POST services/*/connect': { authorize_url: '#connect' },
    'POST services/*/disconnect': ({ params: [service] }) => {
      for (const item of state.services) {
        if (item.id === service) Object.assign(item, { connected: false, connected_at: null });
      }
      return empty();
    },

    'GET approvals': { approvals: [] },
    'GET approvals/mode': () => ({ mode: state.mode, modes: ['click', 'read'] }),
    'POST approvals/mode': ({ body }) => {
      state.mode = String(body.mode);
      return { mode: state.mode, modes: ['click', 'read'] };
    },
    'GET approvals/*': { approval: data.APPROVAL },
    'POST approvals/*/answer': ({ params: [approval], body }) => ({
      approval: {
        ...data.APPROVAL,
        id: approval,
        status: body.decision === 'approve' ? 'approved' : 'rejected',
      },
    }),

    'GET credits': { credits: data.CREDITS },
    'GET credits/transfers': { transfers: data.TRANSFERS, next_cursor: null },
    'GET credit-packages': { packages: data.PACKAGES, may_buy: true },
    'POST credit-packages/*/checkouts': { checkout_url: '#checkout' },

    'GET profiles': () => state.profiles,
    'POST profiles': ({ body }) => {
      const profile = { id: id('actor'), name: String(body.name), primary: false, accounts: [] };
      state.profiles.profiles.push(profile);
      return { profile };
    },
    'PATCH profiles/*': ({ params: [profile], body }) => {
      const found = state.profiles.profiles.find((item) => item.id === profile);
      if (found) found.name = String(body.name);
      return { profile: found };
    },
    'POST profiles/*/select': ({ params: [profile = ''] }) => {
      state.profiles.active_id = profile;
      state.actor = { ...data.ANA, id: profile };
      return { actor: state.actor };
    },

    'GET groups': absent,
    'POST groups/select': ({ body }) => {
      state.actor = body.group_id ? { ...data.ANA, group: data.GROUP } : data.ANA;
      return { actor: state.actor };
    },
    'POST groups/*/leave': () => empty(),
    'GET groups/*/members': () => ({
      group: data.GROUP,
      role: 'admin',
      members: state.members,
      next_cursor: null,
    }),
    'POST groups/*/members': ({ body }) => {
      const member = {
        actor_id: id('actor'),
        name: null,
        email: String(body.email),
        role: body.role as 'admin' | 'member',
        you: false,
      };
      state.members.push(member);
      return { member, notified: true };
    },
    'PATCH groups/*/members/*': ({ params: [, actor], body }) => {
      const role = body.role as 'admin' | 'member';
      for (const item of state.members) if (item.actor_id === actor) item.role = role;
      return { actor_id: actor, role };
    },
    'POST groups/*/members/*/remove': ({ params: [, actor] }) => {
      state.members = state.members.filter((item) => item.actor_id !== actor);
      return empty();
    },
  };
};

const paramsOf = (route: string, call: string): string[] | null => {
  const parts = call.split('/');
  const pattern = route.split('/');
  if (pattern.length !== parts.length) return null;
  const params: string[] = [];
  for (const [index, part] of pattern.entries()) {
    if (part === '*') params.push(decodeURIComponent(parts[index] ?? ''));
    else if (part !== parts[index]) return null;
  }
  return params;
};

/** The `fetch` of a story: `answers` over the defaults. */
export const createHandler = (answers: Answers = {}): ExpertsFetch => {
  const routes = { ...defaults(), ...answers };
  return async (url, init) => {
    const path = url.slice(BASE_PATH.length + 1).split('?')[0] ?? '';
    const call = `${init.method ?? 'GET'} ${path}`;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    // An exact route wins over one with `*`.
    const route = call in routes ? call : Object.keys(routes).find((item) => paramsOf(item, call));
    const answer = route === undefined ? absent : routes[route]!;
    const result =
      typeof answer === 'function'
        ? await answer({ params: paramsOf(route ?? call, call) ?? [], body })
        : answer;
    return result instanceof Response ? result : Response.json(result);
  };
};
