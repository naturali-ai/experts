import { NaturaliClient } from '@naturali/sdk';
import type { CreditsView } from '../shared/credits.js';
import { errorResponse, json } from './errors.js';
import type { ExpertIds, Naturali } from './naturali.js';
import { call, type Refusal } from './sdk.js';

/** `credits` on `createExpertsHandler`. */
export type CreditsConfig = {
  /**
   * The Credits page's path, where a checkout returns the person: the same as
   * the app's `paths.credits`. Default `/credits`.
   */
  path?: string;
};

type Actor = { actorId: string; accessToken: string };
type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

const DEFAULT_PATH = '/credits';

/** The ledger account the binding charges for an actor. */
const accountOf = (actorId: string) => `actor:${actorId}`;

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

const relay = (refusal: Refusal) =>
  errorResponse({ status: refusal.status, code: refusal.code, message: refusal.message });

// The project key's own refusal is the server's to fix, not the person's.
const relayKey = (refusal: Refusal) => {
  if (refusal.status !== 401 && refusal.status !== 403) return relay(refusal);
  console.error(`experts-ui: naturali refused a credits call (${refusal.status} ${refusal.code})`);
  return errorResponse({
    status: 502,
    code: 'CREDITS_UNAVAILABLE',
    message: 'Credits are unavailable right now.',
  });
};

/** The Credits page's path, without a trailing slash; throws on anything but a path. */
export const readCreditsPath = (config: CreditsConfig | undefined): string => {
  const path = config?.path ?? DEFAULT_PATH;
  if (!/^\/(?![/\\])[^?#\s\\]*$/.test(path)) {
    throw new Error('createExpertsHandler: `credits.path` must be a path such as "/credits".');
  }
  return path.replace(/\/+$/, '');
};

/**
 * The active actor's credits in the ledger the Expert names, and the project's
 * packages of that ledger. The balance is read with the actor's own token; a
 * checkout is opened with the project key, always for the active actor.
 */
export const createCreditRoutes = (args: {
  projectId: string;
  naturali: Naturali;
  /** The Credits page's path. */
  path: string;
  publicOrigin: string | null;
  expert: () => Promise<ExpertIds | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  const { naturali } = args;

  const withLedger = (
    request: Request,
    run: (actor: Actor, ledgerId: string) => Promise<Response>,
  ): Promise<Response> =>
    args.withActor(request, async (actor) => {
      const ids = await args.expert();
      if (!ids) {
        return errorResponse({
          status: 502,
          code: 'EXPERT_UNAVAILABLE',
          message: 'The Expert is unavailable right now.',
        });
      }
      if (!ids.creditsLedgerId) {
        return errorResponse({ status: 404, code: 'NOT_FOUND', message: 'The Expert names no credits ledger.' });
      }
      return run(actor, ids.creditsLedgerId);
    });

  const read: Serve = (request) =>
    withLedger(request, async (actor, ledgerId) => {
      const account = await call({
        run: () =>
          new NaturaliClient({ token: actor.accessToken }).ledgers.getLedgerAccount({
            path: {
              project_id: args.projectId,
              ledger_id: ledgerId,
              key: accountOf(actor.actorId),
            },
          }),
        read: readAccount,
      });
      if (account.ok) return json({ status: 200, body: { credits: account.value } });
      // No account opened yet, or a grant that does not reach it: nothing to show.
      if (account.refusal.status === 404) return json({ status: 200, body: { credits: null } });
      return relay(account.refusal);
    });

  const packages: Serve = (request) =>
    withLedger(request, async (_actor, ledgerId) => {
      const listed = await naturali.listCreditPackages();
      if (!listed.ok) return relayKey(listed.refusal);
      const sold = listed.value
        .filter((item) => item.ledgerId === ledgerId)
        .map((item) => item.view)
        .sort((a, b) => Number(a.price) - Number(b.price));
      return json({ status: 200, body: { packages: sold } });
    });

  // The body names nothing: the payer is the session's and the return URLs the app's.
  const checkout: Serve = (request, params) =>
    withLedger(request, async (actor, ledgerId) => {
      const found = await naturali.getCreditPackage(params.creditPackageId ?? '');
      if (!found.ok) return relayKey(found.refusal);
      if (found.value.ledgerId !== ledgerId) {
        return errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such package.' });
      }
      const page = `${args.publicOrigin ?? new URL(request.url).origin}${args.path || '/'}`;
      const opened = await naturali.createCheckout({
        creditPackageId: found.value.view.id,
        actorId: actor.actorId,
        // Stripe fills the braces in, so they are never encoded.
        successUrl: `${page}?checkout={CHECKOUT_SESSION_ID}`,
        cancelUrl: page,
      });
      if (!opened.ok) return relayKey(opened.refusal);
      return json({ status: 201, body: { checkout_url: opened.value } });
    });

  return {
    credits: { GET: read },
    'credit-packages': { GET: packages },
    'credit-packages/:creditPackageId/checkouts': { POST: checkout },
  };
};
