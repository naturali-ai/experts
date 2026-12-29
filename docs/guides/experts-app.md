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
- **Signed in:** the sidebar (actions, their sessions and the account menu, or
  [one of the app's own](layout.md#sidebars-of-your-own))
  and the current page. The chat page has a header, the open session's
  details and a side panel for the app's views. On narrow screens the
  sidebar, the details and the side panel are drawers.
- **Each page has its path**, so a page can be linked to and reloaded: the
  chat at `/`, the person's data at `/data`, the connections' tabs at `/mcp`,
  `/accounts` and `/services`, their credits at `/credits`, the
  active group's members at `/group-members`, what waits for their approval at
  `/approvals`, deleting the account at `/delete-account`, and
  each view's page at the view's `path` ([Paths](#paths)). Any other path
  shows "Page not found", with a link back to the chat.
- **Signed out on any page**, the person signs in and lands on the same URL,
  path and query, whether by email or through a provider.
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
- open a case, and continue it in a conversation;
- continue a case that stopped for lack of credits
  ([Credits](credits.md#what-the-person-sees)).

An answer changed in a conversation since the page read it is
`409 PLAYBOOK_INPUT_CONFLICT`, and nothing is written.

### Connections

"Connections" in the account menu is one page with a tab for each thing the
person connects to the Expert, each tab at its own path:

- **AI assistants** (`/mcp`): how to reach the Expert from an MCP client,
  what a client can do there (the session operations and the tools the
  Expert's `mcp.tools` serves), and the clients the person connected. There when the Expert declares `mcp`
  ([Connect an AI](https://naturali.ai/experts/docs/connect-an-ai)), or when
  the `Mcp` slot is your own, for an MCP server of your app.
- **Accounts** (`/accounts`): the person's WhatsApp, X, Discord and other
  accounts, so the Expert's channels talk to them as themselves. There only
  when the handler names `accounts` ([Linked accounts](linked-accounts.md)).
- **Services** (`/services`): the services the person connects their account
  at, so the Expert's tools reach them as the person. There only when the
  handler names `services` ([Connected services](connected-services.md)).

The tab bar shows when more than one is there; the menu item, when the Expert
serves an MCP server or the handler offers an account or a service. With an `Mcp` of your own and
no MCP on the Expert, give `ConnectionsLink` your own item too, which calls
`openMcp()`.

### Credits

`/credits` shows the person's balance and the packages of credits on sale, when
the Expert names a credits ledger ([Credits](credits.md)).

### Group members

`/group-members` shows the members of the group the person acts in, and lets an
admin manage them ([Groups](groups.md#the-members-page)).

### Approvals

`/approvals` is where the person chooses how the Expert asks before it changes
something, and sees what waits for their answer; `/approvals/{id}` shows one
request. There when the handler has `approvals` ([Approvals](approvals.md)).
A [view](layout.md#views) of yours at `/approvals`, or one segment under it, is
refused: give it another path, or move the page with [`paths`](#paths).

### View pages

A [view](layout.md#views) with a `page` is a page of the app's own at the
view's `path`: the view's `page` gets the URL's params and renders in main
under the view's `title`, like "Your data"; with `ownLayout`, the page draws
the [layout](layout.md#a-page-of-your-own) itself. `openView(id, params)` and a link
to `viewHref(id, params)` go there.

The URL is read this way:

- Each `:name` segment is decoded into the param `name`; a trailing `/` is
  dropped. A segment that is empty or not valid percent-encoding matches no
  view.
- A static segment beats a `:param`: `/projects/new` is the view with that
  path, not `/projects/:project` with `project: 'new'`, whatever the order
  of `views`.
- The query's params are the view's optional params, but empty ones and the
  library's own (`session`, `playbook`, `case`, `consent_request`). A path
  param beats a query param of the same name; of a repeated one, the first
  counts.
- The view's `parse` gets the params. When it rejects them, or throws, the page is "Page
  not found": the URL belongs to the view that fits it best, and no other
  view is tried.

The query of a view's page is all its params: going to another page from it
starts from an empty query, and so does `openView`. Between the library's
pages, a param of the app's own, such as `?utm=`, stays.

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
    credits: '/app/credits',
    groupMembers: '/app/members',
    approvals: '/app/approvals',
    deleteAccount: '/app/delete',
  }}
/>
```

The chat is only at `paths.chat`. A path that is neither one of these pages
nor a [view's page](#view-pages) shows "Page not found"
(`experts.shell.notFound`; `NotFound` in `components` replaces it). An AI
client's request to connect (`?consent_request=`) opens on whatever path the
person signed in from.

How to serve it:

- **One route for every path.** Render `<ExpertsApp/>` on every path in
  `paths` and every view's `path`: in Next.js, an optional catch-all route at
  the root, `app/[[...path]]/page.tsx`. A catch-all under the chat's path,
  such as `app/app/[[...path]]/page.tsx` for `chat: '/app'`, does not reach a
  view at `/projects/:project`: give views paths under it too, or keep the
  route at the root. Routes of your own win over the catch-all.
- **Full paths.** The app reads `window.location` as is, so every path in
  `paths`, every view's `path` and the handler's `basePath` are from the
  origin's root. Under a Next.js `basePath`, include it in each one: with
  `basePath: '/app'`, `chat: '/app'`, a view at `/app/organizations` and the
  handler at `/app/api/experts`; the catch-all `app/[[...path]]/page.tsx`
  then serves every path under `/app`.
- **Rendered in the browser.** On a hard load the server renders only the
  loading state: it knows neither the person nor the URL's page. In the
  browser the app reads the URL and asks the handler who is signed in, then
  shows sign-in, or the page for the URL. The chat never shows first. "Page
  not found" is rendered by your route, so its HTTP status is your route's
  (200 for a catch-all).
- **Permanent view paths.** The Expert's answers keep the URLs of the views
  they point to; a view path you change or remove turns the links in past
  conversations into "Page not found".

## Replace a part

`components` replaces the part in a slot, or removes an optional one with
`null`; `views` gives the side panel its content and the app pages of its own
([Views](layout.md#views)). Each slot, what belongs in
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

To keep the views, parts and texts of an app in one file, use
[`defineApp`](define-app.md). For a layout of your own, [compose your own
page](compose.md).
