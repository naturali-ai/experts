import type { ClientFor } from './client.js';
import type { CheckoutView, CreditTransferView } from '../shared/credits.js';
import { errorResponse, json, relayRefusal } from './errors.js';
import { groupRoleOf } from './groups.js';
import { readAccount, type ExpertIds, type Naturali, type TransferRead } from './naturali.js';
import { call, type Outcome, type Refusal } from './sdk.js';
import type { ReadOwnActor } from './sessionActor.js';

/** `credits` on `createExpertsHandler`. */
export type CreditsConfig = {
  /**
   * The Credits page's path, where a checkout returns the person: the same as
   * the app's `paths.credits`. Default `/credits`.
   */
  path?: string;
} & (
  | {
      /**
       * What each actor gets once, a decimal string in the ledger's unit such as
       * `"150"`, in an account the handler opens for it.
       */
      welcome: string;
      /** The key of the ledger account the welcome credits are paid from. */
      from: string;
    }
  | { welcome?: undefined; from?: undefined }
);

type Actor = {
  actorId: string;
  accessToken: string;
  personActorId: string;
  personAccessToken: string;
  groupId: string | null;
};
type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

const DEFAULT_PATH = '/credits';

/** The ledger account the binding charges for an actor. */
const accountOf = (actorId: string) => `actor:${actorId}`;

/** The one it charges for every call made in a group. */
const groupAccountOf = (groupId: string) => `actor_group:${groupId}`;

/** The one the active actor spends from: the group's, in a group. */
const accountIn = (actor: Actor) =>
  actor.groupId ? groupAccountOf(actor.groupId) : accountOf(actor.actorId);

/** Names an actor's one welcome grant in the ledger. */
const welcomeRef = (actorId: string) => `welcome:${actorId}`;

/** Names the transfer that pays out a checkout: naturali writes it once the payment succeeds. */
const saleRef = (checkoutId: string) => `stripe:checkout_session:${checkoutId}`;

// A sale is looked up newest first, from a page the person has just returned to.
const SALE_PAGES_MAX = 3;

const CURSOR_MAX = 512;

const SALE_KINDS: Record<string, 'purchase' | 'refund'> = {
  credit_package: 'purchase',
  credit_package_reversal: 'refund',
};

const relay = (refusal: Refusal) =>
  relayRefusal(refusal);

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

/** What an actor gets once and the account that pays it; `null` without the option. */
export const readWelcome = (
  config: CreditsConfig | undefined,
): { amount: string; from: string } | null => {
  if (config?.welcome === undefined && config?.from === undefined) return null;
  const { welcome: amount, from } = config;
  if (!amount || !from || !/^\d+(\.\d+)?$/.test(amount) || Number(amount) === 0) {
    throw new Error(
      'createExpertsHandler: `credits.welcome` must be an amount above zero such as "150", with `credits.from` naming the account that pays it.',
    );
  }
  return { amount, from };
};

/**
 * Opens an actor's account and grants its welcome credits, once per actor: the
 * ledger writes an `external_ref` once, whatever repeats or races it. A failure
 * is logged and refuses nothing, so the actor's next arrival grants them.
 */
export const createWelcome = (args: {
  welcome: { amount: string; from: string } | null;
  naturali: Naturali;
  expert: () => Promise<ExpertIds | null>;
}): ((actorId: string) => Promise<void>) => {
  const { welcome, naturali } = args;
  if (!welcome) return async () => {};
  const failed = (reason: string) =>
    console.error(`experts-ui: the welcome credits were not granted (${reason})`);
  return async (actorId) => {
    const ids = await args.expert();
    if (!ids) return failed('the Expert could not be read');
    const ledgerId = ids.creditsLedgerId;
    if (!ledgerId) return failed('the Expert names no credits ledger');
    const account = accountOf(actorId);
    const opened = await naturali.openAccount({ ledgerId, account });
    if (!opened.ok) return failed(`${opened.refusal.status} ${opened.refusal.code}`);
    const granted = await naturali.createTransfer({
      ledgerId,
      from: welcome.from,
      to: account,
      amount: welcome.amount,
      externalRef: welcomeRef(actorId),
      description: 'Welcome credits',
    });
    // A conflict is a grant already made with other values, such as another amount.
    if (!granted.ok && granted.refusal.code !== 'LEDGER_EXTERNAL_REF_CONFLICT') {
      failed(`${granted.refusal.status} ${granted.refusal.code}`);
    }
  };
};

const kindOf = (item: TransferRead, actorId: string): CreditTransferView['kind'] => {
  const { origin, usage_event_id: usageEventId } = item.metadata;
  const sale = typeof origin === 'string' ? SALE_KINDS[origin] : undefined;
  if (sale) return sale;
  if (item.externalRef === welcomeRef(actorId)) return 'welcome';
  return typeof usageEventId === 'string' ? 'usage' : 'other';
};

const packageOf = (item: TransferRead): string | null => {
  const id = item.metadata.credit_package_id;
  return typeof id === 'string' ? id : null;
};

/**
 * The active actor's credits in the ledger the Expert names, and the project's
 * packages of that ledger. The balance is read with the actor's own token; a
 * checkout is opened with the project key, always for the active actor.
 *
 * In a group they are the group's, which pays for what its members do there:
 * read with the project key once the person's role is, its history for an admin
 * alone. A checkout for it is opened with the person's own token, so naturali
 * holds them to their role.
 */
export const createCreditRoutes = (args: {
  projectId: string;
  naturali: Naturali;
  readOwn: ReadOwnActor;
  clientFor: ClientFor;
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

  /**
   * Whether to offer the person a purchase; naturali decides the checkout. Buying
   * is the one action a group's member policies grant.
   */
  const maySell = async (actor: Actor): Promise<Outcome<boolean>> => {
    if (!actor.groupId) return { ok: true, value: true };
    const role = await groupRoleOf(naturali, args.readOwn, {
      groupId: actor.groupId,
      held: { actorId: actor.personActorId, accessToken: actor.personAccessToken },
    });
    if (!role.ok) return role;
    if (role.value !== 'member') return { ok: true, value: role.value === 'admin' };
    const granted = await naturali.listMemberPolicyIds(actor.groupId);
    return granted.ok ? { ok: true, value: granted.value.length > 0 } : granted;
  };

  const read: Serve = (request) =>
    withLedger(request, async (actor, ledgerId) => {
      if (actor.groupId) {
        const role = await groupRoleOf(naturali, args.readOwn, {
          groupId: actor.groupId,
          held: { actorId: actor.personActorId, accessToken: actor.personAccessToken },
        });
        if (!role.ok) return relayKey(role.refusal);
        const held = role.value
          ? await naturali.getAccount({ ledgerId, account: groupAccountOf(actor.groupId) })
          : null;
        if (held && !held.ok && held.refusal.status !== 404) return relayKey(held.refusal);
        return json({ status: 200, body: { credits: held?.ok ? held.value : null } });
      }
      const account = await call({
        run: () =>
          args.clientFor(actor.accessToken).ledgers.getLedgerAccount({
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
    withLedger(request, async (actor, ledgerId) => {
      const sells = await maySell(actor);
      if (!sells.ok) return relayKey(sells.refusal);
      if (!sells.value) return json({ status: 200, body: { packages: [], may_buy: false } });
      const listed = await naturali.listCreditPackages({ status: 'active' });
      if (!listed.ok) return relayKey(listed.refusal);
      const sold = listed.value
        .filter((item) => item.ledgerId === ledgerId)
        .map((item) => item.view)
        .sort((a, b) => Number(a.price) - Number(b.price));
      return json({ status: 200, body: { packages: sold, may_buy: true } });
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
        payer: actor.groupId
          ? { type: 'actor_group', id: actor.groupId }
          : { type: 'actor', id: actor.actorId },
        ...(actor.groupId ? { client: args.clientFor(actor.accessToken) } : {}),
        // Stripe fills the braces in, so they are never encoded.
        successUrl: `${page}?checkout={CHECKOUT_SESSION_ID}`,
        cancelUrl: page,
      });
      if (!opened.ok) return (actor.groupId ? relay : relayKey)(opened.refusal);
      return json({ status: 201, body: { checkout_url: opened.value } });
    });

  // naturali serves no payment status: the transfer is the proof, never the
  // return from the payment page.
  const checkoutState: Serve = (request, params) =>
    withLedger(request, async (actor, ledgerId) => {
      const account = accountIn(actor);
      const ref = saleRef(params.checkoutId ?? '');
      let checkout: CheckoutView = { status: 'pending', credits: null };
      let cursor: string | null = null;
      for (let page = 0; page < SALE_PAGES_MAX; page += 1) {
        const listed = await naturali.listTransfers({ ledgerId, account, cursor });
        // No account opened yet: nothing was credited.
        if (!listed.ok && listed.refusal.status === 404) break;
        if (!listed.ok) return relayKey(listed.refusal);
        const sale = listed.value.transfers.find(
          (item) => item.to === account && item.externalRef === ref,
        );
        if (sale) checkout = { status: 'paid', credits: sale.amount };
        cursor = listed.value.nextCursor;
        if (sale || !cursor) break;
      }
      return json({ status: 200, body: { checkout } });
    });

  // The other account, the model and its cost stay on the server.
  const transfers: Serve = async (request) => {
    const cursor = new URL(request.url).searchParams.get('cursor') || null;
    if (cursor && cursor.length > CURSOR_MAX) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'The cursor is not valid.',
      });
    }
    return withLedger(request, async (actor, ledgerId) => {
      if (actor.groupId) {
        const role = await groupRoleOf(naturali, args.readOwn, {
          groupId: actor.groupId,
          held: { actorId: actor.personActorId, accessToken: actor.personAccessToken },
        });
        if (!role.ok) return relayKey(role.refusal);
        if (role.value !== 'admin') {
          return errorResponse({
            status: 403,
            code: 'GROUP_ADMIN_REQUIRED',
            message: 'Only an admin of the group may read its history.',
          });
        }
      }
      const account = accountIn(actor);
      const listed = await naturali.listTransfers({ ledgerId, account, cursor });
      if (!listed.ok) {
        // No account opened yet.
        return listed.refusal.status === 404
          ? json({ status: 200, body: { transfers: [], next_cursor: null } })
          : relayKey(listed.refusal);
      }
      // The filter is naturali's; the account is checked again here.
      const own = listed.value.transfers.filter(
        (item) => (item.from === account) !== (item.to === account),
      );
      const names = new Map<string, string>();
      if (own.some(packageOf)) {
        // A row without its package's name still tells what moved.
        const named = await naturali.listCreditPackages({ status: null });
        if (named.ok) for (const { view } of named.value) names.set(view.id, view.name);
      }
      const rows = own.map((item): CreditTransferView => ({
        id: item.id,
        kind: kindOf(item, actor.actorId),
        amount: item.from === account ? `-${item.amount}` : item.amount,
        package_name: names.get(packageOf(item) ?? '') ?? null,
        created_at: item.createdAt,
      }));
      return json({ status: 200, body: { transfers: rows, next_cursor: listed.value.nextCursor } });
    });
  };

  return {
    credits: { GET: read },
    'credits/transfers': { GET: transfers },
    'credits/checkouts/:checkoutId': { GET: checkoutState },
    'credit-packages': { GET: packages },
    'credit-packages/:creditPackageId/checkouts': { POST: checkout },
  };
};
