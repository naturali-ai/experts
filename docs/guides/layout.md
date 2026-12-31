# The layout and its slots

A signed-in person sees one layout. Each region of it is a **slot**: a
place with one job. The component that fills a slot is a **part**. Each slot
has a default part, and `components` on `<ExpertsApp/>` changes it:

| In `components`         | The slot shows                        |
| ----------------------- | ------------------------------------- |
| Left out                | The default part                      |
| `null` (optional slots) | Nothing: the slot and its space close |
| A component             | Your part instead of the default      |

```tsx
<ExpertsApp components={{ Brand: Logo, DataLink: null }} />
```

Unless a slot below says it takes props, a part takes none. It reads what it
needs from `useExperts()` ([Hooks](../reference/hooks.md#useexperts)), so a
part of yours works wherever the default did.

## The map

```
┌───────────────┬─────────────────────────────────┬──────────────────┐
│ Brand         │ ChatHeader                      │ SidePanel        │
├───────────────┼──────────────────────┬──────────┤                  │
│ SessionActions│                      │          │  a view's panel, │
│ DataLink      │ Chat                 │ Session- │  opened by a chip│
│ Links to views│   MessageContent     │ Details  │                  │
│ SessionList   │                      │          │                  │
│ Credits       │                      │          │                  │
│ AccountMenu   │                      │          │                  │
└───────────────┴──────────────────────┴──────────┴──────────────────┘
  the sidebar     main: the chat page
```

See it [in the Storybook](https://naturali.ai/experts/storybook/?path=/story/app-expertsapp--conversation).

The map shows every slot at once. On screen, `SessionDetails` hides while the
side panel is open, and the side panel takes no space while it is closed.

The layout has two columns: **the sidebar**, which is the main one or, on a
view's page, [one of the app's own](#sidebars-of-your-own), and **main**, where the current page renders. A page owns all of main: its
header, its columns and what opens beside it. The pages are the chat (the
default, `/`), the person's data (`/data`), the connections (`/mcp`,
`/accounts` and `/services`, one path per tab), the pages of the app's views
and "Page not found"; `paths` moves the library's pages
([Paths](experts-app.md#paths)). Only the chat page has a header, details and
a side panel.

On narrow screens the sidebar is a drawer, opened from a bar with `Brand`.
Below 1100px wide, the details and the side panel open over the chat as
drawers.

## The sidebar

The main sidebar, top to bottom. `Credits` and `AccountMenu` are at the bottom
of every sidebar.

### `Brand`

The product's identity: its name or logo, at the top of the sidebar and in
the narrow-screen bar. The sign-in and consent pages show it above their
cards too. It is not a link and holds no action.

- **Default:** `experts.shell.brand` in the display face.
- **Use it** to show your logo. Keep it about the height of a line of text.
- **`null`** leaves the brand out everywhere.

```tsx
const Logo = () => <img src="/logo.svg" alt="Acme" height={28} />;
<ExpertsApp components={{ Brand: Logo }} />;
```

### `SessionActions`

Actions on the person's conversations: start a new one, and search them. The
search filters `SessionList` through `query` in `useExperts()`.

- **Default:** "New conversation" and the search.
- **Use it** to add an action on conversations. The default takes `children`,
  rendered after its own; give each the `experts-nav-item` class.
- **Do not** put links to other pages here: a view's `nav` places its link
  ([Sidebars of your own](#sidebars-of-your-own)).
- **`null`** leaves both actions out.

```tsx
const Actions = () => (
  <SessionActions>
    <button type="button" className="experts-nav-item" onClick={importCase}>
      Import a case
    </button>
  </SessionActions>
);
```

### `DataLink`

Navigation to a page other than the chat. The default opens the person's
data.

- **Default:** "Your data", marked current on the data page.
- **`null`** leaves the data page out: the link, and its path shows the chat.

### `SessionList`

The person's open conversations, newest first, filtered by the search. The
one open is marked current; choosing one opens it in the chat.

- **Default:** the list, with "Show more" while there are more.
- **Use it** to group or label conversations your way; read
  `sessions`, `sessionId`, `query` and `selectSession` from `useExperts()`.
- **`null`** leaves the list out: the person reaches only the open
  conversation.

### `Credits`

What the person has left to spend, when the handler serves
[credits](credits.md).

- **Default:** the active actor's balance and "Buy credits"
  ([where it goes](credits.md#where-buy-credits-goes)); nothing without credits.
- **Use it** to show the balance your way; read `useCredits()` and
  `buyCreditsUrl` from `useExperts()`.
- **`null`** leaves the balance out; the chat's refusal keeps its link.

### `AccountMenu`

The person and their settings, at the bottom of the sidebar. The menu opens
upwards.

- **Default:** the person's email, then `ProfileMenu`, `GroupMenu`, `ConnectionsLink`,
  `ApprovalsLink`, `LocaleMenu`, `DeleteAccountLink` and "Sign out".
- **Use it** to add a setting. A replacement receives `children` (the
  `ProfileMenu`, `GroupMenu`, `ConnectionsLink`, `ApprovalsLink`, `LocaleMenu` and `DeleteAccountLink` parts) and should render
  them; items in the
  default take the `experts-menu__item` class.
- **`null`** leaves the menu out, and with it signing out.

Six slots live inside it:

| Slot                | Default                                                       | `null`                       |
| ------------------- | ------------------------------------------------------------- | ---------------------------- |
| `ProfileMenu`     | The profile switch, when the handler serves [profiles](profiles.md) | Leaves it out |
| `GroupMenu`         | The group switch and "Members", for a person in a [group](groups.md) | Leaves it out |
| `ConnectionsLink`   | "Connections", when the Expert declares `mcp` or the handler names `accounts` or `services` | Leaves the page out |
| `ApprovalsLink`     | "Approvals", when the handler has [`approvals`](approvals.md) | Leaves it out                |
| `LocaleMenu`        | The language switch                                           | Leaves it out                |
| `DeleteAccountLink` | "Delete account" (`/delete-account`)                          | Leaves account deletion out  |

### Sidebars of your own

What belongs in each: [Navigation](navigation.md).

An app has as many sidebars as it needs, and one shows at a time: the one of
the page the URL names. `sidebars` declares them, and each [view](#views) with
a `page` says where its links go and which sidebar its page shows.

```tsx
const sidebars: ExpertsSidebar[] = [
  { id: 'main', sections: [{ id: 'work', title: 'Work' }] },
  {
    id: 'project',
    title: 'Project settings',
    header: ProjectSwitcher,
    sections: [
      { id: 'build', title: 'Build', icon: <BuildIcon />, order: 2 },
      { id: 'manage', title: 'Manage', icon: <GearIcon />, order: 3 },
    ],
  },
];

const views: ExpertsView[] = [
  {
    id: 'projects',
    title: 'Projects',
    path: '/projects',
    page: Projects,
    nav: { main: { section: 'work' } },
  },
  {
    id: 'home',
    title: 'Home',
    path: '/projects/:project',
    page: ProjectHome,
    nav: { project: { order: 1 } },
  },
  {
    id: 'runs',
    title: 'Runs',
    path: '/projects/:project/runs',
    page: Runs,
    badge: 'Beta',
    nav: { project: { section: 'build', order: 1 } },
  },
];

<ExpertsApp sidebars={sidebars} views={views} />;
```

Declare both outside the component, or memoize them.

A sidebar:

| Key        | Is                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `id`       | Names the sidebar for a view's `nav` and `sidebar`                                             |
| `title`    | At the top, in the brand's place; required, except on `main`, which shows the brand            |
| `header`   | Optional: a component under the title, such as a switch between projects; gets the page's `{ params }` |
| `sections` | Optional: collapsible groups, each `{ id, title, icon?, order? }`                              |
| `back`     | Optional: `{ view, title }`, a link at the bottom to that view's page, in the sidebar above; without it, "Back to main app" |

`main` always exists: name it only to give it sections. It holds the parts
above, and the library's pages show it. Its links to views go between
`DataLink` and `SessionList`. Every other sidebar shows its title, header and
links, then "Back to main app" (`experts.shell.backToMain`), which goes to the
last page with the main sidebar the person was on, or to the chat.

A sidebar [under another](navigation.md#a-sidebar-under-another) names in
`back` the page it goes back to instead. The link keeps the params that page's
path names; on a page that lacks one of them, "Back to main app" shows.

A view's place:

| Key       | Is                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------- |
| `nav`     | The sidebars with a link to the page, by id: `{ section?, order? }`; outside the sections without a `section` |
| `sidebar` | The sidebar its page shows: by default the one `nav` names, or `main`; required when `nav` names several |

- **To open a sidebar from another**, place one of its views in both:
  `nav: { main: {}, project: {} }` with `sidebar: 'project'`.
- **Order:** entries go by `order`, sections and the links outside them
  together; those without one go last, as declared.
- **Params:** a link keeps the params of the current view's page that its own
  path names: from `/projects/p_1/runs`, "Home" goes to `/projects/p_1`. A
  link missing a param is left out, and so is a section without links.
- **The current page's link is marked.** A page without a link of its own,
  such as `/projects/:project/runs/:run`, marks the nearest page above it by
  path: "Runs".
- **Sections** start closed, and open when the person arrives at one of their
  pages.
- **Hiding a link is no permission:** the page's path still opens it.

The provider throws an `Error` naming the sidebar or the view when: two
sidebars, or two sections of one, share an `id`; a sidebar other than `main`
has no `title`, or `main` has a `title`, a `header` or a `back`; a `back` names
no view with a page, or one that shows the same sidebar; a view names a sidebar
or a section that does not exist, has a place without a `page`, or is in
several sidebars without a `sidebar`.

## Main: the chat page

The conversation with the Expert and what helps it. Its slots:

### `ChatHeader`

The header of the chat page, across the conversation and the details. It
names the conversation and holds the actions on the page itself.

- **Default:** the open conversation's name ("New conversation" before the
  first message); "New conversation" while one is open; and the details
  button. The header's "New conversation" hides while the sidebar beside the
  chat shows `SessionActions`. In a layout of your own, hide
  `.experts-chat__new` where yours shows them.
- **Use it** to add actions on the open conversation. Read `session` for its
  name, `detailsOpen` and `setDetailsOpen` for the details, `openPanel` for
  a button of yours that opens a view.
- **`null`** leaves the header out. Without it nothing opens the details
  unless your parts call `setDetailsOpen`.

### `Chat`

The conversation: its messages and the box that sends the next one. It
renders no header; the page has `ChatHeader`.

- **Default:** `<Chat/>`.
- **Use it** to wrap the chat, for example with a notice above it. To change
  how a message reads, replace `MessageContent` instead.

### `MessageContent`

The content of one message in `Chat`, and of the answer while it streams in.
It **takes the message as a prop**: `{ message: { id, role, content,
citations? }, streaming }`, `streaming` `true` only for the answer still
streaming in. It is the place where a message becomes more than text: a chart, a link to a case,
or a button that opens a [view](#views).

- **Default:** the assistant's [Markdown](#markdown), with its
  [view links](#view-links) and [citations](#citations). The person's own
  messages stay text, with `**bold**` runs in bold.
- **Use it** to recognize something in a message and render it, or open a
  view in the side panel with `openPanel(id, params)`. To keep the default's
  Markdown, view links and citations, render `<MessageMarkdown/>` with the
  message's `text`, `streaming` and `citations`, or `<ViewLink url={url} />`
  for one URL you found.

```tsx
const Content = ({ message }: { message: ChatMessage }) => {
  const { openPanel } = useExperts();
  const project = readProject(message.content); // your format
  if (!project) return <>{message.content}</>;
  return (
    <button
      type="button"
      className="experts-link"
      onClick={() => openPanel('runs', { project })}
    >
      See the runs
    </button>
  );
};

<ExpertsApp components={{ MessageContent: Content }} views={[runsView]} />;
```

#### Markdown

An answer is GitHub-flavored Markdown: headings, lists, tables, code, links.
A single line break stays one. Raw HTML shows as text, and an image as a link,
so an answer loads nothing by itself. The parser loads with the first answer;
until then, and on the server, the text shows with its bold and its view links.

#### View links

An Expert points at a view by writing a link to the view's page in its answer.
The default `MessageContent` renders it as a chip with the view's icon and a
name, a real link to the page.

- **What becomes a chip:** a URL on the app's own origin, or a path from its
  root in a Markdown link, that a view's page matches, `parse` included (the
  [view pages](experts-app.md#view-pages) rules). Only views with a `page` can
  be pointed at. Any other link opens in a new tab. In a `defineApp` file's
  app the path may leave out the [mount](define-app.md#where-it-is-mounted).
- **Its name:** a Markdown link's text; for a bare URL, the view's `label`,
  else its `title`.
- **A plain click** opens the view in the side panel when it has a `panel`,
  so the person stays in the conversation, or goes to its page otherwise
  (`openPanel` or `openView`). A click with a modifier, the middle button,
  "Open in new tab" and "Copy link" are the browser's.
- **While the answer streams**, a bare URL becomes a link once a space follows
  it or the turn ends.

#### Inline views

A view with an `inline` component shows it in the chat, where the answer cites
its page. For each link to the view's page in an answer:

1. **The view has no `inline`:** a chip, as above.
2. **The link is inside a sentence** (its paragraph has other text): a chip.
3. **The link is alone in its paragraph** (a single bare URL is the paragraph's
   only text): the component, in a row of its own, full width, in the chat's
   frame, with no chip.
4. **While the component loads** (a `lazy` one, or one that suspends), the
   chip holds its place; the frame replaces it once the component is ready.
5. **The same URL more than once in a conversation:** the first link alone in
   its paragraph, across the conversation's messages in order, shows the
   component; every other link to it is a chip, and a plain click on one
   scrolls to the component and moves focus to it, instead of opening the
   side panel.
6. **A component that throws** shows the chip; the rest of the message stays.

The frame is the chat's (`.experts-inline-frame`), not yours: it holds the
view's icon, its `label` (else its `title`), the component, and, when the view
also has a `panel`, a "View details" button (`experts.shell.viewDetails`) that
opens the side panel on the view with the same params (`openPanel`). Give the
view a `page` and a `path` so the Expert can cite it, and tell the Expert to
put the URL on a line of its own:

```text
When you show a dataset's charts, write its URL alone on its own line:

https://app.example.com/datasets/<dataset id>
```

Outside `<Chat/>`, as in a `<MessageContent/>` of your own, every link alone in
its paragraph shows its component.

Tell the Expert in its instructions which URLs to give, built the way
`viewHref` builds them, on the app's origin, for example:

```text
When the person asks about a project's runs, end your answer with a Markdown
link whose text is the project's name:
[Sandbox 2](https://app.example.com/projects/<project id>/runs), adding
?status=failed for the failed ones only.
```

#### Citations

When the Expert's agent cites its sources, each statement it supports is
underlined and followed by a numbered button that shows the source's name,
its pages and the words quoted. They appear when the turn ends. A source's
name needs a project key that may read it
([the history route](../reference/handler-routes.md#chat)); without it the
button says "Source".

### `SessionDetails`

What the open conversation is about, in a column of fixed width under the
header, to the right of the chat: the case the Expert is working on, for the
person to follow and fill. The header's details button shows and hides it.
Until the person chooses, it shows where it fits beside the chat (1100px wide
and up) and stays closed on narrower screens. It hides while the side panel is
open.

- **Default:** [the case](#the-case-beside-the-chat), then the conversation's
  name, status, when it started and its last activity, folded. Without a case,
  those facts alone.
- **Use it** to add what describes the open conversation, such as its status
  in your system. The default takes `children`, rendered below its own details.
  To replace it, read the case from [`useSessionCase()`](../reference/hooks.md#data),
  and render `<SessionCase/>` to keep the default's.
- **Do not** put content the person works with here, such as a chart or a
  document: that is a [view](#views).
- **`null`** leaves the details and their button out.
- **Width:** `--experts-details-width` ([Theme](theme.md)).

#### The case beside the chat

The chat and the case are two ways to give the same answers. The person writes
"I started in March and earn 4,000", and the Expert fills the fields; or they
fill the fields, and the Expert reads them on its next turn.

- **It follows the Expert.** While the Expert answers, and when it ends, the
  case is read again; when it moves to another playbook, so does this column.
- **It never leaves an answer half-written.** While the person is in a field,
  or has a draft not saved, their case stays, and a notice says where the
  Expert is, with a button to go there.
- **The person can go back.** With two cases or more, a list on top shows the
  conversation's: those changed since it started and those the Expert opened
  while it is on screen. The one chosen stays until the Expert moves to another.
- **It opens the next 4 answers needed**, whatever the playbook's size. The
  step's other fields, the steps done and the steps to go are folded.
- **Each answer is saved as the person leaves the field**, or picks an option,
  without a turn. Whoever answered a field last is never overwritten unseen:
  the person sees the answer that counts now.
- **"Continue"** shows from the first answer saved. It sends a message naming
  what was answered, and the case when the Expert is on another, so the Expert
  goes on. Writing in the chat does the same. Until then the answers wait in
  the tab, a reload included, and the count names their case when it is not the
  one on screen. The browser keeps the fields' labels, never the answers, and
  signing out clears them.
- **A case stopped for lack of credits says so**, with "Buy credits" and a
  "Continue" that resumes it. The answers wait to be handed over until then
  ([Credits](credits.md#what-the-person-sees)).
- **Decisions, failed steps and final results** show open, above what is
  folded.

A field takes a label from its schema's `title`, a hint from the input's
`description`, a list from its `enum` or `oneOf`, and a calendar from
`format: date`: write them in the playbook. A field of a type with no editor
says to answer it in the conversation.

### `SidePanel`

Content that helps the conversation, beside it: a chart the Expert's answer
describes, a document, a form. It is a column of its own, the full height of
the page, outside the chat's header, and the person resizes it by dragging
its edge. It hides `SessionDetails` while open.

What it shows is the `panel` of one of the app's [views](#views). It opens on
one view, from its [view link](#view-links) in an answer or from a button of
yours that calls `openPanel(id, params)`: the library has no list of views,
as it can't tell which ones the conversation is about. Closed, it takes no
space.

- **Default:** a bar with the view's title; "Open full page" when the view
  also has a page; the button that closes it; below it, the view's panel.
- **Use it** to change the side panel's frame. To add content, add a view.
- **`null`** leaves the side panel out, whatever `views` holds.
- **Width:** starts at `--experts-side-panel-width`. The person drags the
  edge, or focuses it and uses the arrow keys; the width is kept in the
  browser.

**Open full page** is a link to the view's page, `viewHref(id, params)` with
the open params, shown only when that is not `null`. A plain click closes the
side panel and goes to the page inside the app (`openView`): the page
replaces the panel, so the same view never shows twice, and coming back to
the chat finds it closed. A click with a modifier, the middle button, "Open
in new tab" and "Copy link" are the browser's.

**Focus.** Opening the side panel, or showing another view in it, moves
focus to its title, without scrolling. Closing it gives focus back to the
element focused when it opened, if that is still on the page and the person
has not moved focus elsewhere. Below 1100px wide it is a drawer over the
chat, the same way.

**Not in the URL.** Which view is open, and with what params, lives only in
memory: a reload keeps the conversation and its messages, so a message's way
to the view is still there, but the side panel opens closed. A view's page
is the URL to share.

#### Views

A **view** is something of the app's own that the person looks at beside the
conversation, on a page of its own, or both: a project's runs, a chart, a
document. `views` on `<ExpertsApp/>` (or `<ExpertsProvider>`) lists them.

```tsx
import type { ExpertsView, ViewParams } from '@naturali/experts-ui/react';

const RunsPanel = ({ params }: { params: ViewParams }) => {
  const runs = useRuns(params.project, params.status); // your fetch
  if (!runs) return <p>Loading…</p>;
  return <RunsChart runs={runs} />;
};

const runsView: ExpertsView = {
  id: 'runs',
  title: 'Runs',
  icon: <ChartIcon />,
  path: '/projects/:project/runs',
  panel: RunsPanel,
  page: RunsPage,
  parse: ({ project, status }) =>
    project && /^p_[a-z0-9]+$/.test(project)
      ? { project, ...(status === 'failed' ? { status } : {}) }
      : null,
};

<ExpertsApp views={[runsView]} />;
```

| Key     | Is                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------- |
| `id`    | Names the view for `openPanel`, `openView` and `viewHref`                                            |
| `title` | In the side panel's bar, a [view link](#view-links) and the sidebars; translate it yourself          |
| `label` | Optional: names what the view shows with its params, such as a project's name, in the chat's chips   |
| `icon`  | Optional, in a [view link](#view-links) and the sidebars                                             |
| `badge` | Optional: beside the title in the sidebars, such as a count or "Beta"                                |
| `path`  | The page's URL from the site's root, or from the [mount](define-app.md#where-it-is-mounted) in a `defineApp` file; required with `page`. `:name` segments are required params      |
| `panel` | Renders the view in the side panel; gets `{ params }`                                                |
| `page`  | Renders the view as a page of its own; gets `{ params }`                                             |
| `inline` | Optional: renders the view in the chat, where an answer cites its page alone in a paragraph ([inline views](#inline-views)); gets `{ params }` |
| `ownLayout` | Optional: `true` when `page` draws its own `<PageLayout/>` ([detail pages](navigation.md#detail-pages)) |
| `nav`, `sidebar` | Optional: its place in the [sidebars](#sidebars-of-your-own)                                |
| `parse` | Optional: checks the params and returns them, normalized if you like, or `null` to reject them      |

A view has a `panel`, a `page`, an `inline` component or any of them: the side
panel renders `panel`, the page renders `page`, the chat renders `inline`. A view with only a `panel` has no URL
for the Expert to write: open it with `openPanel`.

**Params, not data.** A view's components get only `params`, a
`Record<string, string>`: what names the resource, such as a project's id,
never the resource itself. Each component fetches what it shows from its
source, with the person's token, so it shows what the person may see now.
Params come from a URL or from the Expert's answer: treat them as untrusted
input. Check them in `parse`, and let the source decide what the person may
read.

**The path** is the resource's own URL. In `/projects/:project/runs`,
`project` is required and fills its segment; any other param goes in the
query: `{ project: 'p_1', status: 'failed' }` is
`/projects/p_1/runs?status=failed`. `session`, `playbook`, `case` and
`consent_request` are the library's own and never a view's.

**Checked at startup.** The provider throws an `Error` naming the view when:
a view has no `panel`, `page` or `inline`; it has a `page` without a `path`, or
`ownLayout` without a `page`; two
views share an `id`; a path doesn't start with `/`, has an empty segment
(`//`, a trailing `/`, or `/` alone) or repeats a param; a path's param is
reserved; a path takes one of the library's pages (`paths`), a `:param`
matching any segment; or two paths have the same shape, every `:param` alike
(`/projects/:a/runs` and `/projects/:b/runs`).

**Opening one**, from anything inside the provider, with `useExperts()`:

- `openPanel(id, params?)` shows view `id`'s panel with `params`, after its
  `parse`. It does nothing when the view has no panel or `parse` rejects the
  params. `closePanel()` closes the side panel.
- `viewHref(id, params?)` is the URL of the view's page: path segments filled
  and encoded, the other params in the query sorted by name, after `parse`.
  It is `null` when the view has no page, a required param is missing or
  empty, or `parse` rejects the params.
- `openView(id, params?)` goes to that URL inside the app, without reloading.

The open view is `sidePanel`: `{ viewId, params }`, or `null` when the side
panel is closed. It stays open when the person changes conversation.

#### When a view or a part throws

An error thrown while your code renders, or in an effect, stays where it
happened, and the rest of the app works: the chat, the sidebar and the other
pages.

| What throws                                         | Shows in its place                                                |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| A view's `inline`                                   | The view's chip ([inline views](#inline-views))                   |
| A view's `page` or `panel`                          | "This content could not be shown." and "Try again" (`experts.shell.viewFailed`, `experts.shell.retry`) |
| A component in `components`, or `<Chat/>`'s `MessageContent` | The slot's default part, until the slot leaves the screen |
| An `icon`, a `badge` or a sidebar's `header`        | Nothing                                                           |
| A view's `label`                                    | The view's `title`                                                |
| A view's `parse`                                    | As if it rejected the params: "Page not found"                    |

- **"Try again"** renders the view again. So does going to another view, or to
  the same one with other params.
- **The error is still reported** in the browser's console.
- **Not caught:** an error in an event handler or in a promise, which React
  leaves alone and the page survives. Show those in your view: what failed, with
  a way to try again ([Empty pages](navigation.md#empty-pages)).
- **`redirect()` and `notFound()`** of Next.js keep working in a view.

## Main: the other pages

| Slot            | Page                                            | `null`                        |
| --------------- | ----------------------------------------------- | ----------------------------- |
| `Data`          | The person's data (`/data`)                     | Use `DataLink: null`          |
| `Mcp`           | The "AI assistants" tab of Connections (`/mcp`) | Leaves the tab out            |
| `LinkedAccounts` | The "Accounts" tab of Connections (`/accounts`) | Leaves the tab out           |
| `ConnectedServices` | The "Services" tab of Connections (`/services`) | Leaves the tab out        |
| `CreditsPage`   | The balance and the packages on sale (`/credits`) | Leaves the page out, and the links to it |
| `CreditPackages` | The packages on that page, each with its "Buy" button | Leaves them out     |
| `CreditHistory` | The purchases, refunds, welcome credits and usage on that page | Leaves them out |
| `GroupMembers`  | The members of the active [group](groups.md) (`/group-members`) | Leaves the page out, and the link to it |
| `ApprovalPage`  | How the Expert asks and what waits (`/approvals`), or one request (`/approvals/{id}`) ([Approvals](approvals.md)) | Leaves the page out, and the link to it |
| `ApprovalMode`  | The choice of mode on that page                 | Leaves it out                 |
| `ApprovalCard`  | One request, on that page and in the chat       | Required                      |
| `DeleteAccount` | Confirming the account's deletion (`/delete-account`) | Use `DeleteAccountLink: null` |
| `NotFound`      | A path no page has, with a link back to the chat | Required                      |

A view's page has no slot: it is the view's `page`
([View pages](experts-app.md#view-pages)).

Each takes all of main and has its own header. Replace one to change the
whole page; a part of yours reads `page` from `useExperts()` for where the
person is.

### A page of your own

`<PageLayout/>` lays out a page like these: breadcrumbs, then a header with
an eyebrow, the title, a description and the page's actions, then the content
in one scrolling column of the chat's width. `<PageSection/>` is one part of
it, under a rule, with its own heading. Use them for a page you put in a slot,
so it looks like the rest of the app.

```tsx
'use client';

import {
  PageLayout,
  PageSection,
  useExperts,
} from '@naturali/experts-ui/react';

const Delete = () => {
  const { selectSession } = useExperts();
  return (
    <PageLayout
      breadcrumbs={[
        { label: 'Chat', onSelect: () => selectSession(null) },
        { label: 'Delete account' },
      ]}
      eyebrow="Account"
      title="Delete your account"
      description="Before you go, export what you need."
    >
      <PageSection title="Your exports">…</PageSection>
    </PageLayout>
  );
};

<ExpertsApp components={{ DeleteAccount: Delete }} />;
```

- **Breadcrumbs** name where the page is, from the top; the last step is the
  page itself. A step with `onSelect` moves inside the app (`openData()`,
  `openMcp()`, `selectSession()` from `useExperts()`); one with `href` is a
  link; one with both is a link that `onSelect` follows without reloading, on a
  plain click.
- Leave `title` out while the page loads what names it: the header waits, the
  breadcrumbs and the content show.
- Texts are yours to translate; the breadcrumbs' name for screen readers is
  `experts.shell.breadcrumbs`.

### Tabs

`<PageTabs/>` switches between views of one subject. Give it the `tabs`
(`id` and `label`), the `selected` one and `onSelect`; it draws nothing for
fewer than two tabs, so the bar goes away with a view the Expert doesn't
offer.

Use tabs for views the person switches between in any order and never needs
side by side:

- **On the page**, under the header, for sibling views that each are a page:
  each has its own path, `onSelect` goes there, and the page reads `page` to
  pick the view. "Connections" is one: `/mcp`, `/accounts` and `/services`.
- **In a section**, for variations of the same content with no path of their
  own, kept in state: the steps per AI client in the "AI assistants" tab.
  There they are smaller and flush with the section.

Tabs or items of a sidebar: [Navigation](navigation.md#tabs).

Don't use tabs for steps in order (show them in sequence), for content the
person compares (put it side by side) or for a single view (show it on its
own). Name the panel a tab shows: `idPrefix` and `panelId` tie the panel's
`aria-labelledby` to the tab, or give the panel an `aria-label`.

```tsx
const { page, openMcp, openAccounts } = useExperts();

<PageTabs
  tabs={[
    { id: 'mcp', label: 'AI assistants' },
    { id: 'accounts', label: 'Accounts' },
  ]}
  selected={page.kind === 'accounts' ? 'accounts' : 'mcp'}
  onSelect={(id) => (id === 'accounts' ? openAccounts() : openMcp())}
/>;
```

## Outside the layout

| Slot             | Shows                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| `SignInPage`     | The page of a signed-out person; gets `brand`, the `Brand` part                   |
| `McpConsentPage` | In place of the layout on `?consent_request=`; gets `brand`. `null` leaves it out |

## Your own layout

The same slots are components you place yourself: `<AppShell/>` takes the
sidebar as `left` and main as `children`, and `<ChatPage/>` is the chat page,
taking the chat page's slots as `components`
([Compose your own page](compose.md)).
