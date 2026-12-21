# Credits

With `credits`, `<ExpertsApp/>` shows each person the credits they have left,
and when they run out, a refused message says so and links to where they buy
more. Each actor has an account `actor:<actor_id>` in a ledger of your
project. An [actor spend binding](https://naturali.ai/docs/modules/actor-spend-bindings)
charges each turn to that account and refuses the next turn once it cannot
pay ([Ledgers](https://naturali.ai/docs/modules/ledgers)).

```ts
const experts = createExpertsHandler({
  // …
  credits: { ledgerId: 'ldg_credits', policyId: 'pol_read_own_credits' },
});
```

```tsx
<ExpertsApp buyCreditsUrl="/billing" />
```

- `ledgerId` is the ledger the binding charges (`payer.ledger_id`).
- `policyId` names a policy that lets an actor read its own account. Every
  actor token the handler mints acts under it as well as the Expert's actor
  policy, so the balance is read with the person's own token:

```json
{
  "statement": [
    {
      "effect": "Allow",
      "action": ["ledgers:GetLedgerAccount"],
      "resource": ["srn:project/proj_…/ledger/ldg_credits/ledger_account"],
      "condition": { "StringEquals": { "ledgers:AccountKey": "actor:${iam:ActorId}" } }
    }
  ]
}
```

- A project that caps actor tokens
  ([`actor_policy_ids`](https://naturali.ai/docs/modules/projects#capping-actor-tokens))
  must allow this policy too.
- An actor token keeps the policies it was minted with. Someone signed in
  before `credits` was set reads their balance after signing in again.
- Without `credits`, the `credits` route is `404` and `<ExpertsApp/>` shows no
  balance. The refusal of a turn the person cannot pay still shows, without a
  balance beside it.

## What the person sees

- **The balance**, in the sidebar above the account menu (`Credits` slot):
  `12.50 credits`, formatted in the person's language with every decimal the
  ledger keeps, and "Buy credits" linking to `buyCreditsUrl`. With
  [workspaces](workspaces.md), it is the active workspace's. It is read again
  after each message and each workspace switch.
- **No credits**, when the person reaches no account: none is open yet, or the
  token does not carry `policyId`.
- **The refusal.** naturali refuses a turn the account cannot pay with
  `402 ACTOR_SPEND_UNPAYABLE`. The chat shows "You are out of credits." and,
  with `buyCreditsUrl`, the "Buy credits" link.

Open each person's account and credit it from your server, for example in
`onSignIn` and when a payment lands
([Ledgers](https://naturali.ai/docs/modules/ledgers#examples)).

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
