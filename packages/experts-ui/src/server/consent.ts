import { NaturaliClient } from '@naturali/sdk';
import { isRecord } from './definitions.js';
import { call } from './sdk.js';

export type ConsentRequestRead = {
  id: string;
  clientName: string | null;
  redirectUri: string;
  expiresAt: string;
};

const readRequest = (data: unknown): ConsentRequestRead | null =>
  isRecord(data) &&
  typeof data.id === 'string' &&
  typeof data.redirect_uri === 'string' &&
  typeof data.expires_at === 'string'
    ? {
        id: data.id,
        clientName: typeof data.client_name === 'string' && data.client_name ? data.client_name : null,
        redirectUri: data.redirect_uri,
        expiresAt: data.expires_at,
      }
    : null;

const readUrl = (key: string) => (data: unknown) =>
  isRecord(data) && typeof data[key] === 'string' ? (data[key] as string) : null;

/**
 * An MCP client's pending connection to the Expert's MCP server, answered with
 * the person's access token: naturali makes the grant the actor's own, or the
 * profiles' whose tokens the approval names, or every actor theirs owns.
 */
export const createConsent = (args: { projectId: string }) => {
  const client = (accessToken: string) => new NaturaliClient({ token: accessToken });
  const pathOf = (mcpServerId: string, requestId: string) => ({
    project_id: args.projectId,
    mcp_server_id: mcpServerId,
    consent_request_id: requestId,
  });

  return {
    read: (accessToken: string, mcpServerId: string, requestId: string) =>
      call({
        run: () =>
          client(accessToken).mcpServers.getMcpServerConsentRequest({
            path: pathOf(mcpServerId, requestId),
          }),
        read: readRequest,
      }),
    /**
     * With `actorTokens`, the client acts for each of those actors; with
     * `allActors`, for the token's actor and every one it owns at each call.
     */
    approve: (
      accessToken: string,
      mcpServerId: string,
      requestId: string,
      reach: { actorTokens?: string[]; allActors?: boolean } = {},
    ) =>
      call({
        run: () =>
          client(accessToken).mcpServers.approveMcpServerConsentRequest({
            path: pathOf(mcpServerId, requestId),
            // @ts-expect-error `all_actors` is newer than the pinned SDK's types, which send it as is.
            ...(reach.allActors ? { body: { all_actors: true } } : {}),
            ...(reach.actorTokens ? { body: { actor_tokens: reach.actorTokens } } : {}),
          }),
        read: readUrl('resume_url'),
      }),
    deny: (accessToken: string, mcpServerId: string, requestId: string) =>
      call({
        run: () =>
          client(accessToken).mcpServers.denyMcpServerConsentRequest({
            path: pathOf(mcpServerId, requestId),
          }),
        read: readUrl('redirect_url'),
      }),
  };
};

export type Consent = ReturnType<typeof createConsent>;
