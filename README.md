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
| `@naturali/experts-ui/react`      | `useSignIn()`, `useChat()`: headless state and actions                       |
| `@naturali/experts-ui/components` | `<SignIn/>`, `<Chat/>` and their default strings                             |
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
  agentId: process.env.EXPERTS_AGENT_ID,
});

export const { GET, POST } = experts;
```

| Route                              | Does                                               |
| ---------------------------------- | -------------------------------------------------- |
| `POST /api/experts/sign-in/code`   | Emails a code to `{ email }`                       |
| `POST /api/experts/sign-in/verify` | Redeems `{ email, code }`, sets the session cookie |
| `POST /api/experts/sign-out`       | Clears the session cookie                          |
| `GET /api/experts/session`         | `{ actor: { id } }` or `{ actor: null }`           |

With `agentId`, the chat routes, each called as the signed-in person:

| Route                                       | Does                                                         |
| ------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/experts/chat/session`             | The person's latest open session with the agent, or `null`   |
| `POST /api/experts/chat/sessions`           | Opens a new session: `{ session: { id } }`                   |
| `GET /api/experts/chat/sessions/{id}/messages`  | The session's history: `{ messages: [{ id, role, content }] }` |
| `POST /api/experts/chat/sessions/{id}/messages` | Posts `{ message }` and streams the answer (`text/event-stream`) |

The stream sends `text` events (`{ text }`, each step's text as it ends), then
`done` (`{ status }`) or `error` (`{ error: { code, message } }`). Every chat
call carries the person's access token, never the project key, so naturali
answers `404` for a session that is not theirs.

`agentId` is the agent the chat talks to: for an Expert, its generated agent
(`generated.agent_id`). Without it the handler serves sign-in only.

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

## Render `<Chat/>`

```tsx
import { Chat } from "@naturali/experts-ui/components";

export default function Page() {
  return <Chat messages={{ title: "Ask the expert" }} />;
}
```

It resumes the person's open session with its history, streams each answer as
it arrives, and opens a new session on "New conversation". Override strings
with `messages` and error text with `errorMessages`; for your own markup, use
`useChat()` from `@naturali/experts-ui/react`.

The person's policies must grant the chat: `agents:ListSessions`,
`agents:CreateSession`, `agents:GetSession`, `agents:SendSessionMessage` on the
agent's sessions, `conversations:GetConversation` for the history and
`traces:GetTrace` for the streamed text (without it the answer appears when the
turn ends).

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
| `EXPERTS_AGENT_ID`       | The Expert's agent (`generated.agent_id`); enables chat   |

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
