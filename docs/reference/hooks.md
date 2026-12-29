# Hooks

From `@naturali/experts-ui/react`. Each reads the [handler](handler-routes.md)
at `basePath`, default `/api/experts`, through `fetch` when the app gives one
([A handler on another origin](../guides/compose.md#a-handler-on-another-origin)). An error is
`ExpertsError`: `{ status, code, message }`, with `retryAfter`, in seconds,
when the response carries `Retry-After`.

## `useExperts()`

Everything `<ExpertsProvider>` holds; throws outside it
(`useOptionalExperts()` answers `null` instead).

| Key                                     | Is                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `auth`                                  | `useSignIn()`'s value for the person                                                          |
| `sessions`                              | Their open sessions (`UseSessions`)                                                           |
| `sessionId`, `session`                  | The open session; `null` is a new conversation                                                |
| `selectSession(id)`                     | Opens a session, or a new conversation with `null`                                            |
| `page`                                  | `chat`, `data` (`playbookId`, `caseId`), `mcp`, `accounts`, `services`, `credits`, `group-members`, `approvals` (`approvalId`, `null` for all), `delete-account`, `view` (`viewId`, `params`), `not-found` or `consent` (`requestId`), by the URL ([paths](../guides/experts-app.md#paths)) |
| `paths`                                 | Where each page lives: `{ chat, data, mcp, accounts, services, credits, groupMembers, approvals, deleteAccount }`               |
| `openData(target?)`                     | Shows the person's data: one case, or every playbook                                          |
| `openMcp()`                             | Shows how to connect an AI client                                                             |
| `openAccounts()`                        | Shows the accounts the person linked                                                          |
| `openServices()`                        | Shows the services the person connected                                                       |
| `openCredits()`                         | Shows the person's credits and the packages on sale                                           |
| `openGroupMembers()`                    | Shows the members of the group the person acts in                                             |
| `openApprovals(id?)`                    | Shows what waits for the person's approval, or one request                                    |
| `openDeleteAccount()`                   | Shows the page confirming the account's deletion                                              |
| `ask(message)`                          | Opens a new conversation whose first message the chat sends                                   |
| `query`, `setQuery`                     | The session search                                                                            |
| `detailsOpen`, `setDetailsOpen(open)`   | Whether the chat page shows the session's details                                             |
| `views`                                 | The app's views, checked ([views](../guides/layout.md#views))                                 |
| `sidebar`                               | The current page's sidebar, with its `entries` in order ([sidebars](../guides/layout.md#sidebars-of-your-own)) |
| `backToMain()`                          | Goes to the last page with the main sidebar, or to the chat                                   |
| `sidePanel`                             | `{ viewId, params }` while the side panel is open, else `null` |
| `openPanel(id, params?)`, `closePanel()` | Opens the side panel on a view's panel; closes it              |
| `viewHref(id, params?)`                 | The URL of a view's page, or `null`                                                           |
| `openView(id, params?)`                 | Goes to a view's page inside the app                                                          |
| `refreshCredits()`, `creditReads`       | Has every part showing credits read again, and how many times it was called                   |
| `buyCreditsUrl`                         | The app's own `buyCreditsUrl`, or `null`                                                      |
| `say(message)`                          | Sends a message in the open session once no turn is running; without one, `ask`               |
| `turns`, `turnRunning`                  | How many chat turns ended, and whether the Expert is answering in the open session            |
| `turnStarted(id)`, `turnResumed(id)`, `turnEnded(id)` | What the chat calls when a session's turn starts, when it opens on one running, and when the turn ends |
| `answered`, `keepAnswered(key, label)`  | The labels of what the person answered beside the chat since the last turn started, kept through a reload |

`<ExpertsProvider>` takes `basePath`, `fetch`, `sessionId` with `onSelectSession`,
`onSignedIn`, `onSignedOut`, `views` ([views](../guides/layout.md#views)),
`sidebars` ([sidebars](../guides/layout.md#sidebars-of-your-own)),
`paths` ([paths](../guides/experts-app.md#paths)) and `buyCreditsUrl`
([Credits](../guides/credits.md)). With `sessionId`, a
path no page has is `chat`, not `not-found`: your routes render the chat
([Compose your own page](../guides/compose.md)).

## `useSignIn(options?)`

`options`: `basePath`, `fetch`, `onSignedIn` and `onSignedOut`.

| Key                                                   | Is                                        |
| ----------------------------------------------------- | ----------------------------------------- |
| `status`, `actor`, `email`                            | Where the person is in signing in         |
| `methods`                                             | `{ email, providers }` the handler offers |
| `sendCode(email)`, `resendCode()`, `verifyCode(code)` | The email steps                           |
| `continueWith(providerId)`                            | Sends the browser to a provider           |
| `changeEmail()`, `signOut()`                          |                                           |
| `deleteAccount()`                                     | Deletes the account and signs out; `true` once deleted |
| `reload()`                                            | Reads the session again                   |
| `pending`, `error`                                    |                                           |

`status` stays `loading` while the session route answers
`503 SESSION_UNAVAILABLE`: the hook reads it again after `Retry-After` until it
answers, so the form never shows to a person who is still signed in. Any other
failed first read is `signed-out`. Signed in, any `401` from the handler reads
the session again: gone, `status` is `signed-out` and `onSignedOut` runs.

## `useChat(options?)`

`options`: `basePath`, `fetch`, `sessionId` (`null` opens a new one on the first
message; left out, the latest open session), `onSessionOpened`, and three called
with the session's id: `onTurnStarted` when a message's turn starts,
`onTurnResumed` when the chat opens on a session whose turn is still running,
and `onTurnEnded` once for each of those, when the turn ends, answered, failed or
refused, or when the chat stops waiting for its answer.

| Key                                  | Is                                                |
| ------------------------------------ | ------------------------------------------------- |
| `status`, `sessionId`, `messages`    | The conversation                                  |
| `reply`                              | The answer streaming in, `null` when no turn runs |
| `send(message, options?)`, `newConversation()` | `options.approvalId` is the request the message may approve with a "yes" ([Approvals](../guides/approvals.md)) |
| `follow(options?)`, `awaiting`       | Watches for an answer no message asks for, such as the outcome of an action just approved, for about two minutes; `awaiting` is `true` meanwhile with `{ expected: true }` |
| `pending`, `error`                   |                                                   |

When a turn's stream is cut, `reply` keeps the text received and `pending` stays
`true` while the hook reads the stored conversation, at growing intervals and
for at most ten minutes, until it holds the answer. `error` is set only when the
turn ended without one, or the reads ran out. Unmounting or showing another
session stops the reads.

A session opened while its turn runs, such as after a reload, waits the same
way: `pending` is `true` and `reply` is `''` until the stored answer shows.
`send` answers `false` and sends nothing while `pending`.

Each `send` and `newConversation` reaches naturali once, however often the
network repeats its request. After one that failed, doing the same again, before
anything else, retries it: `newConversation()` goes on with the session it may
have opened, and `send` of the same text keeps the message already stored,
follows its turn if one started, and runs a new one if that turn failed. Once a
send succeeds, the same text is a new message.

## Data

| Hook                              | Answers                                                         |
| --------------------------------- | --------------------------------------------------------------- |
| `usePlaybooks()`                  | `{ status, playbooks, error }`, the entry playbook first        |
| `useCases(playbookId)`            | `{ status, cases, hasMore, loadMore, pending, error }`          |
| `useCase({ playbookId, caseId })` | `{ status, case, write, confirm, resume, refresh, pending, error, actionError }`; `null` reads none |
| `useSessionCase()`                | What `useCase` answers for the case the open conversation is working on, and its `playbook` |
| `useOpenCase()`                   | `{ open({ playbookId, subject? }), pending, error }`            |

`useCase` reads the case again while a node is working, is about to run or waits
for its decision to open, every 2 seconds in the first minute and every 10 after
it, so a result shows once it is ready. While the case is stopped for lack of
credits it reads every 10. A `stale` execute node with no `missing` input runs
again: the case is read again until it does, at most 5 times in a row while
nothing else works. It is also read once each time a chat turn ends, so what the
Expert wrote shows with no read of the app's own.
Each time an execute node starts or ends, the credits are read again in every part
that shows them.
`write(inputs)` writes any manual answer of a collect node, objects and lists
included, on the revisions read, and a conflict reads the case again;
`confirm({ nodeId, decision, reason? })` approves or rejects a decision node.
Both answer `null` once done, or the error.

`case.paused` tells a case that waits from one that works:

| `case.paused` | The case                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `null`        | Is not paused                                                                                   |
| `'credits'`   | Stopped because the person's account cannot pay an agent of it                                  |
| `'other'`     | Is paused, or its project is, for any other reason                                              |

`resume()` continues a case stopped for lack of credits, and leaves any other
pause as it is. It answers `null` once done, also when another tab continued the
case first, or the error. When the person still cannot pay, the case stops
again and `case.paused` says so:

```tsx
const { case: open, resume, pending } = useCase({ playbookId, caseId });

return open?.paused === 'credits' ? (
  <button disabled={pending} onClick={() => void resume()}>
    Continue
  </button>
) : null;
```

`useSessionCase()` tells the app which playbook the Expert is working on. It is
read again every 3 seconds while the Expert answers and once it ends; `case`
and `playbook` are `null` while the conversation has none:

```tsx
const { playbook, case: open } = useSessionCase();
```

It also answers what a screen for the case needs:

| Key               | Is                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| `cases`           | The conversation's cases, each `{ id, playbook, subject }`, in the order they were opened            |
| `expertCase`      | The one the Expert is working on, in the same shape                                                  |
| `select(caseId)`  | Shows another of `cases` until the Expert moves; the Expert's own follows it again                   |
| `hold(answering)` | While `true`, the Expert moving on leaves the case shown, and only `expertCase` changes              |

`select` and `hold` change only the call they come from: another
`useSessionCase()` of the app still follows the Expert.

## MCP

| Hook              | Answers                                                                            |
| ----------------- | ---------------------------------------------------------------------------------- |
| `useMcp()`        | `{ status, mcp, disconnect(clientId), disconnecting, error }`                      |
| `useMcpConsent()` | `{ status, consent, approve(profileIds? \| 'all'), deny(), answering, error }` for `?consent_request=` |

## Linked accounts

| Hook                     | Answers                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| `useLinkedAccounts()`    | `{ status, providers, link(id), linking, requestCode(id, { bringCases }), requestingCode, code, closeCode(), chatLinked, unlink(id), unlinking, actionError, error }` |
| `useAccountLinkResult()` | `{ linked }`, `{ error }` or `null`: the last link's outcome, read once and taken off the URL |

`providers` is empty when the handler offers none. `link` sends the browser to
the provider, which returns it to the page it started on; on a provider with
`missing_scopes`, it reconnects the linked account.

`link` is for a provider whose `method` is `oauth`, `requestCode` for one whose
`method` is `chat`; `bringCases`, `true` unless set, moves the chat's cases to
the person's account, and `false` deletes them. `code` is
`{ providerId, code, url, expired }`: show `url` as a link, or `code` where
`url` is `null`. While it is open the hook reads the list again until the chat
is linked, which clears `code` and names the provider in `chatLinked`.
`closeCode()` stops looking; it does not end the code.

## Connected services

| Hook                        | Answers                                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `useConnectedServices()`    | `{ status, services, connect(id), connecting, disconnect(id), disconnecting, actionError, error }`       |
| `useServiceConnectResult()` | `{ connected }`, `{ error }` or `null`: the last connection's outcome, read once and taken off the URL |

`services` is empty when the handler offers none. `connect` sends the browser
to the service, which returns it to the page it started on.

## Tools

| Hook                    | Answers                               |
| ----------------------- | ------------------------------------- |
| `useTool<Output>(name)` | `{ call(input?), calling, output, error }` |

`name` is the tool's in the handler's `tools`. `call` runs it for the signed-in
person and answers `{ ok: true, output }` or `{ ok: false, error }`. `calling`
and `error` are the latest call's; `output` is the last one that worked, kept
while another runs. Calls still running are given up when the screen goes away
or the active actor changes ([Tools from a screen](../guides/tools.md)).
`Output` is not checked.

## Approvals

| Hook                | Answers                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `useApprovals()`    | `{ status, enabled, approvals, refresh(), approve(id), reject(id, reason?), answering, actionError, error }`   |
| `useApproval(id)`   | `{ status, approval, approve(id), reject(id, reason?), answering, actionError, error }`: one request, whatever its status; `null` when the person has none with that id |
| `useApprovalMode()` | `{ status, enabled, mode, modes, select(mode), pending, actionError, error }`                                 |

`enabled` is `false` when the handler has no `approvals`. An `ApprovalView` is
that of [the routes](handler-routes.md#approvals). `useApprovals()` reads the
list again after each chat turn; a request answered through it stays, with its
new status, until then. When an answer comes too late, the request is read again
and shows how it ended ([Approvals](../guides/approvals.md)).

## Profiles

| Hook              | Answers                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| `useProfiles()` | `{ status, enabled, profiles, active, max, create(name), rename(id, name), select(id), pending, actionError, error }` |

`enabled` is `false` when the handler serves no profiles. `select` makes the
session act for another profile, then reads it again: every hook keyed on
`auth.actor.id` reads that profile's data, and an open session or case of
the previous one is closed. `create` answers the new profile without
selecting it ([Profiles](../guides/profiles.md)).

## Groups

| Hook | Answers |
| ---- | ------- |
| `useGroups()` | `{ status, enabled, groups, active, select(id \| null), pending, error, selectError }` |
| `useGroupMembers()` | `{ status, group, role, members, hasMore, loadMore(), add({ email, role }), setRole(actorId, role), remove(actorId), leave(), pending, error, actionError }` |

`enabled` is `false` when the handler serves no groups. `select` acts in a group,
or in none with `null`, and closes the open session or case. The active group is
also `auth.actor.group`; it is absent when the person acts on their own, so key
what depends on it by both ids.

`useGroupMembers()` reads the active group's; `group` is `null` without one.
`add` answers `{ notified }`, or `null` when it failed. `actionError` is
`{ action, error }`, `action` being `add`, `role`, `remove` or `leave`
([Groups](../guides/groups.md)).

## Credits

| Hook           | Answers                                          |
| -------------- | ------------------------------------------------ |
| `useCredits()` | `{ status, enabled, credits, refresh(), error }` |
| `useCreditPackages()` | `{ status, enabled, packages, mayBuy, refresh(), error }` |
| `useCreditCheckout()` | `{ open(creditPackageId), opening, error }` |
| `useCheckoutReturn()` | `{ status, credits, checkAgain() }` |
| `useCreditHistory()` | `{ status, enabled, rows, hasMore, loadMore(), pending, error }` |

`enabled` is `false` when the Expert names no credits ledger. `credits` is
`{ balance, min_balance, frozen }`, or `null` when the actor reaches no
account. It reads again after each chat turn (`turns`) and profile or group switch
([Credits](../guides/credits.md)).

`packages` are what the project sells, each
`{ id, name, credits, price, currency }`. `open` sends the browser to the
payment page of one; `opening` is the package whose page is opening, and `error`
why the last did not open.

`useCheckoutReturn()` follows the checkout named by the URL's `?checkout=`.
`status` is `none`, `confirming`, `paid` (with the `credits` added), `pending`
or `late`, when it stopped asking until `checkAgain()`
([Back from the payment](../guides/credits.md#back-from-the-payment)).

`rows` are newest first, each
`{ id, kind, amount, package_name, created_at, partial }`. `kind` is
`purchase`, `refund`, `welcome`, `usage` or `other`, and `amount` a decimal
string, negative when it left the account. Usage is one row per day; `partial`
is `true` while older usage of that day is still to load.

`useCredits().refresh()` reads the credits again in every part that shows them.

## `useToast()`

A function that says for a few seconds that something is done:
`toast({ message, action? })`, `action` being `{ label, onSelect }`. It stays 5
seconds, 10 with an action, and while the pointer or the focus is on it; the
last three show. It throws outside `<ExpertsApp/>` and `<ToastProvider>`
([a toast](../guides/navigation.md#a-toast)).

## `useLocale()`

`{ locale, locales, setLocale, switchable }`: `switchable` is `false` when the
app fixes the locale.
