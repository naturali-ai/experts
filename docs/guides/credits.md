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
there, and no other. The handler takes no option for it:

```tsx
<ExpertsApp buyCreditsUrl="/billing" />
```

- The handler reads the Expert once per process: restart it after setting
  `credits_ledger_id` on an Expert it already serves.
- Without `credits_ledger_id`, the `credits` route is `404` and
  `<ExpertsApp/>` shows no balance. The refusal of a turn the person cannot pay
  still shows, without a balance beside it.

## What the person sees

- **The balance**, in the sidebar above the account menu (`Credits` slot):
  `12.50 credits`, formatted in the person's language with every decimal the
  ledger keeps, and "Buy credits" linking to `buyCreditsUrl`. With
  [workspaces](workspaces.md), it is the active workspace's. It is read again
  after each message and each workspace switch.
- **No credits**, when the person has no account open yet.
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
