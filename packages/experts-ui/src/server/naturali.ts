import type { ClientFor } from './client.js';
import { UNPAYABLE_CODE, type CreditPackageView, type CreditsView } from '../shared/credits.js';
import type { GroupRole, GroupView } from '../shared/groups.js';
import type { CitedSource } from './citations.js';
import { isRecord, readDefinition, readPlaybook } from './definitions.js';
import { readText } from './readText.js';
import { call, type SdkResult } from './sdk.js';

export type Tokens = {
  actorId: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresAt: number | null;
};

/** The account an OAuth sign-in read from its provider. */
export type SignInProfile = {
  id: string;
  name: string | null;
  username: string | null;
  email: string | null;
  avatarUrl: string | null;
};

export type OauthSignIn = Tokens & {
  created: boolean;
  profile: SignInProfile;
  /** The profile's address when the provider says it verified it. */
  verifiedEmail: string | null;
};

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const readOauthSignIn = (data: unknown): OauthSignIn | null => {
  const tokens = readTokens({ data });
  if (!tokens || !isRecord(data) || !isRecord(data.profile)) return null;
  const id = text(data.profile.id);
  if (!id) return null;
  return {
    ...tokens,
    created: data.created === true,
    profile: {
      id,
      name: text(data.profile.name),
      username: text(data.profile.username),
      email: text(data.profile.email),
      avatarUrl: text(data.profile.avatar_url),
    },
    verifiedEmail: data.profile.email_verified === true ? text(data.profile.email) : null,
  };
};

const readTokens = (args: {
  data: unknown;
  actorId?: string;
}): Tokens | null => {
  const data = args.data;
  if (typeof data !== 'object' || data === null) return null;
  const actorId = 'actor_id' in data ? data.actor_id : args.actorId;
  const accessToken = 'access_token' in data ? data.access_token : undefined;
  const refreshToken = 'refresh_token' in data ? data.refresh_token : undefined;
  const expiresIn = 'expires_in' in data ? data.expires_in : undefined;
  const expiresAt = 'expires_at' in data ? data.expires_at : undefined;
  if (
    typeof actorId !== 'string' ||
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number'
  ) {
    return null;
  }
  const refreshExpiresAt =
    typeof expiresAt === 'string' && !Number.isNaN(Date.parse(expiresAt))
      ? Date.parse(expiresAt)
      : null;
  return { actorId, accessToken, refreshToken, expiresIn, refreshExpiresAt };
};

/** The MCP server the Expert serves the person, once its deploy generated it. */
export type ExpertMcp = { serverId: string; actions: string[] };

export type ExpertIds = {
  agentId: string;
  /** What a person's access token is granted: the Expert's generated actor policy first. */
  actorPolicyIds: string[];
  /** The ledger of each person's `actor:<actor_id>` credits account, or `null`. */
  creditsLedgerId: string | null;
  /** The entry playbook first, then the others, without repeats. */
  playbookIds: string[];
  mcp: ExpertMcp | null;
};

const readPlaybookIds = (data: object): string[] => {
  const entry = 'entry_playbook_id' in data ? data.entry_playbook_id : undefined;
  const others = 'playbook_ids' in data && Array.isArray(data.playbook_ids) ? data.playbook_ids : [];
  const ids = [entry, ...others].filter((id): id is string => typeof id === 'string' && !!id);
  return [...new Set(ids)];
};

const readMcp = (data: object, generated: object): ExpertMcp | null => {
  const serverId = 'mcp_server_id' in generated ? generated.mcp_server_id : undefined;
  const mcp = 'mcp' in data ? data.mcp : undefined;
  if (typeof serverId !== 'string' || !serverId || !isRecord(mcp) || !Array.isArray(mcp.actions)) {
    return null;
  }
  const actions = mcp.actions.filter((action): action is string => typeof action === 'string');
  return { serverId, actions };
};

const readCreditsLedgerId = (data: object): string | null => {
  const id = 'credits_ledger_id' in data ? data.credits_ledger_id : undefined;
  return typeof id === 'string' && id ? id : null;
};

// `null` until the Expert's deploy has generated both.
const readExpert = (data: unknown): ExpertIds | null => {
  if (typeof data !== 'object' || data === null || !('generated' in data)) return null;
  const generated = data.generated;
  if (typeof generated !== 'object' || generated === null) return null;
  const agentId = 'agent_id' in generated ? generated.agent_id : undefined;
  const actorPolicyId = 'actor_policy_id' in generated ? generated.actor_policy_id : undefined;
  if (typeof agentId !== 'string' || !agentId) return null;
  if (typeof actorPolicyId !== 'string' || !actorPolicyId) return null;
  return {
    agentId,
    actorPolicyIds: [actorPolicyId],
    creditsLedgerId: readCreditsLedgerId(data),
    playbookIds: readPlaybookIds(data),
    mcp: readMcp(data, generated),
  };
};

export type McpServerRead = {
  url: string;
  title: string | null;
  /** Every tool it serves, the session operations included. */
  tools: { name: string; description: string | null }[];
};

const readMcpServer = (data: unknown): McpServerRead | null => {
  if (!isRecord(data) || typeof data.url !== 'string' || !data.url) return null;
  const title = typeof data.title === 'string' && data.title ? data.title : null;
  const tools = (Array.isArray(data.tools) ? data.tools : []).flatMap((tool: unknown) => {
    if (!isRecord(tool) || typeof tool.name !== 'string' || !tool.name) return [];
    const description =
      typeof tool.description === 'string' && tool.description ? tool.description : null;
    return [{ name: tool.name, description }];
  });
  return { url: data.url, title, tools };
};

export type GrantRead = {
  id: string;
  actorId: string;
  /** Whether it reaches every actor `actorId` owns. */
  allActors: boolean;
  clientName: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
};

// The SDK types these as `Date`; the wire carries ISO strings.
const isoOf = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
};

const readGrant = (value: unknown): GrantRead | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.actor_id !== 'string') {
    return null;
  }
  return {
    id: value.id,
    actorId: value.actor_id,
    allActors: value.all_actors === true,
    clientName: typeof value.client_name === 'string' && value.client_name ? value.client_name : null,
    createdAt: isoOf(value.created_at),
    lastUsedAt: isoOf(value.last_used_at),
  };
};

const readGrants = (data: unknown): { grants: GrantRead[]; nextCursor: string | null } | null => {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const grants = data.data.map(readGrant).filter((grant): grant is GrantRead => grant !== null);
  const nextCursor = typeof data.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null;
  return { grants, nextCursor };
};

/** An OAuth connection of an actor through one client. */
export type ConnectionRead = {
  id: string;
  status: string | null;
  /** The scopes the provider granted. */
  scopes: string[];
  connectedAt: string | null;
  createdAt: string | null;
};

const readScopes = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((scope): scope is string => typeof scope === 'string') : [];

const readConnection = (item: unknown): ConnectionRead[] => {
  if (!isRecord(item)) return [];
  const id = text(item.id);
  return id
    ? [
        {
          id,
          status: text(item.status),
          scopes: readScopes(item.scopes),
          connectedAt: isoOf(item.connected_at),
          createdAt: isoOf(item.created_at),
        },
      ]
    : [];
};

/** One of an actor's sign-in identities, `<provider>:<id>`. */
export type IdentityRead = { identity: string; provider: string | null; createdAt: string | null };

const readIdentities = (
  data: unknown,
): { identities: IdentityRead[]; nextCursor: string | null } | null => {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const identities = data.data.flatMap((item): IdentityRead[] => {
    if (!isRecord(item)) return [];
    const identity = text(item.identity);
    if (!identity) return [];
    return [{ identity, provider: text(item.provider), createdAt: isoOf(item.created_at) }];
  });
  return { identities, nextCursor: text(data.next_cursor) };
};

/** An actor of the project, as a profile reads it. */
export type ActorRead = {
  id: string;
  name: string | null;
  /** The actor that owns it; a profile's is the person's. */
  ownerActorId: string | null;
  /** Its sign-in identities, `<provider>:<id>`. */
  identities: string[];
  createdAt: string | null;
};

export const readActor = (data: unknown): ActorRead | null => {
  if (!isRecord(data)) return null;
  const id = text(data.id);
  if (!id) return null;
  const identities = Array.isArray(data.identities)
    ? data.identities.filter((identity): identity is string => typeof identity === 'string')
    : [];
  return {
    id,
    name: text(data.name),
    ownerActorId: text(data.owner_actor_id),
    identities,
    createdAt: isoOf(data.created_at),
  };
};

const readActors = (data: unknown): { actors: ActorRead[]; nextCursor: string | null } | null => {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const actors = data.data.map(readActor).filter((actor): actor is ActorRead => actor !== null);
  return { actors, nextCursor: text(data.next_cursor) };
};

export type GroupMemberRead = { actorId: string; role: GroupRole };

const readGroup = (data: unknown): GroupView | null => {
  if (!isRecord(data)) return null;
  const id = text(data.id);
  return id ? { id, name: text(data.name) ?? id } : null;
};

const readGroups = (data: unknown): { groups: GroupView[]; nextCursor: string | null } | null => {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const groups = data.data.map(readGroup).filter((group): group is GroupView => group !== null);
  return { groups, nextCursor: text(data.next_cursor) };
};

const readGroupMembers = (
  data: unknown,
): { members: GroupMemberRead[]; nextCursor: string | null } | null => {
  if (!isRecord(data) || !Array.isArray(data.data)) return null;
  const members = data.data.flatMap((item): GroupMemberRead[] => {
    if (!isRecord(item)) return [];
    const actorId = text(item.actor_id);
    // Any role but admin reads as the one that may less.
    return actorId ? [{ actorId, role: item.role === 'admin' ? 'admin' : 'member' }] : [];
  });
  return { members, nextCursor: text(data.next_cursor) };
};

/** A credit package and the ledger its credits are of. */
export type CreditPackageRead = { view: CreditPackageView; ledgerId: string };

const readCreditPackage = (data: unknown): CreditPackageRead | null => {
  if (!isRecord(data)) return null;
  const { id, name, credits, price, currency, ledger_id: ledgerId } = data;
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof credits !== 'string' ||
    typeof price !== 'string' ||
    typeof currency !== 'string' ||
    typeof ledgerId !== 'string'
  ) {
    return null;
  }
  return { view: { id, name, credits, price, currency }, ledgerId };
};

export const readAccount = (data: unknown): CreditsView | null => {
  if (!isRecord(data) || typeof data.balance !== 'string') return null;
  return {
    balance: data.balance,
    min_balance: typeof data.min_balance === 'string' ? data.min_balance : null,
    frozen: data.status === 'frozen',
  };
};

/** A movement of credits between two accounts of a ledger. */
export type TransferRead = {
  id: string;
  from: string;
  to: string;
  amount: string;
  externalRef: string | null;
  metadata: Record<string, unknown>;
  createdAt: string | null;
};

const readTransfer = (data: unknown): TransferRead | null => {
  if (!isRecord(data)) return null;
  const { id, from, to, amount } = data;
  if (
    typeof id !== 'string' ||
    typeof from !== 'string' ||
    typeof to !== 'string' ||
    typeof amount !== 'string'
  ) {
    return null;
  }
  return {
    id,
    from,
    to,
    amount,
    externalRef: text(data.external_ref),
    metadata: isRecord(data.metadata) ? data.metadata : {},
    createdAt: isoOf(data.created_at),
  };
};

// Called by path: naturali's spec has no `allow_last` on the typed method.
const IDENTITY_URL = '/v1/projects/{project_id}/actors/{actor_id}/identities/{identity}';

const readAddress = (data: unknown): { id: string; actorId: string | null } | null => {
  const id = isRecord(data) ? text(data.id) : null;
  return isRecord(data) && id ? { id, actorId: text(data.actor_id) } : null;
};

// A run refused for payment waits, queued, with the refusal as its error until
// the case resumes; one that failed is settled, and resuming does not run it.
const isUnpaid = (run: unknown): boolean =>
  isRecord(run) &&
  run.status === 'queued' &&
  isRecord(run.error) &&
  run.error.code === UNPAYABLE_CODE;

/** An address of the project's channels that speaks as an actor. */
export type ActorAddressRead = {
  id: string;
  actorId: string | null;
  /** The kind of channel it writes from, such as `whatsapp`. */
  kind: string;
  /** The provider's own id of the person there. */
  place: string;
  name: string | null;
};

// An identifier is `<kind>:<place_prefix>:<place>`.
const readActorAddress = (data: unknown): ActorAddressRead[] => {
  const address = readAddress(data);
  const identifier = isRecord(data) ? text(data.identifier) : null;
  if (!address || !identifier || !isRecord(data)) return [];
  const [kind = '', , ...place] = identifier.split(':');
  return [{ ...address, kind, place: place.join(':'), name: text(data.display_name) }];
};

type CaseOf = { caseId: string; actorId: string; playbookId: string };

// Every call here carries the project API key; nothing else in the package
// holds it.
const TOOL_OUTPUT_MAX_BYTES = 1024 * 1024;

const OUTPUT_TOO_LARGE: SdkResult = {
  error: {
    error: { code: 'TOOL_RESPONSE_TOO_LARGE', message: 'The output passes the limit of a screen.' },
  },
};

// Wrapped: a tool's output may be `null`.
const readOutput = (body: string): { output: unknown } | null => {
  if (!body) return { output: null };
  try {
    return { output: JSON.parse(body) as unknown };
  } catch {
    return null;
  }
};

export const createNaturali = (args: {
  apiKey: string;
  projectId: string;
  clientFor: ClientFor;
}) => {
  const client = args.clientFor(args.apiKey);
  const path = { project_id: args.projectId };
  return {
    getExpert: (expertId: string) =>
      call({
        run: () => client.experts.getExpert({ path: { ...path, expert_id: expertId } }),
        read: readExpert,
      }),
    getPlaybook: (playbookId: string) =>
      call({
        run: () => client.playbooks.getPlaybook({ path: { ...path, playbook_id: playbookId } }),
        read: readPlaybook,
      }),
    getDefinition: (playbookId: string, version: number) =>
      call({
        run: () =>
          client.playbooks.getPlaybookVersion({
            path: { ...path, playbook_id: playbookId, version },
          }),
        read: (data) =>
          isRecord(data) && isRecord(data.config) ? readDefinition(data.config.definition) : null,
      }),
    /**
     * Whether a run of the paused case waits because its person cannot pay.
     * `actorId` and `playbookId` make a case of another person or playbook
     * `404`, here and in `resumeCase`.
     */
    isCaseUnpaid: (args: CaseOf) =>
      call({
        run: () =>
          client.playbooks.listPlaybookCaseExecutions({
            path: { ...path, case_id: args.caseId },
            query: { actor_id: args.actorId, playbook_id: args.playbookId, limit: 100 },
          }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.data) ? { unpaid: data.data.some(isUnpaid) } : null,
      }),
    resumeCase: (args: CaseOf) =>
      call({
        run: () =>
          client.playbooks.resumePlaybookCase({
            path: { ...path, case_id: args.caseId },
            query: { actor_id: args.actorId, playbook_id: args.playbookId },
          }),
        read: () => true as const,
      }),
    /** Runs a tool for `actorId`, which the server vouches is the person's. */
    callTool: (args: {
      toolId: string;
      action: string | undefined;
      input: Record<string, unknown>;
      actorId: string;
      signal: AbortSignal;
    }) =>
      call({
        run: async (): Promise<SdkResult> => {
          const called = await client.tools.callTool({
            path: { ...path, tool_id: args.toolId },
            body: {
              ...(args.action ? { action: args.action } : {}),
              input: args.input,
              actor_id: args.actorId,
            },
            signal: args.signal,
            parseAs: 'stream',
          });
          if (called.error !== undefined || !called.response?.ok) return called;
          const output = await readText(called.response.body, TOOL_OUTPUT_MAX_BYTES);
          return output === null ? OUTPUT_TOO_LARGE : { data: output, response: called.response };
        },
        read: (data) => (typeof data === 'string' ? readOutput(data) : null),
      }),
    getSourceName: (source: CitedSource) =>
      call({
        run: () =>
          source.kind === 'document'
            ? client.documents.getDocument({ path: { ...path, document_id: source.id } })
            : client.files.getFile({ path: { ...path, file_id: source.id } }),
        read: (data) =>
          isRecord(data) ? { name: text(data.title) ?? text(data.filename) } : null,
      }),
    getMcpServer: (mcpServerId: string) =>
      call({
        run: () =>
          client.mcpServers.getMcpServer({ path: { ...path, mcp_server_id: mcpServerId } }),
        read: readMcpServer,
      }),
    listGrants: (args: { mcpServerId: string; actorId: string; cursor: string | null }) =>
      call({
        run: () =>
          client.mcpServers.listMcpServerGrants({
            path: { ...path, mcp_server_id: args.mcpServerId },
            query: {
              actor_id: args.actorId,
              limit: 100,
              ...(args.cursor ? { cursor: args.cursor } : {}),
            },
          }),
        read: readGrants,
      }),
    revokeGrant: (args: { mcpServerId: string; grantId: string }) =>
      call({
        run: () =>
          client.mcpServers.revokeMcpServerGrant({
            path: { ...path, mcp_server_id: args.mcpServerId, grant_id: args.grantId },
          }),
        read: () => true as const,
      }),
    sendCode: (body: { email: string }) =>
      call({
        run: () => client.actorAuth.sendActorSignInCode({ path, body }),
        read: () => true as const,
      }),
    verifyCode: (body: { email: string; code: string; audience: string; policyIds: string[] }) =>
      call({
        run: () =>
          client.actorAuth.verifyActorSignInCode({
            path,
            body: {
              email: body.email,
              code: body.code,
              audience: body.audience,
              policy_ids: body.policyIds,
            },
          }),
        read: (data) => {
          const tokens = readTokens({ data });
          return tokens ? { ...tokens, created: isRecord(data) && data.created === true } : null;
        },
      }),
    startOauthSignIn: (body: { oauthClientId: string; returnUrl: string }) =>
      call({
        run: () =>
          client.oauthConnections.createOauthConnection({
            path,
            body: { oauth_client_id: body.oauthClientId, return_url: body.returnUrl, sign_in: true },
          }),
        read: (data) => (isRecord(data) ? text(data.authorize_url) : null),
      }),
    verifyOauthSignIn: (body: { signInCode: string; audience: string; policyIds: string[] }) =>
      call({
        run: () =>
          client.oauthConnections.verifyOauthSignIn({
            path,
            body: {
              sign_in_code: body.signInCode,
              audience: body.audience,
              policy_ids: body.policyIds,
            },
          }),
        read: readOauthSignIn,
      }),
    /**
     * Starts linking the person's account at a provider to their actor: the
     * callback links `<provider>:<account id>` as one of its identities.
     */
    startAccountLink: (body: { oauthClientId: string; actorId: string; returnUrl: string }) =>
      call({
        run: () =>
          client.oauthConnections.createOauthConnection({
            path,
            body: {
              oauth_client_id: body.oauthClientId,
              actor_id: body.actorId,
              link: true,
              return_url: body.returnUrl,
            },
          }),
        read: (data) => (isRecord(data) ? text(data.authorize_url) : null),
      }),
    /** Starts an OAuth connection of the actor that tool calls use as them. */
    startConnection: (body: { oauthClientId: string; actorId: string; returnUrl: string }) =>
      call({
        run: () =>
          client.oauthConnections.createOauthConnection({
            path,
            body: {
              oauth_client_id: body.oauthClientId,
              actor_id: body.actorId,
              return_url: body.returnUrl,
            },
          }),
        read: (data) => (isRecord(data) ? text(data.authorize_url) : null),
      }),
    listIdentities: (args: { actorId: string; cursor: string | null }) =>
      call({
        run: () =>
          client.actors.listActorIdentities({
            path: { ...path, actor_id: args.actorId },
            query: { limit: 100, ...(args.cursor ? { cursor: args.cursor } : {}) },
          }),
        read: readIdentities,
      }),
    /** `last` leaves the actor with no identity, which naturali refuses unless asked. */
    unlinkIdentity: (args: { actorId: string; identity: string; last: boolean }) =>
      call({
        run: () =>
          client.http.delete({
            url: IDENTITY_URL,
            path: { ...path, actor_id: args.actorId, identity: args.identity },
            query: args.last ? { allow_last: true } : {},
          }),
        read: () => true as const,
      }),
    /** The address with this identifier; `address` is `null` when there is none. */
    findAddress: (identifier: string) =>
      call({
        run: () => client.addresses.listAddresses({ path, query: { identifier } }),
        read: (data) => {
          if (!isRecord(data) || !Array.isArray(data.data)) return null;
          const [first] = data.data;
          if (first === undefined) return { address: null };
          const address = readAddress(first);
          return address && { address };
        },
      }),
    /**
     * The addresses that speak as the actor, 100 at most. Each names the actor
     * it is bound to: check it before showing or releasing one.
     */
    listActorAddresses: (actorId: string) =>
      call({
        run: () => client.addresses.listAddresses({ path, query: { actor_id: actorId, limit: 100 } }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.data)
            ? data.data.flatMap(readActorAddress)
            : null,
      }),
    /** Finds or creates the address: one already there answers with the actor it has. */
    createAddress: (args: { identifier: string; actorId: string }) =>
      call({
        run: () =>
          client.addresses.createAddress({
            path,
            body: { identifier: args.identifier, actor_id: args.actorId },
          }),
        read: readAddress,
      }),
    /** Binds an address to an actor, or releases it with `null`. */
    setAddressActor: (args: { addressId: string; actorId: string | null }) =>
      call({
        run: () =>
          client.addresses.updateAddress({
            path: { ...path, address_id: args.addressId },
            body: { actor_id: args.actorId },
          }),
        read: () => true as const,
      }),
    listConnections: (args: { actorId: string; oauthClientId: string }) =>
      call({
        run: () =>
          client.oauthConnections.listOauthConnections({
            path,
            query: { actor_id: args.actorId, oauth_client_id: args.oauthClientId, limit: 100 },
          }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.data) ? data.data.flatMap(readConnection) : null,
      }),
    /** The scopes an OAuth client requests at authorization. */
    getClientScopes: (oauthClientId: string) =>
      call({
        run: () =>
          client.oauthClients.getOauthClient({
            path: { ...path, oauth_client_id: oauthClientId },
          }),
        read: (data) => (isRecord(data) && Array.isArray(data.scopes) ? readScopes(data.scopes) : null),
      }),
    deleteConnection: (oauthConnectionId: string) =>
      call({
        run: () =>
          client.oauthConnections.deleteOauthConnection({
            path: { ...path, oauth_connection_id: oauthConnectionId },
          }),
        read: () => true as const,
      }),
    /** The project's packages, 100 at most; `active` ones are on sale. */
    listCreditPackages: (args: { status: 'active' | null }) =>
      call({
        run: () =>
          client.stripe.listCreditPackages({
            path,
            query: { limit: 100, ...(args.status ? { status: args.status } : {}) },
          }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.data)
            ? data.data.flatMap((item) => readCreditPackage(item) ?? [])
            : null,
      }),
    getCreditPackage: (creditPackageId: string) =>
      call({
        run: () =>
          client.stripe.getCreditPackage({
            path: { ...path, credit_package_id: creditPackageId },
          }),
        read: readCreditPackage,
      }),
    /** Opens the payment page of a package for its payer; answers its URL. */
    createCheckout: (args: {
      creditPackageId: string;
      payer: { type: 'actor' | 'actor_group'; id: string };
      /** Who opens it; default the project key's. */
      client?: ReturnType<ClientFor>;
      successUrl: string;
      cancelUrl: string;
    }) =>
      call({
        run: () =>
          (args.client ?? client).stripe.createCreditPackageCheckout({
            path: { ...path, credit_package_id: args.creditPackageId },
            body: {
              payer: args.payer,
              success_url: args.successUrl,
              cancel_url: args.cancelUrl,
            },
          }),
        read: (data) => (isRecord(data) ? text(data.checkout_url) : null),
      }),
    getAccount: (args: { ledgerId: string; account: string }) =>
      call({
        run: () =>
          client.ledgers.getLedgerAccount({
            path: { ...path, ledger_id: args.ledgerId, key: args.account },
          }),
        read: readAccount,
      }),
    /** Opens a ledger account; one already open stays as it is. */
    openAccount: (args: { ledgerId: string; account: string }) =>
      call({
        run: () =>
          client.ledgers.putLedgerAccount({
            path: { ...path, ledger_id: args.ledgerId, key: args.account },
            body: {},
          }),
        read: () => true as const,
      }),
    /** The transfers from or to an account, newest first. */
    listTransfers: (args: { ledgerId: string; account: string; cursor: string | null }) =>
      call({
        run: () =>
          client.ledgers.listLedgerTransfers({
            path: { ...path, ledger_id: args.ledgerId },
            query: {
              account: args.account,
              limit: 100,
              ...(args.cursor ? { cursor: args.cursor } : {}),
            },
          }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.data)
            ? {
                transfers: data.data.flatMap((item) => readTransfer(item) ?? []),
                nextCursor: text(data.next_cursor),
              }
            : null,
      }),
    createTransfer: (args: {
      ledgerId: string;
      from: string;
      to: string;
      amount: string;
      externalRef: string;
      description: string;
    }) =>
      call({
        run: () =>
          client.ledgers.createLedgerTransfer({
            path: { ...path, ledger_id: args.ledgerId },
            body: {
              from: args.from,
              to: args.to,
              amount: args.amount,
              external_ref: args.externalRef,
              description: args.description,
            },
          }),
        read: () => true as const,
      }),
    /** Deletes the actor and everything that belongs to it in the project. */
    deleteActor: (actorId: string) =>
      call({
        run: () => client.actors.deleteActor({ path: { ...path, actor_id: actorId } }),
        read: () => true as const,
      }),
    /** Ends a subscription sold on the project's connected Stripe account at once. */
    cancelSubscriptionNow: (subscriptionId: string) =>
      call({
        run: () =>
          client.stripe.cancelStripeSubscription({
            path: { ...path, subscription_id: subscriptionId },
            body: { at: 'now' },
          }),
        read: () => true as const,
      }),
    getActor: (actorId: string) =>
      call({
        run: () => client.actors.getActor({ path: { ...path, actor_id: actorId } }),
        read: readActor,
      }),
    /** The actors `ownerActorId` owns; a joined actor's id lists the one that stays. */
    listOwnedActors: (args: { ownerActorId: string; cursor: string | null }) =>
      call({
        run: () =>
          client.actors.listActors({
            path,
            query: {
              owner_actor_id: args.ownerActorId,
              limit: 100,
              ...(args.cursor ? { cursor: args.cursor } : {}),
            },
          }),
        read: readActors,
      }),
    createActor: (body: { name: string }) =>
      call({
        run: () => client.actors.createActor({ path, body: { name: body.name } }),
        read: readActor,
      }),
    /** Only the project key writes an owner: naturali refuses a request serving an actor. */
    setActorOwner: (args: { actorId: string; ownerActorId: string }) =>
      call({
        run: () =>
          client.actors.updateActor({
            path: { ...path, actor_id: args.actorId },
            body: { owner_actor_id: args.ownerActorId },
          }),
        read: readActor,
      }),
    renameActor: (args: { actorId: string; name: string }) =>
      call({
        run: () =>
          client.actors.updateActor({
            path: { ...path, actor_id: args.actorId },
            body: { name: args.name },
          }),
        read: readActor,
      }),
    /** The actor holding a sign-in identity, created with it when there is none. */
    findOrCreateActor: (body: { identity: string; name: string }) =>
      call({
        run: () =>
          client.actors.createActor({ path, body: { name: body.name, external_id: body.identity } }),
        read: readActor,
      }),
    /** The groups an actor is a member of. */
    listGroups: (args: { actorId: string; cursor: string | null }) =>
      call({
        run: () =>
          client.actorGroups.listActorGroups({
            path,
            query: {
              actor_id: args.actorId,
              limit: 100,
              ...(args.cursor ? { cursor: args.cursor } : {}),
            },
          }),
        read: readGroups,
      }),
    getGroup: (groupId: string) =>
      call({
        run: () =>
          client.actorGroups.getActorGroup({ path: { ...path, actor_group_id: groupId } }),
        read: readGroup,
      }),
    /** The policies that grant a group's `member` role actions on the group. */
    listMemberPolicyIds: (groupId: string) =>
      call({
        run: () =>
          client.actorGroups.getActorGroup({ path: { ...path, actor_group_id: groupId } }),
        read: (data) =>
          isRecord(data) && Array.isArray(data.member_policy_ids)
            ? data.member_policy_ids.filter((id) => typeof id === 'string')
            : null,
      }),
    listGroupMembers: (args: { groupId: string; limit: number; cursor: string | null }) =>
      call({
        run: () =>
          client.actorGroups.listActorGroupMembers({
            path: { ...path, actor_group_id: args.groupId },
            query: { limit: args.limit, ...(args.cursor ? { cursor: args.cursor } : {}) },
          }),
        read: readGroupMembers,
      }),
    /** Adds an actor to a group, or changes the role it has. */
    putGroupMember: (args: { groupId: string; actorId: string; role: GroupRole }) =>
      call({
        run: () =>
          client.actorGroups.putActorGroupMember({
            path: { ...path, actor_group_id: args.groupId, actor_id: args.actorId },
            body: { role: args.role },
          }),
        read: () => true as const,
      }),
    removeGroupMember: (args: { groupId: string; actorId: string }) =>
      call({
        run: () =>
          client.actorGroups.removeActorGroupMember({
            path: { ...path, actor_group_id: args.groupId, actor_id: args.actorId },
          }),
        read: () => true as const,
      }),
    /** Mints an actor token for `actorId`; only for an actor the server vouches is the person's. */
    createActorToken: (body: {
      actorId: string;
      audience: string;
      policyIds: string[];
      groupId: string | null;
    }) =>
      call({
        run: () =>
          client.actorTokens.createActorToken({
            path,
            body: {
              actor_id: body.actorId,
              audience: body.audience,
              policy_ids: body.policyIds,
              ...(body.groupId ? { actor_group_id: body.groupId } : {}),
            },
          }),
        read: (data) => readTokens({ data, actorId: body.actorId }),
      }),
    refresh: (body: { refreshToken: string; actorId: string }) =>
      call({
        run: () =>
          client.actorTokens.refreshActorToken({
            path,
            body: { refresh_token: body.refreshToken },
          }),
        read: (data) => readTokens({ data, actorId: body.actorId }),
      }),
  };
};

export type Naturali = ReturnType<typeof createNaturali>;
