import type { ExpertIds, Naturali, Tokens } from './naturali.js';
import type { Outcome } from './sdk.js';

/** Mints an actor token under the Expert's actor policy, in `groupId` when it is given. */
export type Mint = (args: { actorId: string; groupId?: string }) => Promise<Outcome<Tokens>>;

export const createMint =
  (args: {
    naturali: Naturali;
    expert: () => Promise<ExpertIds | null>;
    audience: string;
  }): Mint =>
  async ({ actorId, groupId }) => {
    const ids = await args.expert();
    if (!ids) {
      return {
        ok: false,
        refusal: { status: 502, code: 'EXPERT_UNAVAILABLE', message: 'The Expert could not be read.' },
      };
    }
    return args.naturali.createActorToken({
      actorId,
      audience: args.audience,
      policyIds: [ids.actorPolicyId],
      groupId: groupId ?? null,
    });
  };
