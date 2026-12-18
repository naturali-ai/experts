# `<ExpertsApp/>`

The whole app, in one component:

```tsx
// app/[[...path]]/page.tsx
import { ExpertsApp } from '@naturali/experts-ui/react';

export default function Page() {
  return <ExpertsApp />;
}
```

```tsx
// app/layout.tsx
import '@naturali/experts-ui/styles.css';
```

## What a person sees

- **Signed out:** the brand above one centered sign-in card.
- **Signed in:** the sidebar (actions, their sessions and the account menu)
  and the current page. The chat page has a header, the open session's
  details and a side panel for the app's panels. On narrow screens the
  sidebar, the details and the side panel are drawers.
- **Each page has its path**, so a page can be linked to and reloaded: the
  chat at `/`, the person's data at `/data`, the connections' tabs at `/mcp`,
  `/accounts` and `/services`, deleting the account at `/delete-account`
  ([Paths](#paths)).
- **The open session** is the chat's `?session=`, so a session can be linked
  to. The first message of a new conversation names it.

### Your data

"Your data" (`/data`) shows the person's cases, playbook by playbook. A
case (`?playbook=&case=`) shows each node of its playbook in order: the
answers of a `collect` node, the [`presentation`](https://naturali.ai/experts/docs/concepts/presentation)
of a result, and what is still needed. The person can:

- answer and correct a `collect` node's manual inputs, of the types the page
  draws: text, number, yes or no, a choice or several;
- approve a `decision` node, or reject it with a reason;
- open a case, and continue it in a conversation.

An answer changed in a conversation since the page read it is
`409 PLAYBOOK_INPUT_CONFLICT`, and nothing is written.

### Connections

"Connections" in the account menu is one page with a tab for each thing the
person connects to the Expert, each tab at its own path:

- **AI assistants** (`/mcp`): how to reach the Expert from an MCP client, and
  the clients the person connected. There when the Expert declares `mcp`
  ([Connect an AI](https://naturali.ai/experts/docs/connect-an-ai)), or when
  the `Mcp` slot is your own, for an MCP server of your app.
- **Accounts** (`/accounts`): the person's accounts at other providers, such
  as Discord, so the Expert's bot talks to them as themselves. There only
  when the handler names `accounts` ([Linked accounts](linked-accounts.md)).
- **Services** (`/services`): the services the person connects their account
  at, so the Expert's tools reach them as the person. There only when the
  handler names `services` ([Connected services](connected-services.md)).

The tab bar shows when more than one is there; the menu item, when the Expert
serves an MCP server or the handler offers an account or a service. With an `Mcp` of your own and
no MCP on the Expert, give `ConnectionsLink` your own item too, which calls
`openMcp()`.

### Delete account

"Delete account" in the account menu (`/delete-account`) asks the person to
confirm. Confirming runs the app's `onDeleteAccount`, then deletes their actor
and everything that belongs to it in naturali, and signs them out
([The handler](handler.md#deleting-an-account)).

## Paths

`paths` moves any page; a path is from the site's root, and a page left out
keeps its default.

```tsx
<ExpertsApp
  paths={{
    chat: '/app',
    data: '/app/my-data',
    mcp: '/app/connect',
    accounts: '/app/accounts',
    services: '/app/services',
    deleteAccount: '/app/delete',
  }}
/>
```

Render `<ExpertsApp/>` on every path you give: in Next.js, an optional
catch-all route (`app/[[...path]]/page.tsx`, or `app/app/[[...path]]/page.tsx`
for the paths above). A path no page has shows the chat. An AI client's
request to connect (`?consent_request=`) opens on whatever path the person
signed in from.

## Replace a part

`components` replaces the part in a slot, or removes an optional one with
`null`; `panels` gives the side panel its content. Each slot, what belongs in
it and how to fill it: [The layout and its slots](layout.md).

```tsx
'use client';

import { useExperts } from '@naturali/experts-ui/react';

const Facts = () => {
  const { session } = useExperts();
  return session ? <aside>{session.name}</aside> : null;
};

<ExpertsApp components={{ SessionDetails: Facts, Brand: Logo }} />;
```

For a layout of your own, [compose your own page](compose.md).
