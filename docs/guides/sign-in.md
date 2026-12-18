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
  `OAUTH_IDENTITY_FAILED`, `SIGN_IN_EXPIRED`, `SIGN_IN_UNAVAILABLE`), which
  `<SignIn/>` shows.
- A nonce bound to an encrypted cookie ties the provider's return to the
  browser that started it.
- With `email: false`, the email routes are `404`.
- The provider returns the browser to the origin of `request.url`, or of
  `publicUrl` when set ([The handler](handler.md)).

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
cookie is set on the response. A refused refresh signs the person out.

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
