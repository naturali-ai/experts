# Sign-in

By default a person signs in with a code emailed to them, and becomes the
actor `email:<address>` of the project. `signIn` names the methods: `email`
(default `true`) and `providers`, one "Continue with" button each.

## OAuth providers

A provider signs in through an
[OAuth client](https://naturali.ai/docs/modules/oauth-clients) of the project
that declares `identity`. naturali finds or creates the person's actor from
the provider's account and keeps the connection on it, so the Expert's tools
can act on that account.

```ts
const experts = createExpertsHandler({
  // …
  signIn: {
    email: false,
    providers: [{ id: 'x', name: 'X', oauthClientId: 'oauc_…' }],
  },
  onSignIn: async ({ actorId, created, method, email, profile }) => {
    // What the app keeps for the person, before the session cookie is set.
  },
});
```

- `onSignIn` runs after every sign-in, `method` being `email` or the
  provider's `id`; a throw refuses the sign-in with `SIGN_IN_UNAVAILABLE`.
- A refusal returns to the page with `sign_in_error` (`OAUTH_DENIED`,
  `OAUTH_IDENTITY_FAILED`, `SIGN_IN_EXPIRED`, `SIGN_IN_UNAVAILABLE`,
  `EMAIL_NOT_ALLOWED`), which `<SignIn/>` shows.
- A nonce bound to an encrypted cookie ties the provider's return to the
  browser that started it.
- With `email: false`, the email routes are `404`.
- The provider returns the browser to the origin of `request.url`, or of
  `publicUrl` when set ([The handler](handler.md)).

## Who may sign in

Anyone, unless `signIn.allowedEmails` lists the addresses that may:

```ts
const experts = createExpertsHandler({
  // …
  signIn: { allowedEmails: ['ana@example.com', 'bia@example.com'] },
});
```

- Addresses are compared without the space around them and whatever their
  case. An empty list admits nobody; left out or `undefined`, the option admits
  anyone, so do not read it from a variable that may be unset.
- An address off the list gets no code, and the code of one is not redeemed:
  both are `403 EMAIL_NOT_ALLOWED`, which `<SignIn/>` shows.
- A provider account needs a listed address that the provider says it verified:
  the OAuth client's `identity` must name `email_path` and
  `email_verified_path`. Without either, every account of that provider is
  refused. naturali answers the address when the sign-in ends, so a refused
  person's actor may exist by then; they get no session, and `onSignIn` does
  not run.
- The list is checked on every request that carries a session, against the
  address the person signed in with: one taken off it is signed out by the
  first request after the app runs with the new list.

The list guards the handler, not naturali. What a person already connected
elsewhere goes on after their address leaves the list: their
[MCP clients](../reference/handler-routes.md#mcp) and the channels of their
[linked accounts](linked-accounts.md). Delete their actor to end those. Give
the app a new `sessionSecret` when you add a list to one that already signs
people in through a provider: a session opened without a list may carry an
address the provider never verified.

## Call naturali as the person

`withActor` hands any route of yours the person's actor and a fresh access
token:

```ts
export const GET = (request: Request) =>
  experts.withActor(request, async ({ actorId, accessToken }) =>
    fetch(
      `https://api.naturali.ai/v1/projects/${process.env.NATURALI_PROJECT_ID}/sessions`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
  );
```

An expired access token is refreshed once on the server, and the rotated
cookie is set on the response. A refresh token naturali refuses signs the
person out. A refresh naturali does not answer (no response, a 5xx or a 429)
keeps them signed in: the route answers `503 SESSION_UNAVAILABLE` with
`Retry-After`, and the next request refreshes again. `useSignIn()` stays
`loading` through it and reads the session again after `Retry-After`.

When naturali answers `401` to the person's access token on a call the handler
makes, such as after the token was revoked, the handler refreshes it once,
unless the request already did. A refused refresh signs the person out: the
route answers `401 UNAUTHENTICATED` and clears the cookie. A refreshed token
is set in the cookie and the route answers naturali's refusal. A `401` to the
project key signs nobody out. Calls your route makes with `accessToken` are
not the handler's, so their `401` ends no session.

On any `401` from the handler, `useSignIn()` of a signed-in person reads the
session again; when it is gone, the page shows sign-in with no reload and
`onSignedOut` runs.

## Your own sign-in card

`<SignIn/>` is the card alone; `useSignIn()` is its logic for your own markup.
Override any string with `messages` and the text of any error code with
`errorMessages`:

```tsx
import { SignIn } from '@naturali/experts-ui/react';

<SignIn
  messages={{ title: 'Welcome back' }}
  errorMessages={{ INVALID_TOKEN: 'Wrong code.' }}
  onSignedIn={(actor) => console.info(actor.id)}
/>;
```
