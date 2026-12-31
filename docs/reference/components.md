# Components

From `@naturali/experts-ui/react`, with `@naturali/experts-ui/styles.css`. See
them work in the [Storybook](https://naturali.ai/experts/storybook/).

## `<ExpertsApp/>`

| Prop                                                               | Is                                                               |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `app`                                                              | An app made with [`defineApp`](#defineapp)                       |
| `mount`                                                            | Where the views of `app` start; default `/` ([mount](../guides/define-app.md#where-it-is-mounted)) |
| `basePath`                                                         | Where the handler is mounted                                     |
| `fetch`                                                            | Sends the calls in place of the global `fetch` ([another origin](../guides/compose.md#a-handler-on-another-origin)) |
| `onSignedIn`, `onSignedOut`                                        |                                                                  |
| `locale`, `initialLocale`, `locales`, `onLocaleChange`, `messages` | [Languages](../guides/languages.md)                              |
| `components`                                                       | Replaces or removes parts ([slots](../guides/layout.md))         |
| `views`                                                            | The app's views ([views](../guides/layout.md#views))             |
| `sidebars`                                                         | The app's sidebars ([sidebars](../guides/layout.md#sidebars-of-your-own)) |
| `paths`                                                            | Where each page lives ([paths](../guides/experts-app.md#paths))  |
| `buyCreditsUrl`                                                    | Where a person buys credits; default the Credits page when packages are on sale ([Credits](../guides/credits.md#where-buy-credits-goes)) |
| `className`                                                        |                                                                  |

## `defineApp`

`defineApp(app)` checks the type of an app, an `ExpertsAppDefinition`, and
answers it as is, for `<ExpertsApp app/>`
([Your app in one file](../guides/define-app.md)). It takes `views`,
`sidebars`, `components`, `messages`, `className`, `onSignedIn`, `onSignedOut`
and `buyCreditsUrl`; the other props of `<ExpertsApp/>` are type errors.

## Standalone

| Component   | Props                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| `<SignIn/>` | `basePath`, `fetch`, `onSignedIn`, `onSignedOut`, `messages`, `errorMessages`, `className` |
| `<Chat/>`   | `basePath`, `fetch`, `messages`, `errorMessages`, `MessageContent`, `buyCreditsUrl`, `className` |

On its own, `<Chat/>` resumes the person's latest open session under a header
of its own; inside `<ExpertsProvider>`, it shows the selected one, and the
header is the page's (`<ChatHeader/>`).

## Parts

Each reads what it needs from `useExperts()`, inside `<ExpertsProvider>`.

| Component                   | Is                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<AppShell/>`               | The sidebar as `left`, main as `children`, and `brand` for the narrow bar                                                                                 |
| `<Sidebar/>`                | The current page's sidebar: `children` on `main`, one of `sidebars` otherwise; `footer` at the bottom of every one |
| `<SidebarNav/>`             | The links to the views placed in the current page's sidebar                                                                                               |
| `<Brand/>`                  | The product name                                                                                                                                          |
| `<SignInPage/>`             | The brand above the centered `<SignIn/>` card                                                                                                             |
| `<SessionActions/>`         | New conversation and the session search                                                                                                                   |
| `<SessionList/>`            | The person's open sessions                                                                                                                                |
| `<ChatPage/>`               | The chat page; `components` replaces its slots                                                                                                            |
| `<ChatHeader/>`             | The chat page's header                                                                                                                                    |
| `<MessageContent/>` | One message's content: the assistant's Markdown, the person's text; takes `message` and `streaming` |
| `<MessageMarkdown/>` | An answer as Markdown, with [view links](../guides/layout.md#view-links), [inline views](../guides/layout.md#inline-views) in their frame (`.experts-inline-frame`, with "View details" for a view with a `panel`) and [citations](../guides/layout.md#citations); takes `text`, `streaming` and `citations` |
| `<MessageText/>` | An answer without the Markdown parser: `**bold**` in bold and a `<ViewLink/>` for each URL; takes `text` and `streaming` |
| `<ViewLink/>` | One URL: the chip of the view whose page it is, named `label`, else `fallback` (by default the URL as text); in `<Chat/>`, a chip of a view the conversation already shows inline scrolls to it; takes `url`, `label` and `fallback` |
| `<SessionDetails/>`         | What the open session is about: `<SessionCase/>`, then its facts; takes `children`                                                                        |
| `<SessionCase/>` | [The case beside the chat](../guides/layout.md#the-case-beside-the-chat); takes `read`, from `useSessionCase()`, and `messages` |
| `<SidePanel/>`              | The side panel: the open view's panel, with a link to its page if it has one; a panel that throws shows a message with "Try again"                                               |
| `<Credits/>`                | The active actor's balance and "Buy credits"; takes `buyUrl` and `messages`; nothing without credits ([Credits](../guides/credits.md))          |
| `<CreditsPage/>`            | The Credits page: the balance, then `<CreditPackages/>` and `<CreditHistory/>`; takes `components` and `messages` |
| `<CreditPackages/>`         | The packages of credits on sale, each with a "Buy" button that opens its checkout; takes `messages` |
| `<CreditHistory/>`          | The person's purchases, refunds, welcome credits and usage per day; takes `messages` |
| `<AccountMenu/>`            | The person, the profiles, "Connections", "Approvals", the language, "Delete account" and "Sign out"                                                                  |
| `<LocaleMenu/>`             | The language switch                                                                                                                                       |
| `<ProfileMenu/>`          | The profile switch: select, rename the active one, create; nothing without profiles ([Profiles](../guides/profiles.md))                          |
| `<GroupMenu/>`            | The group switch and the link to its members (`members={false}` leaves the link out); nothing for a person in no group ([Groups](../guides/groups.md)) |
| `<GroupMembers/>`         | The members of the active group, which an admin adds, changes and removes ([Groups](../guides/groups.md#the-members-page)) |
| `<DataLink/>`, `<Data/>`    | "Your data", and the page it opens                                                                                                                        |
| `<ConnectionsLink/>`, `<Connections/>` | "Connections", and the page whose tabs are `<Mcp/>`, `<LinkedAccounts/>` and `<ConnectedServices/>`; `components` replaces or leaves out a tab |
| `<ApprovalCard/>`           | One action the Expert wants to run, with "Approve" and "Reject"; takes `approval`, `answers` (what `useApprovals()` or `useApproval()` answers), `onAnswered(decision)` and `messages` ([Approvals](../guides/approvals.md)) |
| `<ApprovalMode/>`           | The choice of how the Expert asks; nothing when one mode is allowed; takes `messages` |
| `<ApprovalPage/>`           | The request the URL or `approvalId` names, or `<ApprovalMode/>` and every request that waits; takes `components` and `messages` |
| `<ApprovalsLink/>`          | "Approvals", which opens the page; nothing without `approvals` in the handler |
| `<Mcp/>`                    | The "AI assistants" tab: how to connect an AI client, and the clients connected                                                                           |
| `<LinkedAccounts/>`         | The "Accounts" tab: linking and unlinking accounts, by OAuth or by a code sent from the chat                                                             |
| `<ConnectedServices/>`      | The "Services" tab: connecting and disconnecting the person's account at services                                                                         |
| `<DeleteAccountLink/>`, `<DeleteAccount/>` | "Delete account", and the page confirming it                                                                                               |
| `<ViewPage/>`               | The page of the view the URL names, under its title or in its `ownLayout`; nothing on any other page ([view pages](../guides/experts-app.md#view-pages)). A page that throws shows a message with "Try again" ([errors](../guides/layout.md#when-a-view-or-a-part-throws))         |
| `<NotFound/>`               | "Page not found", with a link back to the chat                                                                                            |
| `<McpConsent/>`             | The card where a person allows an AI client, with a checkbox per profile it may reach; `navigate` takes the URL to go to                                |
| `<McpConsentPage/>`         | The brand above `<McpConsent/>`                                                                                                                           |
| `<PageLayout/>`             | A page of main: `breadcrumbs`, `eyebrow`, `title`, `description`, `actions` and `children` ([a page of your own](../guides/layout.md#a-page-of-your-own)) |
| `<PageSection/>`            | A part of a `<PageLayout/>`: `title`, `description` and `children`                                                                                        |
| `<PageTabs/>`               | Tabs between views of one subject: `tabs`, `selected`, `onSelect`; nothing for fewer than two ([tabs](../guides/layout.md#tabs))                          |
| `<EmptyState/>`             | In place of content there is none of yet: `title`, `description`, `icon` and `action` ([empty pages](../guides/navigation.md#empty-pages)) |
| `<ResourceList/>`           | Things of one kind, one per row: `status`, `error`, `onRetry`, `empty`, `more`, `label`, `messages` and `children` ([lists](../guides/navigation.md#lists)) |
| `<ResourceRow/>`            | A row of it: `title`, `status`, `description` and `actions` |
| `<PageLink/>`               | A link to the page of the view `view` names, with `params`; a plain click goes there inside the app, and a view with no page for them leaves only `children` |
| `<Facts/>`                  | What is known of one thing: `facts`, each `{ id, label, value }` ([detail pages](../guides/navigation.md#detail-pages)) |
| `<StatusBadge/>`            | The state a thing is in: `children`, and `tone`, one of `neutral` (the default), `success`, `warning` and `danger` |
| `<TextField/>`              | A text field: `label`, `hint`, `error` and the props of an `<input>` ([a form](../guides/navigation.md#a-form)) |
| `<CopyField/>`              | A value to copy: `label`, `value`, `hint`, `multiline`, and `copy` and `copied`, the button's texts ([a value to copy](../guides/navigation.md#a-value-to-copy)) |
| `<Modal/>`                  | A short task over the page: `open`, `onClose`, `title`, `description`, `actions` and `children` ([a modal](../guides/navigation.md#a-modal)) |
| `<ActionMenu/>`             | A "⋯" button with the actions on one thing: `label` and `items`, each `{ id, label, icon?, onSelect, danger?, disabled? }` ([an action menu](../guides/navigation.md#an-action-menu)) |
| `<ToastProvider/>`          | Shows what [`useToast()`](hooks.md#usetoast) is given; `<ExpertsApp/>` has one                                                                         |
| `<Presentation/>`           | A result drawn from its [`presentation`](https://naturali.ai/experts/docs/concepts/presentation)                                                          |
| `<SignedIn>`, `<SignedOut>` | Render their children by the person's state                                                                                                               |

## Catalogs

`EN_MESSAGES` and `PT_BR_MESSAGES` hold every message id and its text
([Languages](../guides/languages.md)).
