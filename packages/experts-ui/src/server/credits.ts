import { NaturaliClient } from '@naturali/sdk';
import type { CreditsView } from '../shared/credits.js';
import { errorResponse, json } from './errors.js';
import { call } from './sdk.js';

type Actor = { actorId: string; accessToken: string };
type Serve = (request: Request) => Promise<Response>;

export type CreditsConfig = {
  /** The ledger (`ldg_…`) holding each actor's account, keyed `actor:<actor_id>`. */
  ledgerId: string;
  /**
   * A policy (`pol_…`) allowing `ledgers:GetLedgerAccount` on the actor's own
   * account; every actor token the handler mints acts under it too.
   */
  policyId: string;
};

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export const validateCredits = (credits: CreditsConfig | undefined): CreditsConfig | null => {
  if (credits === undefined) return null;
  for (const [name, kind] of [['ledgerId', 'ledger'], ['policyId', 'policy']] as const) {
    const value: unknown = credits[name];
    if (typeof value !== 'string' || !ID.test(value)) {
      throw new Error(`createExpertsHandler: \`credits.${name}\` must be a ${kind} id.`);
    }
  }
  return { ledgerId: credits.ledgerId, policyId: credits.policyId };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readAccount = (data: unknown): CreditsView | null => {
  if (!isRecord(data) || typeof data.balance !== 'string') return null;
  return {
    balance: data.balance,
    min_balance: typeof data.min_balance === 'string' ? data.min_balance : null,
    frozen: data.status === 'frozen',
  };
};

/**
 * The active actor's balance, read with its own token: the actor's grant
 * decides whether it reaches `actor:<actor_id>`, never the project key.
 */
export const createCreditRoutes = (args: {
  projectId: string;
  ledgerId: string;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  const read: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const account = await call({
        run: () =>
          new NaturaliClient({ token: actor.accessToken }).ledgers.getLedgerAccount({
            path: {
              project_id: args.projectId,
              ledger_id: args.ledgerId,
              key: `actor:${actor.actorId}`,
            },
          }),
        read: readAccount,
      });
      if (account.ok) return json({ status: 200, body: { credits: account.value } });
      // No account opened yet, or a grant that does not reach it: nothing to show.
      if (account.refusal.status === 404) return json({ status: 200, body: { credits: null } });
      return errorResponse({
        status: account.refusal.status,
        code: account.refusal.code,
        message: account.refusal.message,
      });
    });
  return { credits: { GET: read } };
};
