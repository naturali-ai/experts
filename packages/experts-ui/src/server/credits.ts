import { NaturaliClient } from '@naturali/sdk';
import type { CreditsView } from '../shared/credits.js';
import { errorResponse, json } from './errors.js';
import type { ExpertIds } from './naturali.js';
import { call } from './sdk.js';

type Actor = { actorId: string; accessToken: string };
type Serve = (request: Request) => Promise<Response>;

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
 * The active actor's balance in the ledger the Expert names, read with its own
 * token: the Expert's actor policy reaches `actor:<actor_id>` and no other.
 */
export const createCreditRoutes = (args: {
  projectId: string;
  expert: () => Promise<ExpertIds | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  const read: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) {
        return errorResponse({
          status: 502,
          code: 'EXPERT_UNAVAILABLE',
          message: 'The Expert is unavailable right now.',
        });
      }
      const ledgerId = ids.creditsLedgerId;
      if (!ledgerId) {
        return errorResponse({ status: 404, code: 'NOT_FOUND', message: 'The Expert names no credits ledger.' });
      }
      const account = await call({
        run: () =>
          new NaturaliClient({ token: actor.accessToken }).ledgers.getLedgerAccount({
            path: {
              project_id: args.projectId,
              ledger_id: ledgerId,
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
