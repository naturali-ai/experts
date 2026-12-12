import type { McpClientView, McpConsentView, McpView } from '../shared/mcp.js';
import type { Consent } from './consent.js';
import { errorResponse, json } from './errors.js';
import type { ExpertIds, GrantRead, McpServerRead, Naturali } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';

type Actor = { actorId: string; accessToken: string };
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
 * clients they connected. Every naturali call carries the project key, so each
 * grant read or revoked is first checked to be the person's.
 */
export const createMcpRoutes = (args: {
  naturali: Naturali;
  consent: Consent;
  expert: () => Promise<ExpertIds | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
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

  const readGrants = async (
    mcpServerId: string,
    actorId: string,
  ): Promise<Outcome<GrantRead[]>> => {
    const grants: GrantRead[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < GRANT_PAGES_MAX; page += 1) {
      const read = await args.naturali.listGrants({ mcpServerId, actorId, cursor });
      if (!read.ok) return read;
      grants.push(...read.value.grants.filter((grant) => grant.actorId === actorId));
      cursor = read.value.nextCursor;
      if (!cursor) break;
    }
    return { ok: true, value: grants };
  };

  const read: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return json({ status: 200, body: { mcp: null } });
      const [found, grants] = await Promise.all([
        readServer(ids.mcp.serverId),
        readGrants(ids.mcp.serverId, actor.actorId),
      ]);
      if (!found.ok) return logged(found.refusal, 'the MCP server could not be read');
      if (!grants.ok) return logged(grants.refusal, 'the MCP clients could not be listed');
      const mcp: McpView = {
        url: found.value.url,
        title: found.value.title,
        actions: ids.mcp.actions,
        clients: grants.value.map(clientView),
      };
      return json({ status: 200, body: { mcp } });
    });

  const disconnect: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) return unavailable();
      if (!ids.mcp) return clientNotFound();
      const grants = await readGrants(ids.mcp.serverId, actor.actorId);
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

  // The browser goes on to the URL naturali answers, never to one a request names.
  const answer =
    (kind: 'approve' | 'deny'): Serve =>
    (request, params) =>
      args.withActor(request, async (actor) => {
        const ids = await args.expert();
        if (!ids) return unavailable();
        if (!ids.mcp) return consentNotFound();
        const answered = await args.consent[kind](
          actor.accessToken,
          ids.mcp.serverId,
          params.requestId ?? '',
        );
        if (!answered.ok) {
          if (answered.refusal.status === 404) return consentNotFound();
          return logged(answered.refusal, `the MCP consent could not be ${kind === 'approve' ? 'approved' : 'denied'}`);
        }
        return json({ status: 200, body: { redirect_url: answered.value } });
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
      const consent: McpConsentView = {
        id: found.value.id,
        client_name: found.value.clientName,
        redirect_host: hostOf(found.value.redirectUri),
        actions: ids.mcp.actions,
        expires_at: found.value.expiresAt,
      };
      return json({ status: 200, body: { consent } });
    });

  return {
    mcp: { GET: read },
    'mcp/consent/:requestId': { GET: readConsent },
    'mcp/consent/:requestId/approve': { POST: answer('approve') },
    'mcp/consent/:requestId/deny': { POST: answer('deny') },
    'mcp/clients/:clientId/disconnect': { POST: disconnect },
  };
};
