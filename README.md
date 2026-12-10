# experts

The UI for talking with a [naturali](https://naturali.ai) Expert: `@naturali/experts-ui`.

A person signs in with a code emailed to them and becomes an actor of your
naturali project. The browser holds only an encrypted httpOnly session cookie;
the project API key and the actor's refresh token stay on your server.

## Packages

| Path                  | What                                          |
| --------------------- | --------------------------------------------- |
| `packages/experts-ui` | `@naturali/experts-ui`                        |
| `examples/next`       | Next.js (app router) app mounting the handler |

`@naturali/experts-ui` has two layers:

| Entry                             | Exports                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `@naturali/experts-ui/server`     | `createExpertsHandler(config)`: the route handler, `getSession`, `withActor` |
| `@naturali/experts-ui/react`      | `useSignIn()`: headless sign-in state and actions                            |
| `@naturali/experts-ui/components` | `<SignIn/>`, `DEFAULT_SIGN_IN_MESSAGES`, `DEFAULT_ERROR_MESSAGES`            |
| `@naturali/experts-ui/styles.css` | The default theme                                                            |

## Install

```bash
pnpm add @naturali/experts-ui
```

## Mount the handler

The handler is written on the Web `Request`/`Response` API. In Next.js, mount
it on a catch-all route at `app/api/experts/[...path]/route.ts`:

```ts
import { createExpertsHandler } from "@naturali/experts-ui/server";

const experts = createExpertsHandler({
  apiKey: process.env.NATURALI_API_KEY!,
  projectId: process.env.NATURALI_PROJECT_ID!,
  sessionSecret: process.env.EXPERTS_SESSION_SECRET!,
  policyIds: process.env.EXPERTS_POLICY_IDS!.split(","),
});

export const { GET, POST } = experts;
```

| Route                              | Does                                               |
| ---------------------------------- | -------------------------------------------------- |
| `POST /api/experts/sign-in/code`   | Emails a code to `{ email }`                       |
| `POST /api/experts/sign-in/verify` | Redeems `{ email, code }`, sets the session cookie |
| `POST /api/experts/sign-out`       | Clears the session cookie                          |
| `GET /api/experts/session`         | `{ actor: { id } }` or `{ actor: null }`           |

`policyIds` is required: the policies (`pol_…`) every request made with the
person's access token acts under, at least one. For an Expert, it is the
Expert's generated actor policy. The project key must hold every grant they
carry; a refused policy answers `502 SIGN_IN_UNAVAILABLE` and is logged on the
server.

Options: `basePath` (default `/api/experts`), `audience` (the access token's
`aud`, default `https://api.naturali.ai`, the API that accepts it), `cookieName` (default
`experts_session`), `secureCookie` (default `true`).

Call naturali as the signed-in person from any other route:

```ts
export const GET = (request: Request) =>
  experts.withActor(request, async ({ actorId, accessToken }) =>
    fetch(
      `https://api.naturali.ai/v1/projects/${process.env.NATURALI_PROJECT_ID}/sessions`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    ),
  );
```

An expired access token is refreshed once on the server; the rotated cookie is
set on the response. A refused refresh signs the person out.

## Render `<SignIn/>`

```tsx
import { SignIn } from "@naturali/experts-ui/components";
import "@naturali/experts-ui/styles.css";

export default function Page() {
  return <SignIn onSignedIn={(actor) => console.info(actor.id)} />;
}
```

Override any string with `messages` and the text for any error code with
`errorMessages`:

```tsx
<SignIn
  messages={{ title: "Welcome back" }}
  errorMessages={{ INVALID_TOKEN: "Wrong code." }}
/>
```

For your own markup, use `useSignIn()` from `@naturali/experts-ui/react`.

## Theme

Set the CSS variables on `:root` or on any parent of the component:

```css
:root {
  --experts-font: "Inter", sans-serif;
  --experts-color-accent: #0f766e;
  --experts-color-accent-text: #ffffff;
  --experts-color-text: #111827;
  --experts-color-muted: #6b7280;
  --experts-color-border: #d1d5db;
  --experts-color-error: #b91c1c;
  --experts-radius: 8px;
}
```

The full list is at the top of `packages/experts-ui/styles.css`.

## Environment variables

| Variable                 | Value                                                     |
| ------------------------ | --------------------------------------------------------- |
| `NATURALI_API_KEY`       | A project API key (`nat_sk_…`); server only               |
| `NATURALI_PROJECT_ID`    | The project's id (`proj_…`)                               |
| `EXPERTS_SESSION_SECRET` | At least 32 random characters (`openssl rand -base64 32`) |
| `EXPERTS_POLICY_IDS`     | Comma-separated policy ids the person's token acts under  |

A key bounded by policies needs `actor-auth:SendActorSignInCode`,
`actor-auth:VerifyActorSignInCode`, `actors:ListActors`, `actors:GetActor`,
`actors:CreateActor`, `actors:CreateActorToken` and
`actors:RefreshActorToken`, and every grant the `policyIds` policies carry.

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
cp examples/next/.env.example examples/next/.env.local  # then fill it in
pnpm --filter experts-example-next dev
```

## License

MIT
