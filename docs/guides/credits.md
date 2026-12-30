# Credits

When the Expert names a credits ledger, `<ExpertsApp/>` shows each person the
credits they have left and a page where they buy more, and when they run out, a
refused message says so and links there. Each actor has an account `actor:<actor_id>` in
that ledger. An [actor spend binding](https://naturali.ai/docs/modules/actor-spend-bindings)
charges each turn to that account and refuses the next turn once it cannot
pay ([Ledgers](https://naturali.ai/docs/modules/ledgers)).

Name the ledger the binding charges (`payer.ledger_id`) in the Expert's
[`credits_ledger_id`](https://naturali.ai/docs/modules/experts#showing-a-person-their-credits):
its actor policy then lets each person's actor token read their own account
there, and no other:

```tsx
<ExpertsApp />
```

- The handler reads the Expert once per process: restart it after setting
  `credits_ledger_id` on an Expert it already serves.
- Without `credits_ledger_id`, every credits route is `404` and
  `<ExpertsApp/>` shows no balance. The refusal of a turn the person cannot pay
  still shows, without a balance beside it.

## What the person sees

- **The balance**, in the sidebar above the account menu (`Credits` slot):
  `12.50 credits`, formatted in the person's language with every decimal the
  ledger keeps, and "Buy credits" ([where it goes](#where-buy-credits-goes)). With
  [profiles](profiles.md), it is the active profile's. It is read again
  after each message, each profile switch, and each time an agent of the case
  shown starts or ends.
- **No credits**, when the person has no account open yet.
- **The refusal.** naturali refuses a turn the account cannot pay with
  `402 ACTOR_SPEND_UNPAYABLE`. The chat shows "You are out of credits." and the
  same "Buy credits" link, and so does an [approval](approvals.md) whose turn
  the account cannot pay. One refused by the app's monthly spending cap
  (`403 SPENDING_CAP_REACHED`) says so, without the link.
- **The case that stopped.** When an agent of a playbook case cannot be paid,
  the case stops, its answers kept. Beside the chat and in "Your data" it says
  so, with the same "Buy credits" link and "Continue", which runs what stopped.
  A person who still cannot pay sees it stopped again.
- **The Credits page**, at `/credits` (`CreditsPage` slot): the balance and the
  packages on sale, each with its price and a "Buy" button that sends the
  person to the payment page. When that page does not open, the reason shows
  and the person stays.

### Where "Buy credits" goes

| The app                                                | The link                        |
| ------------------------------------------------------ | ------------------------------- |
| Sets `buyCreditsUrl`                                   | There, whatever is on sale      |
| Leaves it out, and the project sells packages          | The Credits page                |
| Leaves it out, and nothing is on sale                  | No link                         |
| Leaves it out, with `components={{ CreditsPage: null }}` or a shell of its own on `<ExpertsProvider>` | No link |

## In a group

In a [group](groups.md), the group pays for what its members do, so the balance
is that of its account, `actor_group:<group_id>`
([Actor groups](https://naturali.ai/docs/modules/actor-groups)).

- Every member sees the balance; only an admin sees the history.
- An admin buys credits for the group on the Credits page, and so does a member
  when the group has `member_policy_ids`. Any other member sees no package.
- naturali decides the purchase by the person's
  [role in the group](https://naturali.ai/docs/modules/credit-packages#who-may-buy-for-a-group):
  the checkout is opened with their own token, and a refusal is shown on the
  page.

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
The Credits page then lists them and opens the checkout; the app
writes nothing.

- The checkout pays for the signed-in person's active profile. The browser
  chooses the package and nothing else.
- Stripe returns the person to the Credits page, `/credits` on
  [`publicUrl`](handler.md): to `/credits?checkout=<session id>` once they
  complete the checkout, and to `/credits` when they give up. An app that moves
  the page moves both: `paths.credits` on `<ExpertsApp/>` and `credits.path` on
  the handler.
- naturali takes only `https` return URLs: to buy on your machine, serve the
  app through an `https` tunnel and set `publicUrl` to it.

### Back from the payment

naturali credits the person once Stripe confirms the payment
([Receiving the credits](https://naturali.ai/docs/modules/credit-packages#receiving-the-credits)),
so the Credits page looks for that transfer in their account and never takes
the return for a payment. The person sees:

| State        | When                                                                      | Reads            |
| ------------ | ------------------------------------------------------------------------- | ---------------- |
| Confirming   | The first seconds                                                         | Every 3 seconds  |
| Received     | The credits landed: how many, and the new balance in every part           | None             |
| Pending      | They have not, as with a Pix or a boleto                                  | Every 3 seconds in the first minute, then every 15 |
| On their way | They have not after about 11 minutes, with "Check again"                  | None until asked |

Credits that land after the person left show in the balance the next time it is
read. Giving up at the payment page leads back to the Credits page as it was.

### The history

The Credits page ends with what came into and out of the active actor's
account, newest first, each row dated and signed:

| Row             | What it is                                                          |
| --------------- | ------------------------------------------------------------------- |
| Purchase        | A package's credits, with its name                                  |
| Refund          | Credits taken back by a refund or a dispute, or returned when it is undone |
| Welcome credits | The [grant at sign-in](#welcome-credits)                            |
| Usage           | One day's charges, summed, in the person's time zone                |
| Adjustment      | Any other transfer, such as credits your own server granted         |

"Show more" reads older movements. A day still being read says
"Usage (partial)".

### A screen of your own

`useCreditPackages()` and `useCreditCheckout()` sell, `useCheckoutReturn()`
tells how the checkout went, `useCreditHistory()` lists the history
([Hooks](../reference/hooks.md#credits)), and [`useCase`](../reference/hooks.md#data)
tells and continues a case stopped for lack of credits:

```tsx
const { packages } = useCreditPackages();
const { open, opening, error } = useCreditCheckout();

return packages.map((item) => (
  <button key={item.id} disabled={opening !== null} onClick={() => void open(item.id)}>
    {item.name}
  </button>
));
```

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs:

- to grant welcome credits, `ledgers:PutLedgerAccount` and
  `ledgers:CreateLedgerTransfer`;
- to sell, `credit-packages:ListCreditPackages`,
  `credit-packages:GetCreditPackage` and
  `credit-packages:CreateCreditPackageCheckout`;
- to follow a checkout and list the history, `ledgers:ListLedgerTransfers`;
- to tell and continue a case stopped for lack of credits,
  `playbooks:ListPlaybookCaseExecutions` and `playbooks:ResumePlaybookCase`.

## Your own words and parts

The texts are `experts.credits.*`, such as `experts.credits.balance` (with
`{amount}`), `experts.credits.title` and `experts.credits.buy`;
`experts.credits.errors.<CODE>`, why a checkout did not open;
`experts.chat.errors.ACTOR_SPEND_UNPAYABLE` and `experts.chat.buyCredits`;
`experts.data.outOfCredits`, `experts.data.resumeCase` and
`experts.data.resumeFailed`, on a case that stopped
([Languages](languages.md)):

```tsx
<ExpertsApp
  messages={{
    en: {
      'experts.credits.balance': '{amount} tokens left',
      'experts.chat.errors.ACTOR_SPEND_UNPAYABLE': 'You have no tokens left.',
    },
  }}
/>
```

- `components={{ Credits: null }}` leaves the sidebar's balance out; the
  refusal keeps its link.
- `components={{ CreditPackages: MyPackages }}` replaces what is on sale and
  keeps the page, and `CreditHistory` the history; `CreditsPage` replaces the
  whole page.
- `<Credits/>` takes `buyUrl` and `messages`; `<Chat/>` takes
  `buyCreditsUrl`, which win over the app's.
- `useCredits()` answers the balance for a part of your own
  ([Hooks](../reference/hooks.md#credits)).

Every route: [Handler routes](../reference/handler-routes.md#credits).
