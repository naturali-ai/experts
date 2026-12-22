# Components

From `@naturali/experts-ui/react`, with `@naturali/experts-ui/styles.css`.

## `<ExpertsApp/>`

| Prop                                                               | Is                                                               |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `basePath`                                                         | Where the handler is mounted                                     |
| `onSignedIn`, `onSignedOut`                                        |                                                                  |
| `locale`, `initialLocale`, `locales`, `onLocaleChange`, `messages` | [Languages](../guides/languages.md)                              |
| `components`                                                       | Replaces or removes parts ([slots](../guides/layout.md))         |
| `views`                                                            | The app's views ([views](../guides/layout.md#views))             |
| `paths`                                                            | Where each page lives ([paths](../guides/experts-app.md#paths))  |
| `buyCreditsUrl`                                                    | Where a person buys credits ([Credits](../guides/credits.md))    |
| `className`                                                        |                                                                  |

## Standalone

| Component   | Props                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| `<SignIn/>` | `basePath`, `onSignedIn`, `onSignedOut`, `messages`, `errorMessages`, `className` |
| `<Chat/>`   | `basePath`, `messages`, `errorMessages`, `MessageContent`, `buyCreditsUrl`, `className` |

On its own, `<Chat/>` resumes the person's latest open session under a header
of its own; inside `<ExpertsProvider>`, it shows the selected one, and the
header is the page's (`<ChatHeader/>`).

## Parts

Each reads what it needs from `useExperts()`, inside `<ExpertsProvider>`.

| Component                   | Is                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<AppShell/>`               | The sidebar as `left`, main as `children`, and `brand` for the narrow bar                                                                                 |
| `<Brand/>`                  | The product name                                                                                                                                          |
| `<SignInPage/>`             | The brand above the centered `<SignIn/>` card                                                                                                             |
| `<SessionActions/>`         | New conversation and the session search                                                                                                                   |
| `<SessionList/>`            | The person's open sessions                                                                                                                                |
| `<ChatPage/>`               | The chat page; `components` replaces its slots                                                                                                            |
| `<ChatHeader/>`             | The chat page's header                                                                                                                                    |
| `<MessageContent/>` | One message's content: the assistant's Markdown, the person's text; takes `message` and `streaming` |
| `<MessageMarkdown/>` | An answer as Markdown, with [view links](../guides/layout.md#view-links) and [citations](../guides/layout.md#citations); takes `text`, `streaming` and `citations` |
| `<MessageText/>` | An answer without the Markdown parser: `**bold**` in bold and a `<ViewLink/>` for each URL; takes `text` and `streaming` |
| `<ViewLink/>` | One URL: the chip of the view whose page it is, named `label`, else `fallback` (by default the URL as text); takes `url`, `label` and `fallback` |
| `<SessionDetails/>`         | The open session's details                                                                                                                                |
| `<SidePanel/>`              | The side panel: the open view's panel, with a link to its page if it has one, or the list of views with one                                               |
| `<Credits/>`                | The active actor's balance and "Buy credits"; takes `buyUrl` and `messages`; nothing without credits ([Credits](../guides/credits.md))          |
| `<AccountMenu/>`            | The person, the profiles, "Connections", the language, "Delete account" and "Sign out"                                                                  |
| `<LocaleMenu/>`             | The language switch                                                                                                                                       |
| `<ProfileMenu/>`          | The profile switch: select, rename the active one, create; nothing without profiles ([Profiles](../guides/profiles.md))                          |
| `<DatasetVisualization/>`   | One visualization of a dataset version, drawn from the server's answer and with its own controls: `kind` `sample` (`data` with `rows` and `tail`, `settings` `head`, `showTail`, `tail`), `time_series` (`data`, `columns`, `settings` `timeColumn`, `valueColumn`, `interval`, `aggregation`) or `histogram` (`data`, `columns`, `settings` `column`, `bins`, `min`, `max`); `status` `loading`, `ready` or `failed`. The words follow the locale (`experts.dataset.*` in the catalogs); `messages` replaces them. The parent fetches for `settings` and hands back `data`; `onSettingsChange` takes each change, its numbers already within the server's bounds, once typing pauses, and a range only while its minimum isn't above its maximum. With `status` `failed`, `error` says why and `onRetry` adds "Try again"; keep the last `data` to leave it drawn under the failure. While the columns aren't known yet, pass `columns` empty with `status` `loading`: only `ready` says that a column is missing. `onReset` adds a button back to the starting settings. Each chart has its values as a table, and every visualization downloads as CSV. `sampleDefaults`, `timeSeriesDefaults(columns)` and `histogramDefaults(columns)` give the starting settings |
| `<DataLink/>`, `<Data/>`    | "Your data", and the page it opens                                                                                                                        |
| `<ConnectionsLink/>`, `<Connections/>` | "Connections", and the page whose tabs are `<Mcp/>`, `<LinkedAccounts/>` and `<ConnectedServices/>`; `components` replaces or leaves out a tab |
| `<Mcp/>`                    | The "AI assistants" tab: how to connect an AI client, and the clients connected                                                                           |
| `<LinkedAccounts/>`         | The "Accounts" tab: linking, reconnecting and unlinking accounts at other providers                                                                       |
| `<ConnectedServices/>`      | The "Services" tab: connecting and disconnecting the person's account at services                                                                         |
| `<DeleteAccountLink/>`, `<DeleteAccount/>` | "Delete account", and the page confirming it                                                                                               |
| `<ViewPage/>`               | The page of the view the URL names, under its title; nothing on any other page ([view pages](../guides/experts-app.md#view-pages))         |
| `<NotFound/>`               | "Page not found", with a link back to the chat                                                                                            |
| `<McpConsent/>`             | The card where a person allows an AI client, with a checkbox per profile it may reach; `navigate` takes the URL to go to                                |
| `<McpConsentPage/>`         | The brand above `<McpConsent/>`                                                                                                                           |
| `<PageLayout/>`             | A page of main: `breadcrumbs`, `eyebrow`, `title`, `description`, `actions` and `children` ([a page of your own](../guides/layout.md#a-page-of-your-own)) |
| `<PageSection/>`            | A part of a `<PageLayout/>`: `title`, `description` and `children`                                                                                        |
| `<PageTabs/>`               | Tabs between views of one subject: `tabs`, `selected`, `onSelect`; nothing for fewer than two ([tabs](../guides/layout.md#tabs))                          |
| `<Presentation/>`           | A result drawn from its [`presentation`](https://naturali.ai/experts/docs/concepts/presentation)                                                          |
| `<SignedIn>`, `<SignedOut>` | Render their children by the person's state                                                                                                               |

## Catalogs

`EN_MESSAGES` and `PT_BR_MESSAGES` hold every message id and its text
([Languages](../guides/languages.md)).
