# Hooks

From `@naturali/experts-ui/react`. Each reads the [handler](handler-routes.md)
at `basePath`, default `/api/experts`. An error is
`ExpertsError`: `{ status, code, message }`.

## `useExperts()`

Everything `<ExpertsProvider>` holds; throws outside it
(`useOptionalExperts()` answers `null` instead).

| Key                    | Is                                                                        |
| ---------------------- | ------------------------------------------------------------------------- |
| `auth`                 | `useSignIn()`'s value for the person                                      |
| `sessions`             | Their open sessions (`UseSessions`)                                       |
| `sessionId`, `session` | The open session; `null` is a new conversation                            |
| `selectSession(id)`    | Opens a session, or a new conversation with `null`                        |
| `page`                 | `chat`, `data` (`playbookId`, `caseId`), `mcp` or `consent` (`requestId`) |
| `openData(target?)`    | Shows the person's data: one case, or every playbook                      |
| `openMcp()`            | Shows how to connect an AI client                                         |
| `ask(message)`         | Opens a new conversation whose first message the chat sends               |
| `query`, `setQuery`    | The session search                                                        |

`<ExpertsProvider>` takes `basePath`, `sessionId` with `onSelectSession`,
`onSignedIn` and `onSignedOut`.

## `useSignIn(options?)`

| Key                                                   | Is                                        |
| ----------------------------------------------------- | ----------------------------------------- |
| `status`, `actor`, `email`                            | Where the person is in signing in         |
| `methods`                                             | `{ email, providers }` the handler offers |
| `sendCode(email)`, `resendCode()`, `verifyCode(code)` | The email steps                           |
| `continueWith(providerId)`                            | Sends the browser to a provider           |
| `changeEmail()`, `signOut()`                          |                                           |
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

## `useLocale()`

`{ locale, locales, setLocale, switchable }`: `switchable` is `false` when the
app fixes the locale.
