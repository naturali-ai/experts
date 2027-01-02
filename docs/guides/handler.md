# The handler

`createExpertsHandler` serves every route the UI calls, written on the Web
`Request`/`Response` API. In Next.js, mount it on a catch-all route at
`app/api/experts/[...path]/route.ts`:

```ts
import { createExpertsHandler } from '@naturali/experts-ui/server';

const experts = createExpertsHandler({
  apiKey: process.env.NATURALI_API_KEY!,
  projectId: process.env.NATURALI_PROJECT_ID!,
  sessionSecret: process.env.EXPERTS_SESSION_SECRET!,
  expertId: process.env.EXPERTS_EXPERT_ID!,
});

export const { GET, POST } = experts;
```

| Option          | Value                                                       |
| --------------- | ----------------------------------------------------------- |
| `apiKey`        | A project API key (`nat_sk_…`); server only                 |
| `projectId`     | The project's id (`proj_…`)                                 |
| `sessionSecret` | At least 32 random characters: encrypts the session cookie  |
| `expertId`      | The Expert people talk to (`exp_…`)                         |
| `signIn`        | The sign-in methods and who may use them ([Sign-in](sign-in.md)) |
| `onSignIn`      | Runs after every sign-in, before the cookie is set          |
| `onDeleteAccount` | Runs when a person deletes their account, before naturali deletes it ([below](#deleting-an-account)) |
| `accounts`      | Accounts a person links, by OAuth or by a code from the chat ([Linked accounts](linked-accounts.md)) |
| `services`      | Services a person connects their account at ([Connected services](connected-services.md)) |
| `tools`         | Tools of the project the app's screens call; every signed-in person can call each ([Tools from a screen](tools.md)) |
| `credits`       | The [welcome credits](credits.md#welcome-credits) and where the app [sells credits](credits.md#selling-credits) |
| `approvals`     | How each person lets the Expert change things ([Approvals](approvals.md)) |
| `profiles`    | Several actors a person works as, one at a time ([Profiles](profiles.md)) |
| `onProfileCreated` | Runs after a profile's actor is created ([Profiles](profiles.md#hooks-and-session)) |
| `groups`        | Whether a person acts in the project's actor groups; default `false` ([Groups](groups.md)) |
| `onGroupMemberAdded` | Runs after an admin adds a member, to send your notice ([Groups](groups.md#adding-someone)) |
| `basePath`      | Where it is mounted; default `/api/experts`                 |
| `publicUrl`     | The origin people reach the app at; default `request.url`'s |
| `audience`      | The access token's `aud`; default `https://api.naturali.ai` |
| `cookieName`    | Default `experts_session` ([below](#cookies))               |
| `secureCookie`  | Marks every cookie `Secure`; default `true`                 |
| `fetch`         | Sends the handler's requests to naturali; default the global `fetch` ([below](#reaching-naturali-another-way)) |

A provider sign-in or a checkout returns the browser to the origin of `request.url`. Behind
a proxy, or in a container where `request.url` carries the address the server
listens on (such as `http://0.0.0.0:3000`), set `publicUrl` to the origin
people reach the app at, such as `publicUrl: 'https://app.example.com'`.

`export const { GET, POST }` works where the handler can be built at import.
Where `next build` runs without the environment, build it on the first
request instead:

```ts
let handler: ReturnType<typeof createExpertsHandler> | undefined;

const experts = () => (handler ??= createExpertsHandler({/* … */}));

export const GET = (request: Request) => experts().handler(request);
export const POST = (request: Request) => experts().handler(request);
```

## What it does as whom

The handler reads the Expert once with the project key: the chat talks to its
agent (`generated.agent_id`), and the person's token acts under its actor
policy (`generated.actor_policy_id`) only, and under `approvals.policyId` with
[approvals](approvals.md). Its playbooks are read again after a
minute.

| Call                                                     | Credential                |
| -------------------------------------------------------- | ------------------------- |
| Sign-in, reading the Expert and its playbook definitions | The project key           |
| Deleting the person's actor                              | The project key           |
| Linking accounts and binding their addresses             | The project key           |
| Connecting and disconnecting services                    | The project key           |
| Calling a tool from a screen, for the person's actor     | The project key           |
| Creating, renaming and selecting profiles              | The project key           |
| Listing and selecting groups, reading and changing their members | The project key   |
| A group's credits                                        | The project key           |
| Why a case is paused, and continuing one stopped for lack of credits | The project key |
| The chat, the person's cases and decisions, MCP consent  | The person's access token |
| The actions held for the person's approval               | The person's access token |
| The person's credits                                     | The person's access token |
| Opening credits accounts and granting welcome credits    | The project key           |
| Listing credit packages, opening a checkout, following it, and the history | The project key       |

So naturali answers `404` for a session or a case that is not the person's.
An Expert that cannot be read, or is not deployed yet, answers
`502 SIGN_IN_UNAVAILABLE` on sign-in and `502 EXPERT_UNAVAILABLE` on the chat;
the next request reads it again.

## Reaching naturali another way

Every request the handler makes to naturali goes through `fetch`, whether it
carries the project key or a person's access token. Set it to add a header, use
a proxy, or send a key that changes while the handler lives:

```ts
const experts = createExpertsHandler({
  // …
  fetch: (request) => {
    const sent = new Request(request);
    sent.headers.set('X-Request-Source', 'my-app');
    return fetch(sent);
  },
});
```

It takes the `Request` and answers its `Response`, streams included. A throw
counts as naturali being unreachable.

Handlers built in one process with the same `sessionSecret`, `cookieName` and
`projectId` share the refresh of a person's token, so building the handler again
signs nobody out.

## Cookies

The session cookie is named `cookieName`, and the short-lived cookie of a
provider sign-in, a linked account or a connected service adds `_oauth`,
`_link` or `_service` to it. All are `HttpOnly` and `SameSite=Lax`.

Where a sibling subdomain runs code you do not control, start the name with
`__Host-`: a browser then refuses these cookies from any other host, so a
sibling cannot plant one. It can still sign a person out, by setting so many
cookies that the browser evicts yours.

```ts
const experts = createExpertsHandler({
  // …
  cookieName: '__Host-experts_session',
});
```

- Every cookie is then `Secure` and on `Path=/`, as the prefix demands. Under
  another name, the short-lived ones are kept to their routes' path.
- It needs https. Over plain http a browser drops the cookies, so nobody stays
  signed in; some, such as Chromium, still take them on `localhost`. Use a plain
  name with `secureCookie: false` for development over http.
- `createExpertsHandler` throws for a `__Host-` or `__Secure-` name with
  `secureCookie: false`.
- Changing the name signs everyone out once: a cookie under another name is not
  read.

## The key's permissions

A key bounded by policies needs `experts:GetExpert`,
`actor-auth:SendActorSignInCode`, `actor-auth:VerifyActorSignInCode`,
`actors:ListActors`, `actors:GetActor`, `actors:CreateActor`,
`actors:CreateActorToken`, `actors:RefreshActorToken`, `actors:DeleteActor`
and `stripe:CancelStripeSubscription`, and every grant the
Expert's actor policy carries. A project that caps actor tokens
([`actor_policy_ids`](https://naturali.ai/docs/modules/projects#capping-actor-tokens))
must allow the actor policy. With `accounts`, it needs those of
[Linked accounts](linked-accounts.md#the-keys-permissions) as well; for an
Expert with credits, those of [Credits](credits.md#the-keys-permissions); with
`services`, those of
[Connected services](connected-services.md#the-keys-permissions); with
`tools`, those of [Tools from a screen](tools.md#the-keys-permissions); with
`profiles`, those of [Profiles](profiles.md#the-keys-permissions); with
`groups`, those of [Groups](groups.md#the-keys-permissions); with `approvals`,
every grant of `approvals.policyId`, which `actor_policy_ids` must allow as well.

## Deleting an account

`POST /account/delete` deletes the signed-in person's account, in order (with
[profiles](profiles.md), steps 1 and 2 run for each profile, then for the
person's own actor, the one naturali answers: once the session's actor is
joined into another, the one that stays):

1. `onDeleteAccount({ actorId })`, for what the app keeps for the person
   outside naturali. It runs while the actor still exists; a throw deletes
   nothing and answers `502 ACCOUNT_DELETION_UNAVAILABLE`.
2. naturali deletes the actor and everything that belongs to it
   ([Deleting](https://naturali.ai/docs/modules/actors#deleting)). An actor
   already gone counts as deleted; any other refusal is logged and answers
   `502 ACCOUNT_DELETION_UNAVAILABLE`, and the person stays signed in. When
   naturali refuses the session's actor as joined into another, the actor is
   read with the person's own token: naturali refuses a joined actor's token,
   so the session ends with `401 UNAUTHENTICATED` and the person signs in
   again as the actor that stays.

   An actor with a subscription that renews is refused. Each one sold on the
   project's connected Stripe account is then ended at once
   ([cancel](https://naturali.ai/docs/api/stripe/cancel-stripe-subscription),
   `at: now`) and the delete runs again. One it cannot end, such as one sold
   elsewhere, answers `409 SUBSCRIPTION_ACTIVE`: the person cancels their plan,
   then deletes again. Either way nothing else is deleted and they stay signed in.
3. The session cookie is cleared.

```ts
const experts = createExpertsHandler({
  // …
  onDeleteAccount: async ({ actorId }) => {
    await db.subscriptions.deleteMany({ actorId });
  },
});
```

## Guard your own routes

`experts.getSession(request)` answers the signed-in person, or none; call it
in `proxy.ts` to guard a route on the server. `actorId` is the actor the
person works as and `personActorId` their own; they differ only in another
[profile](profiles.md). `accessToken` is the active actor's token, in its group,
and `personAccessToken` the person's own, outside any group. `group` is the
[group](groups.md) they act in, or `null`.

When naturali does not answer the refresh of an expired access token
([Sign-in](sign-in.md)), `getSession` throws `SessionUnavailableError` and the
person stays signed in; send its `setCookie` back when it is set:

```ts
import { SessionUnavailableError } from '@naturali/experts-ui/server';

try {
  const session = await experts.getSession(request);
  // …
} catch (error) {
  if (!(error instanceof SessionUnavailableError)) throw error;
  const headers = new Headers({ 'Retry-After': '5' });
  if (error.setCookie) headers.append('Set-Cookie', error.setCookie);
  return new Response(null, { status: 503, headers });
}
```

`experts.withActor` answers it as `503 SESSION_UNAVAILABLE` with `Retry-After`.

`experts.approvalMode(actorId)` is for the route a guardrail asks, which naturali
calls and no person does ([Approvals](approvals.md#refuse-at-once-in-read-only)).

Every route it serves: [Handler routes](../reference/handler-routes.md).
