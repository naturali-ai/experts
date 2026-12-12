import { NaturaliClient } from '@naturali/sdk';
import { isRecord, readDefinition, readPlaybook } from './definitions.js';
import { call } from './sdk.js';

export type Tokens = {
  actorId: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresAt: number | null;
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

export type ExpertIds = {
  agentId: string;
  actorPolicyId: string;
  /** The entry playbook first, then the others, without repeats. */
  playbookIds: string[];
};

const readPlaybookIds = (data: object): string[] => {
  const entry = 'entry_playbook_id' in data ? data.entry_playbook_id : undefined;
  const others = 'playbook_ids' in data && Array.isArray(data.playbook_ids) ? data.playbook_ids : [];
  const ids = [entry, ...others].filter((id): id is string => typeof id === 'string' && !!id);
  return [...new Set(ids)];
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
  return { agentId, actorPolicyId, playbookIds: readPlaybookIds(data) };
};

// Every call here carries the project API key; nothing else in the package
// holds it.
export const createNaturali = (args: { apiKey: string; projectId: string }) => {
  const client = new NaturaliClient({ token: args.apiKey });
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
        read: (data) => readTokens({ data }),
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
