import type { McpClientView, McpConsentView, McpToolView, McpView } from '../shared/mcp.js';
import type { Consent } from './consent.js';
import { errorResponse, json } from './errors.js';
import type { ExpertIds, GrantRead, McpServerRead, Naturali } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';
import { activeActorOf, resolveSessionActor, type ReadOwnActor } from './sessionActor.js';

type Actor = { actorId: string; accessToken: string; personActorId: string; personAccessToken: string };
type TokensFor = (args: { actor: Actor; ids: string[] }) => Promise<Outcome<string[] | null>>;
type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

const SERVER_TTL_MS = 60_000;
// A person connects a handful of clients; past this many pages the list is cut.
const GRANT_PAGES_MAX = 5;

const unavailable = () =>
  errorResponse({
    status: 502,
    code: 'EXPERT_UNAVAILABLE',
    message: 'The Expert is unavailable right now.',
  });

const clientNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such client.' });

const consentNotFound = () =>
  errorResponse({
    status: 404,
    code: 'CONSENT_NOT_FOUND',
    message: 'This request expired or was already answered.',
  });

const hostOf = (uri: string) => {
  try {
    return new URL(uri).host;
  } catch {
    return uri;
  }
};

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const clientView = (grant: GrantRead): McpClientView => ({
  id: grant.id,
  name: grant.clientName,
  connected_at: grant.createdAt,
  last_used_at: grant.lastUsedAt,
});

/**
 * The Expert's MCP server, for the signed-in person: where to connect and the
 * clients they connected. Grants are read and revoked with the project key, so
 * each is first checked to be the person's, whose actor their own token reads.
 */
export const createMcpRoutes = (args: {
  naturali: Naturali;
  readOwn: ReadOwnActor;
  consent: Consent;
  expert: () => Promise<ExpertIds | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  /** `null` when the app has not turned profiles on. */
  profileTokens: TokensFor | null;
  /** How many profiles one approval may name. */
  profilesMax: number;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  let server: { id: string; at: number; value: Promise<Outcome<McpServerRead>> } | null = null;

  const readServer = (id: string): Promise<Outcome<McpServerRead>> => {
    if (server && server.id === id && Date.now() - server.at < SERVER_TTL_MS) return server.value;
    const value = args.naturali.getMcpServer(id).then((read) => {
      if (!read.ok) server = null;
      return read;
    });
    server = { id, at: Date.now(), value };
    return value;
  };

  /** What the server serves beside the session operations the Expert names. */
  const toolsOf = (server: McpServerRead, actions: string[]): McpToolView[] =>
    server.tools.filter((tool) => !actions.includes(tool.name));

  /** The active profile's clients, and the person's connected to every profile. */
  const readGrants = async (mcpServerId: string, actor: Actor): Promise<Outcome<GrantRead[]>> => {
    const { actorId, personActorId } = actor;
    const grants: GrantRead[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < GRANT_PAGES_MAX; page += 1) {
      const read = await args.naturali.listGrants({ mcpServerId, actorId, cursor });
      if (!read.ok) return read;
      grants.push(...read.value.grants);
      cursor = read.value.nextCursor;
      if (!cursor) break;
    }
    const held = (grant: GrantRead) =>
      grant.actorId === actorId || (grant.allActors && grant.actorId === personActorId);
    // Only an id the session does not hold sends naturali a read.
    const named = (grant: GrantRead) => grant.actorId === actorId || grant.actorId === personActorId;
    if (grants.every(named)) return { ok: true, value: grants.filter(held) };
    const active = await resolveSessionActor(args.readOwn, activeActorOf(actor));
    if (!active.ok) return active;
    const person =
      personActorId === actorId
        ? active
        : await resolveSessionActor(args.readOwn, {
            actorId: personActorId,
            accessToken: actor.personAccessToken,
          });
    if (!person.ok) return person;
    const mine = (grant: GrantRead) =>
      active.value.ids.includes(grant.actorId) ||
      (grant.allActors && person.value.ids.includes(grant.actorId));
    return { ok: true, value: grants.filter(mine) };
  };

  const read: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return json({ status: 200, body: { mcp: null } });
      const [found, grants] = await Promise.all([
        readServer(ids.mcp.serverId),
        readGrants(ids.mcp.serverId, actor),
      ]);
      if (!found.ok) return logged(found.refusal, 'the MCP server could not be read');
      if (!grants.ok) return logged(grants.refusal, 'the MCP clients could not be listed');
      const mcp: McpView = {
        url: found.value.url,
        title: found.value.title,
        actions: ids.mcp.actions,
        tools: toolsOf(found.value, ids.mcp.actions),
        clients: grants.value.map(clientView),
      };
      return json({ status: 200, body: { mcp } });
    });

  const disconnect: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return clientNotFound();
      const grants = await readGrants(ids.mcp.serverId, actor);
      if (!grants.ok) return logged(grants.refusal, 'the MCP clients could not be listed');
      if (!grants.value.some((grant) => grant.id === params.clientId)) return clientNotFound();
      const revoked = await args.naturali.revokeGrant({
        mcpServerId: ids.mcp.serverId,
        grantId: params.clientId ?? '',
      });
      if (!revoked.ok) {
        if (revoked.refusal.status === 404) return clientNotFound();
        return logged(revoked.refusal, 'the MCP client could not be disconnected');
      }
      return json({ status: 204 });
    });

  const answered = (outcome: Outcome<string>, kind: 'approve' | 'deny') => {
    if (!outcome.ok) {
      if (outcome.refusal.status === 404) return consentNotFound();
      return logged(outcome.refusal, `the MCP consent could not be ${kind === 'approve' ? 'approved' : 'denied'}`);
    }
    return json({ status: 200, body: { redirect_url: outcome.value } });
  };

  /** `profile_ids` as sent, `undefined` when absent, `null` when malformed. */
  const readProfileIds = (body: Record<string, unknown>): string[] | null | undefined => {
    const value = body.profile_ids;
    if (value === undefined) return undefined;
    if (
      !Array.isArray(value) ||
      value.length === 0 ||
      value.length > args.profilesMax ||
      !value.every((id): id is string => typeof id === 'string' && id.length > 0)
    ) {
      return null;
    }
    return [...new Set(value)];
  };

  // The browser goes on to the URL naturali answers, never to one a request names.
  const approve: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const profileIds = readProfileIds(body);
    if (profileIds === null || (profileIds && !args.profileTokens)) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: `Name 1 to ${args.profilesMax} profiles in \`profile_ids\`.`,
      });
    }
    // Never offered: see `all_profiles` on the consent.
    if (body.all_profiles !== undefined && body.all_profiles !== false) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Name the profiles in `profile_ids`; `all_profiles` is not offered.',
      });
    }
    return args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return consentNotFound();
      let actorTokens: string[] | undefined;
      if (profileIds && args.profileTokens) {
        const tokens = await args.profileTokens({ actor, ids: profileIds });
        if (!tokens.ok) return logged(tokens.refusal, 'a profile token could not be created');
        if (!tokens.value) {
          return errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such profile.' });
        }
        actorTokens = tokens.value;
      }
      return answered(
        await args.consent.approve(actor.accessToken, ids.mcp.serverId, params.requestId ?? '', { actorTokens }),
        'approve',
      );
    });
  };

  const deny: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return consentNotFound();
      return answered(
        await args.consent.deny(actor.accessToken, ids.mcp.serverId, params.requestId ?? ''),
        'deny',
      );
    });

  const readConsent: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return consentNotFound();
      const found = await args.consent.read(actor.accessToken, ids.mcp.serverId, params.requestId ?? '');
      if (!found.ok) {
        if (found.refusal.status === 404) return consentNotFound();
        return logged(found.refusal, 'the MCP consent request could not be read');
      }
      // The person approves what the client may call: no list, no consent.
      const server = await readServer(ids.mcp.serverId);
      if (!server.ok) return logged(server.refusal, 'the MCP server could not be read');
      const consent: McpConsentView = {
        id: found.value.id,
        client_name: found.value.clientName,
        redirect_host: hostOf(found.value.redirectUri),
        actions: ids.mcp.actions,
        tools: toolsOf(server.value, ids.mcp.actions),
        // A server's `auth.owner_tag` reads a tag, and a profile's owner is no tag.
        all_profiles: false,
        expires_at: found.value.expiresAt,
      };
      return json({ status: 200, body: { consent } });
    });

  return {
    mcp: { GET: read },
    'mcp/consent/:requestId': { GET: readConsent },
    'mcp/consent/:requestId/approve': { POST: approve },
    'mcp/consent/:requestId/deny': { POST: deny },
    'mcp/clients/:clientId/disconnect': { POST: disconnect },
  };
};
