# Hooks

From `@naturali/experts-ui/react`. Each reads the [handler](handler-routes.md)
at `basePath`, default `/api/experts`. An error is
`ExpertsError`: `{ status, code, message }`.

## `useExperts()`

Everything `<ExpertsProvider>` holds; throws outside it
(`useOptionalExperts()` answers `null` instead).

| Key                                     | Is                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `auth`                                  | `useSignIn()`'s value for the person                                                          |
| `sessions`                              | Their open sessions (`UseSessions`)                                                           |
| `sessionId`, `session`                  | The open session; `null` is a new conversation                                                |
| `selectSession(id)`                     | Opens a session, or a new conversation with `null`                                            |
| `page`                                  | `chat`, `data` (`playbookId`, `caseId`), `mcp`, `accounts`, `services`, `delete-account` or `consent` (`requestId`), by the URL's path |
| `paths`                                 | Where each page lives: `{ chat, data, mcp, accounts, services, deleteAccount }`               |
| `openData(target?)`                     | Shows the person's data: one case, or every playbook                                          |
| `openMcp()`                             | Shows how to connect an AI client                                                             |
| `openAccounts()`                        | Shows the accounts the person linked                                                          |
| `openServices()`                        | Shows the services the person connected                                                       |
| `openDeleteAccount()`                   | Shows the page confirming the account's deletion                                              |
| `ask(message)`                          | Opens a new conversation whose first message the chat sends                                   |
| `query`, `setQuery`                     | The session search                                                                            |
| `detailsOpen`, `setDetailsOpen(open)`   | Whether the chat page shows the session's details                                             |
| `panels`                                | The panels the side panel can show                                                            |
| `sidePanel`                             | `{ panelId, data }` while the side panel is open (`panelId` `null` for the list), else `null` |
| `openPanel(id?, data?)`, `closePanel()` | Opens the side panel on a panel, or on the list without `id`; closes it                       |

`<ExpertsProvider>` takes `basePath`, `sessionId` with `onSelectSession`,
`onSignedIn`, `onSignedOut`, `panels` ([panels](../guides/layout.md#panels))
and `paths` ([paths](../guides/experts-app.md#paths)).

## `useSignIn(options?)`

| Key                                                   | Is                                        |
| ----------------------------------------------------- | ----------------------------------------- |
| `status`, `actor`, `email`                            | Where the person is in signing in         |
| `methods`                                             | `{ email, providers }` the handler offers |
| `sendCode(email)`, `resendCode()`, `verifyCode(code)` | The email steps                           |
| `continueWith(providerId)`                            | Sends the browser to a provider           |
| `changeEmail()`, `signOut()`                          |                                           |
| `deleteAccount()`                                     | Deletes the account and signs out; `true` once deleted |
| `pending`, `error`                                    |                                           |

## `useChat(options?)`

`options`: `basePath`, `sessionId` (`null` opens a new one on the first
message; left out, the latest open session) and `onSessionOpened`.

| Key                                  | Is                                                |
| ------------------------------------ | ------------------------------------------------- |
| `status`, `sessionId`, `messages`    | The conversation                                  |
| `reply`                              | The answer streaming in, `null` when no turn runs |
| `send(message)`, `newConversation()` |                                                   |
| `pending`, `error`                   |                                                   |

## Data

| Hook                              | Answers                                                         |
| --------------------------------- | --------------------------------------------------------------- |
| `usePlaybooks()`                  | `{ status, playbooks, error }`, the entry playbook first        |
| `useCases(playbookId)`            | `{ status, cases, hasMore, loadMore, pending, error }`          |
| `useCase({ playbookId, caseId })` | `{ status, case, write, confirm, pending, error, actionError }` |
| `useOpenCase()`                   | `{ open({ playbookId, subject? }), pending, error }`            |

`useCase` reads the case again while a node is working, so a result shows once
it is ready. `write(inputs)` writes on the revisions read, and a conflict reads
the case again; `confirm({ nodeId, decision, reason? })` approves or rejects a
decision node. Both answer `null` once done, or the error.

## MCP

| Hook              | Answers                                                                            |
| ----------------- | ---------------------------------------------------------------------------------- |
| `useMcp()`        | `{ status, mcp, disconnect(clientId), disconnecting, error }`                      |
| `useMcpConsent()` | `{ status, consent, approve(), deny(), answering, error }` for `?consent_request=` |

## Linked accounts

| Hook                     | Answers                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `useLinkedAccounts()`    | `{ status, providers, link(id), linking, unlink(id), unlinking, actionError, error }`         |
| `useAccountLinkResult()` | `{ linked }`, `{ error }` or `null`: the last link's outcome, read once and taken off the URL |

`providers` is empty when the handler offers none. `link` sends the browser to
the provider, which returns it to the page it started on.

## Connected services

| Hook                        | Answers                                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `useConnectedServices()`    | `{ status, services, connect(id), connecting, disconnect(id), disconnecting, actionError, error }`       |
| `useServiceConnectResult()` | `{ connected }`, `{ error }` or `null`: the last connection's outcome, read once and taken off the URL |

`services` is empty when the handler offers none. `connect` sends the browser
to the service, which returns it to the page it started on.

## `useLocale()`

`{ locale, locales, setLocale, switchable }`: `switchable` is `false` when the
app fixes the locale.
