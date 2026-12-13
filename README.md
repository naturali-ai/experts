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

| Entry                             | Exports                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `@naturali/experts-ui/server`     | `createExpertsHandler(config)`: the route handler, `getSession`, `withActor` |
| `@naturali/experts-ui/react`      | `<ExpertsProvider>`, `useExperts()`, `useSignIn()`, `useChat()`, `useSessions()`, `usePlaybooks()`, `useCases()`, `useCase()`, `useOpenCase()`, `useMcp()`, `useMcpConsent()` |
| `@naturali/experts-ui/components` | `<ExpertsApp/>`, its parts, `<SignIn/>`, `<Chat/>` and their default strings |
| `@naturali/experts-ui/styles.css` | The default theme                                                            |

Three levels, each built only from the one below it:

| Level | Use                                          | When                               |
| ----- | -------------------------------------------- | ---------------------------------- |
| Page  | `<ExpertsApp/>`                              | The whole app, as it is            |
| Parts | `<ExpertsProvider>` and the parts            | Your own layout or routes          |
| Hooks | `useExperts()`, `useChat()`, `useSignIn()`   | Your own markup                    |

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
  expertId: process.env.EXPERTS_EXPERT_ID!,
});

export const { GET, POST } = experts;
```

| Route                              | Does                                               |
| ---------------------------------- | -------------------------------------------------- |
| `POST /api/experts/sign-in/code`   | Emails a code to `{ email }`                       |
| `POST /api/experts/sign-in/verify` | Redeems `{ email, code }`, sets the session cookie |
| `POST /api/experts/sign-out`       | Clears the session cookie                          |
| `GET /api/experts/session`         | `{ actor: { id, email } }` or `{ actor: null }`    |

The chat routes, each called as the signed-in person:

| Route                                       | Does                                                         |
| ------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/experts/chat/session`             | The person's latest open session with the agent, or `null`   |
| `GET /api/experts/chat/sessions`            | The person's open sessions, newest first: `{ sessions, next_cursor }`; pass `?cursor=` for the next page |
| `POST /api/experts/chat/sessions`           | Opens a new session, named by an optional `{ name }`: `{ session }` |
| `GET /api/experts/chat/sessions/{id}/messages`  | The session's history: `{ messages: [{ id, role, content }] }` |
| `POST /api/experts/chat/sessions/{id}/messages` | Posts `{ message }` and streams the answer (`text/event-stream`) |

A session is `{ id, name, status, created_at, last_activity_at }`. A name is
kept on one line and cut at 80 characters.

The stream sends `text` events (`{ text }`, each step's text as it ends), then
`done` (`{ status }`) or `error` (`{ error: { code, message } }`). Every chat
call carries the person's access token, never the project key, so naturali
answers `404` for a session that is not theirs.

The data routes, each called as the signed-in person, read their cases in the
Expert's playbooks:

| Route                                                  | Does                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| `GET /api/experts/data/playbooks`                      | The Expert's playbooks, entry first: `{ playbooks }`              |
| `GET /api/experts/data/playbooks/{id}/cases`           | The person's cases in one, newest first: `{ cases, next_cursor }` |
| `GET /api/experts/data/playbooks/{id}/cases/{case_id}` | One case laid out by its playbook version: `{ case }`             |
| `POST /api/experts/data/playbooks/{id}/cases`          | Opens the person's case on `{ subject }`: `{ case }`              |
| `POST /api/experts/data/playbooks/{id}/cases/{case_id}/inputs` | Writes `{ inputs: [{ node_id, name, value, expected_revision }] }`: `{ case }` |
| `POST /api/experts/data/playbooks/{id}/cases/{case_id}/nodes/{node_id}/confirmation` | `{ decision, reason?, decision_id }` on a decision node: `{ case }` |

A playbook is `{ id, name, description, entry, per_actor, subject }`:
`per_actor` is a playbook with one case per person (`subject.per: actor`), and
`subject` its `definition.subject.description`. A case's `nodes` follow its
version's definition, each `{ id, title, kind, state, final, missing, fields,
output, presentation, upstream, decision_id, decision_expired }`. A collect node lists its `fields`: each
input's `name`, value, `revision`, and its schema's `title`, `type`, `options`
(`enum` values, or the `const` of each `oneOf`/`anyOf`, with its `title`),
`minimum`, `maximum` and `pattern`. A field is `editable` when it is a collect
node's manual input of a type the page draws (text, number, yes or no, a choice
or several); the inputs route writes nothing else. Writes carry the revisions
read, so an answer changed in a conversation since is
`409 PLAYBOOK_INPUT_CONFLICT` and nothing is written. A decision node lists its
inputs as `fields` and, while it waits on the person, its pending decision in
`decision_id`. The confirmation route answers that decision, `approve` or
`reject` with a `reason`, and names the `decision_id` read: once a value
changes, naturali cancels it and opens another, and a decision other than the
node's pending one is `409 DECISION_NOT_PENDING`, as naturali answers a
cancelled one (`409 DECISION_EXPIRED` an expired one). `decision_expired` marks
a decision node whose last decision expired unanswered; changing a value opens
a new one. An execute or
upstream node carries its `output`. Definitions are read with the project key,
since a person's token reaches no playbook; cases with the person's token, so
naturali answers `404` for a case that is not theirs. A playbook that is not
the Expert's, or a case of another playbook, is `404`.

Opening a case answers the person's existing case on that subject with `200`,
or a new one with `201`. A `per_actor` playbook takes no subject: its case is
the person's. A case whose playbook reads another playbook's case first is
`400 PLAYBOOK_CASE_UPSTREAM_INVALID`, with that playbook in
`error.playbook_id`.

The MCP routes, for an Expert declared with `mcp`:

| Route                                         | Does                                                       |
| --------------------------------------------- | ---------------------------------------------------------- |
| `GET /api/experts/mcp`                        | `{ mcp: { url, title, actions, clients } }`, or `{ mcp: null }` when the Expert serves no MCP server |
| `POST /api/experts/mcp/clients/{id}/disconnect` | Disconnects one of the person's clients                    |
| `GET /api/experts/mcp/consent/{id}`           | `{ consent: { id, client_name, redirect_host, actions, expires_at } }`: an MCP client asking to connect |
| `POST /api/experts/mcp/consent/{id}/approve`  | Connects the client as the person; `{ redirect_url }`      |
| `POST /api/experts/mcp/consent/{id}/deny`     | Refuses the client; `{ redirect_url }`                     |

A client is `{ id, name, connected_at, last_used_at }`, one the person
approved. naturali lists and revokes them only with the project key, so the
handler keeps both to the signed-in person's: another person's client is `404`.

The consent routes answer an MCP client's request to connect, with the
person's access token: naturali makes the client's grant the person's own. A
request expired, answered or not the Expert's is `404 CONSENT_NOT_FOUND`. To
send people to your app instead of naturali's sign-in page, set the Expert's
`mcp.auth.sign_in_url` to the page where `<ExpertsApp/>` is mounted, such as
`https://app.example.com/app`.

Every `POST` takes `application/json`; any other body is `415
UNSUPPORTED_MEDIA_TYPE`.

### Presentation

A node output's `presentation` key is how any view draws a result without
knowing its playbook:

```json
{
  "presentation": {
    "summary": { "label": "Net", "value": 3800, "format": "currency", "currency": "BRL" },
    "rows": [
      { "label": "Revenue", "value": 30000, "format": "currency", "currency": "BRL" },
      { "label": "(−) Costs", "value": -26200, "format": "currency", "currency": "BRL", "deduction": true },
      { "label": "Net", "value": 3800, "format": "currency", "currency": "BRL", "emphasis": true }
    ],
    "indicators": [{ "label": "Margin", "value": 12.7, "format": "percent" }]
  }
}
```

| Key          | Is                                                                     |
| ------------ | ---------------------------------------------------------------------- |
| `summary`    | The headline item                                                      |
| `rows`       | Items in order; `emphasis` marks a subtotal, `deduction` a subtraction |
| `indicators` | Items shown side by side                                               |

An item is `{ label, value, format, currency? }`: `value` a string or number,
`format` one of `text`, `number`, `currency` (with an ISO 4217 `currency`),
`percent` (12.5 is 12.5%) or `date`. Items that break the contract are left
out; an output without a valid one shows its top-level values.

`expertId` is the Expert people talk to. The handler reads it once with the
project key: the chat talks to its generated agent (`generated.agent_id`), and
a person's access token acts under its generated actor policy
(`generated.actor_policy_id`) only, which reaches that person's sessions and
cases of this Expert and nothing else. Its playbooks are read again after a
minute. An Expert that cannot be read, or is not
deployed yet, answers `502 SIGN_IN_UNAVAILABLE` on sign-in and
`502 EXPERT_UNAVAILABLE` on the chat, logged on the server; the next request
reads it again.

### Sign-in methods

By default people sign in with a code emailed to them. `signIn` names the
methods: `email` (default `true`) and `providers`, one "Continue with" button
each, through an OAuth client of the project that declares `identity`. naturali
finds or creates the person's actor from the provider's account and keeps the
connection on it, so the Expert's tools can act on that account.

```ts
const experts = createExpertsHandler({
  // …
  signIn: {
    email: false,
    providers: [{ id: "x", name: "X", oauthClientId: "oac_…" }],
  },
  onSignIn: async ({ actorId, method, profile }) => {
    // What the app keeps for the person, before the session cookie is set.
  },
});
```

| Route                                         | Does                                                         |
| --------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/experts/sign-in/oauth/{id}?next=`   | Sends the browser to the provider through naturali           |
| `GET /api/experts/sign-in/oauth/{id}/callback` | naturali's return: opens the session and goes back to `next` |

`next` is a same-site path (default `/`); a refusal goes back to it with
`sign_in_error` (`OAUTH_DENIED`, `OAUTH_IDENTITY_FAILED`, `SIGN_IN_EXPIRED`,
`SIGN_IN_UNAVAILABLE`), which `<SignIn/>` shows. A nonce in the return URL,
bound to an encrypted cookie, ties the return to the browser that started it.
`GET /api/experts/session` also answers `sign_in: { email, providers }`, and
the actor's `name` (the provider's `@username`, else its name) for a person
signed in without an address. With `email: false`, the email routes are `404`.

`onSignIn({ actorId, created, method, email, profile })` runs after every
sign-in, `method` being `email` or the provider's `id`; a throw refuses the
sign-in with `SIGN_IN_UNAVAILABLE`.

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

## Render the whole app

```tsx
// app/page.tsx
import { ExpertsApp } from "@naturali/experts-ui/components";

export default function Page() {
  return <ExpertsApp />;
}
```

```tsx
// app/layout.tsx
import "@naturali/experts-ui/styles.css";
```

A signed-out person gets the sign-in page, the brand above one centered card;
for another layout, replace `SignInPage` and render `<SignIn/>`, the card, in
it. A signed-in person gets three columns that fill the viewport: actions, their sessions and the account menu; the
chat; the open session's panel. On narrow screens the sidebars are drawers.
The open session is the page URL's `?session=`, so any route works and a
session can be linked to. The first message of a new conversation opens a
session named by it. "Your data" (`?view=data`) puts the person's cases in the
main column, playbook by playbook; a case (`&playbook=&case=`) shows each node
of its playbook in order: the answers of a collect node, the `presentation` of
a result, and what is still needed. "Connect an AI" in the account menu
(`?view=mcp`) shows how to reach the Expert from an MCP client; it is there only
when the Expert serves one. An MCP client's sign-in lands on
`?consent_request=`: after signing in, the person sees one centered card naming
the client, what it may do and where it returns, and allows or cancels it.

### Languages

The UI ships in English (`en`, the source) and Brazilian Portuguese (`pt-BR`).
With no `locale`, a person's first visit opens in the best match of their
browser's languages; "Language" in the account menu switches without a reload
and keeps the choice in the `experts_locale` cookie.

| Prop             | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `locale`         | Fixes the language; the switch shows only with `onLocaleChange`      |
| `initialLocale`  | The first language when none is fixed, e.g. from `readLocale`        |
| `locales`        | What the switch offers; `en`, `pt-BR` and every locale in `messages` |
| `onLocaleChange` | Takes the choice in place of the cookie                              |
| `messages`       | Messages by locale and id, over the shipped catalogs                 |

```tsx
<ExpertsApp
  locale="pt-BR"
  messages={{
    "pt-BR": {
      "experts.shell.brand": "Labrora",
      "experts.data.title": "Meus dados",
      "experts.data.playbookTitles.dre": "DRE",
      "experts.errors.INVALID_TOKEN": "Código incorreto.",
    },
  }}
/>
```

- Messages are ICU (`Conversation of {date}`); the ids and the English text are
  `EN_MESSAGES`, the Portuguese `PT_BR_MESSAGES`.
- `experts.errors.<CODE>` names the text of an error code in every part, and
  `experts.data.playbookTitles.<name>` a playbook.
- A locale experts-ui does not ship (`es`) is offered once `messages` names
  it; an id it leaves out reads in English.
- Numbers, money and dates follow the locale. What the formation says (field
  titles, options) and the Expert's answers are not translated.

Render the first page in the person's language on the server:

```tsx
// app/page.tsx
import { cookies, headers } from "next/headers";
import { ExpertsApp } from "@naturali/experts-ui/components";
import { readLocale } from "@naturali/experts-ui/server";

export default async function Page() {
  const locale = readLocale({
    cookie: (await cookies()).get("experts_locale")?.value,
    acceptLanguage: (await headers()).get("accept-language"),
  });
  return <ExpertsApp initialLocale={locale} />;
}
```

Draw your own switch with `useLocale()` from `@naturali/experts-ui/react`
(`{ locale, locales, setLocale, switchable }`) and pass it as
`components.LocaleMenu`, or `null` to leave the switch out.

### Parts

Replace a part with `components`, or remove an optional one with `null`. A
part takes no props: it reads what it needs from `useExperts()`.

```tsx
"use client";

import { useExperts } from "@naturali/experts-ui/react";

const Ficha = () => {
  const { session } = useExperts();
  return session ? <aside>{session.name}</aside> : null;
};

<ExpertsApp components={{ SessionTools: Ficha, Brand: Logo }} />;
```

| Part             | Default                                      |
| ---------------- | -------------------------------------------- |
| `Brand`          | `experts.shell.brand` in the display face    |
| `SignInPage`     | The brand above the centered `<SignIn/>` card; gets `brand` |
| `SessionActions` | New conversation and the session search      |
| `DataLink`       | "Your data"; `null` leaves the data page out |
| `SessionList`    | The person's open sessions                   |
| `AccountMenu`    | The person's email, `McpLink`, `LocaleMenu` and "Sign out" |
| `LocaleMenu`     | The language switch; `null` leaves it out    |
| `McpLink`        | "Connect an AI"; `null` leaves the MCP page out |
| `Chat`           | `<Chat/>`                                    |
| `Data`           | The person's data, in place of the chat      |
| `Mcp`            | How to connect an AI client, in place of the chat |
| `SessionTools`   | The open session's details; `null` renders two columns |
| `McpConsentPage` | The brand above the centered `<McpConsent/>` card, on `?consent_request=`; gets `brand`; `null` leaves it out |

## Compose your own page

`<ExpertsProvider>` holds what the parts share: the person (`auth`), their
sessions, the open session, the page (`page`, `openData()`, `openMcp()`) and
the search. `useMcp()` reads the Expert's MCP server and disconnects a client;
`useMcpConsent()` reads the request on `?consent_request=` and approves or
denies it, then sends the browser to the URL the handler answers.
`usePlaybooks()`, `useCases(playbookId)` and `useCase({ playbookId, caseId })`
read the data routes; `useCase` also `write`s answers and `confirm`s a decision
node, and reads the case again while a node is working. `useOpenCase()` opens
a case and shows it. `ask(message)`
opens a new conversation whose first message `<Chat/>` sends, as "Continue in
the conversation" does for a case. It renders nothing; the layout is
yours. With `sessionId` and `onSelectSession` your routes hold the open
session instead of `?session=`:

```tsx
// app/(app)/layout.tsx
"use client";

import { useParams, useRouter } from "next/navigation";
import { ExpertsProvider } from "@naturali/experts-ui/react";
import {
  AccountMenu,
  AppShell,
  SessionActions,
  SessionList,
} from "@naturali/experts-ui/components";

export default function Layout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  const router = useRouter();
  return (
    <ExpertsProvider
      sessionId={id ?? null}
      onSelectSession={(next) => router.push(next ? `/sessions/${next}` : "/")}
      onSignedOut={() => router.push("/login")}
    >
      <AppShell left={<><SessionActions /><SessionList /><AccountMenu /></>}>
        {children}
      </AppShell>
    </ExpertsProvider>
  );
}
```

```tsx
// app/(app)/page.tsx and app/(app)/sessions/[id]/page.tsx
import { Chat } from "@naturali/experts-ui/components";

export default function Page() {
  return <Chat />;
}
```

`<SignedIn>` and `<SignedOut>` render their children by the person's state.
Inside the provider `<Chat/>` shows the open session and `<SignIn/>` signs in
the provider's person. To guard routes on the server, call
`experts.getSession(request)` in `proxy.ts`.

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
`agents:CreateSession`, `agents:GetSession` and `agents:SendSessionMessage` on
the agent's sessions. The history is read through the session and the answer
streams as it is written with these alone.

## Theme

Paper, ink and one accent, with square corners. The theme names Inter,
Instrument Serif and IBM Plex Mono and falls back to system faces; load the
fonts yourself (in Next.js, `next/font`) and point the variables at them. Set
the CSS variables on `:root` or on any parent of the components:

```css
:root {
  --experts-font: var(--font-inter), sans-serif;
  --experts-font-display: var(--font-instrument), serif;
  --experts-font-mono: var(--font-plex-mono), monospace;
  --experts-color-accent: #d9482b;
  --experts-color-background: #fafaf7;
  --experts-color-text: #111111;
  --experts-radius: 0;
}
```

The full list is at the top of `packages/experts-ui/styles.css`.

## Environment variables

| Variable                 | Value                                                     |
| ------------------------ | --------------------------------------------------------- |
| `NATURALI_API_KEY`       | A project API key (`nat_sk_…`); server only               |
| `NATURALI_PROJECT_ID`    | The project's id (`proj_…`)                               |
| `EXPERTS_SESSION_SECRET` | At least 32 random characters (`openssl rand -base64 32`) |
| `EXPERTS_EXPERT_ID`      | The Expert people talk to (`exp_…`)                       |

A key bounded by policies needs `experts:GetExpert`,
`actor-auth:SendActorSignInCode`,
`actor-auth:VerifyActorSignInCode`, `actors:ListActors`, `actors:GetActor`,
`actors:CreateActor`, `actors:CreateActorToken` and
`actors:RefreshActorToken`, and every grant the Expert's actor policy carries.

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
cp examples/next/.env.example examples/next/.env.local  # then fill it in
pnpm --filter experts-example-next dev
```

## License

MIT
