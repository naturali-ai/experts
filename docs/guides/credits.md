# Credits

When the Expert names a credits ledger, `<ExpertsApp/>` shows each person the
credits they have left, and when they run out, a refused message says so and
links to where they buy more. Each actor has an account `actor:<actor_id>` in
that ledger. An [actor spend binding](https://naturali.ai/docs/modules/actor-spend-bindings)
charges each turn to that account and refuses the next turn once it cannot
pay ([Ledgers](https://naturali.ai/docs/modules/ledgers)).

Name the ledger the binding charges (`payer.ledger_id`) in the Expert's
[`credits_ledger_id`](https://naturali.ai/docs/modules/experts#showing-a-person-their-credits):
its actor policy then lets each person's actor token read their own account
there, and no other:

```tsx
<ExpertsApp buyCreditsUrl="/billing" />
```

- The handler reads the Expert once per process: restart it after setting
  `credits_ledger_id` on an Expert it already serves.
- Without `credits_ledger_id`, every credits route is `404` and
  `<ExpertsApp/>` shows no balance. The refusal of a turn the person cannot pay
  still shows, without a balance beside it.

## What the person sees

- **The balance**, in the sidebar above the account menu (`Credits` slot):
  `12.50 credits`, formatted in the person's language with every decimal the
  ledger keeps, and "Buy credits" linking to `buyCreditsUrl`. With
  [profiles](profiles.md), it is the active profile's. It is read again
  after each message and each profile switch.
- **No credits**, when the person has no account open yet.
- **The refusal.** naturali refuses a turn the account cannot pay with
  `402 ACTOR_SPEND_UNPAYABLE`. The chat shows "You are out of credits." and,
  with `buyCreditsUrl`, the "Buy credits" link.

## Welcome credits

`credits.welcome` gives each person credits to start with, paid from the
ledger account `credits.from` names:

```ts
const experts = createExpertsHandler({
  // …
  credits: { welcome: '150', from: 'purchases' },
});
```

- At every sign-in, before your `onSignIn`, the handler opens the person's
  account `actor:<actor_id>` and transfers the amount. The transfer's
  `external_ref` is `welcome:<actor_id>`, which the ledger writes once, so
  repeated or concurrent sign-ins grant once, and changing the amount grants
  nothing to those who already have it.
- With [profiles](profiles.md), each profile has its own account and gets its
  own welcome credits when it is created, or when it is first used if it
  existed before. `profiles.max` bounds how many a person can collect.
- When the grant fails, such as from an account without the balance, the
  person still signs in, the failure is logged and the next sign-in tries
  again.
- `credits.from` must be open in the ledger; an
  [unbounded account](https://naturali.ai/docs/modules/ledgers#accounts-and-floors)
  never runs out.
- Without `credits.welcome`, the handler opens and grants nothing: do it from
  your server, for example in `onSignIn`
  ([Ledgers](https://naturali.ai/docs/modules/ledgers#examples)).

## Selling credits

Declare what the project sells as
[credit packages](https://naturali.ai/docs/modules/credit-packages) of the
Expert's ledger, on the Stripe account
[connected to the project](https://naturali.ai/docs/modules/stripe-account).
The handler lists them and opens the checkout:

```ts
const { packages } = await (await fetch('/api/experts/credit-packages')).json();

const response = await fetch(`/api/experts/credit-packages/${packages[0].id}/checkouts`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{}',
});
window.location.assign((await response.json()).checkout_url);
```

- The checkout pays for the signed-in person's active profile. The browser
  chooses the package and nothing else.
- Stripe returns the person to the Credits page, `/credits` on
  [`publicUrl`](handler.md): to `/credits?checkout=<session id>` once they
  complete the checkout, and to `/credits` when they give up. Move it with the
  handler's `credits.path`.
- naturali takes only `https` return URLs: to buy on your machine, serve the
  app through an `https` tunnel and set `publicUrl` to it.

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs:

- to grant welcome credits, `ledgers:PutLedgerAccount` and
  `ledgers:CreateLedgerTransfer`;
- to sell, `credit-packages:ListCreditPackages`,
  `credit-packages:GetCreditPackage` and
  `credit-packages:CreateCreditPackageCheckout`.

## Your own words and parts

The texts are `experts.credits.balance` (with `{amount}`),
`experts.credits.none`, `experts.credits.buy`,
`experts.chat.errors.ACTOR_SPEND_UNPAYABLE` and `experts.chat.buyCredits`
([Languages](languages.md)):

```tsx
<ExpertsApp
  buyCreditsUrl="/billing"
  messages={{
    en: {
      'experts.credits.balance': '{amount} tokens left',
      'experts.chat.errors.ACTOR_SPEND_UNPAYABLE': 'You have no tokens left.',
    },
  }}
/>
```

- `components={{ Credits: null }}` leaves the balance out; the refusal still
  links to `buyCreditsUrl`.
- `<Credits/>` takes `buyUrl` and `messages`; `<Chat/>` takes
  `buyCreditsUrl`. Each defaults to the provider's `buyCreditsUrl`.
- `useCredits()` answers the balance for a part of your own
  ([Hooks](../reference/hooks.md#credits)).

Every route: [Handler routes](../reference/handler-routes.md#credits).
