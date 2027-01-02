# Handler routes

Every route `createExpertsHandler` serves, under its `basePath` (default
`/api/experts`). Every `POST` and `PATCH` takes `application/json`; any other body is
`415 UNSUPPORTED_MEDIA_TYPE`, and a body past 256 KiB is `413 PAYLOAD_TOO_LARGE`,
read no further. An error is `{ error: { code, message } }`; a refusal of naturali
the handler passes on keeps naturali's `Retry-After`, such as on a `429`.

A route that reads the session answers `503 SESSION_UNAVAILABLE` with
`Retry-After` when naturali did not answer the refresh of an expired access
token; the person stays signed in ([Sign-in](../guides/sign-in.md)). One that
calls naturali as the person answers `401 UNAUTHENTICATED` and clears the
cookie when naturali refuses the person's access token and its refresh.

The names and attributes of the cookies are in [Cookies](../guides/handler.md#cookies).

## Sign-in

| Route                              | Does                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `POST /sign-in/code`               | Emails a code to `{ email }`                                                                 |
| `POST /sign-in/verify`             | Redeems `{ email, code }`, sets the session cookie                                           |
| `GET /sign-in/oauth/{id}?next=`    | Sends the browser to the provider through naturali                                           |
| `GET /sign-in/oauth/{id}/callback` | naturali's return: opens the session and goes back to `next`                                 |
| `POST /sign-out`                   | Clears the session cookie                                                                    |
| `POST /account/delete`             | Deletes the person's account and clears the session cookie ([Deleting an account](../guides/handler.md#deleting-an-account)) |
| `GET /session`                     | `{ actor: { id, email, name?, group? } }` or `{ actor: null }`, with `sign_in: { email, providers }` |

`next` is a same-site path, default `/`. With `signIn.email: false` the email
routes are `404`.

The email routes pass on the refusals a person can act on with naturali's
status and code: `INVALID_TOKEN`, `EXPIRED_TOKEN`, `TOO_MANY_ATTEMPTS`,
`ACTOR_SIGN_IN_CODE_ADDRESS_LIMIT`, `QUOTA_EXCEEDED`,
`ACTOR_ISSUER_NOT_CONFIGURED`, and `VALIDATION_FAILED` on `email` or `code`.
Any other refusal, such as the project's daily code limit or an undelivered
code, is `502 SIGN_IN_UNAVAILABLE` and is logged on the server. An address
[`signIn.allowedEmails`](../guides/sign-in.md#who-may-sign-in) does not list is
`403 EMAIL_NOT_ALLOWED`.

## Chat

Each called as the signed-in person.

| Route                               | Does                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /chat/session`                 | The person's latest open session with the agent, or `null`                                   |
| `GET /chat/sessions`                | Their open sessions, newest first: `{ sessions, next_cursor }`; `?cursor=` for the next page |
| `POST /chat/sessions`               | Opens a session, from an optional `{ name, idempotency_key }`: `{ session }`             |
| `GET /chat/sessions/{id}/messages`  | The history: `{ messages: [{ id, role, content, citations? }], generating }` |
| `POST /chat/sessions/{id}/messages` | Posts `{ message, idempotency_key?, turn_idempotency_key? }` and streams the answer (`text/event-stream`) |
| `GET /chat/sessions/{id}/case`      | The case the Expert is working on: `{ case: { playbook_id, case_id } }`, or `null`  |
| `GET /chat/sessions/{id}/cases`     | The cases changed since the conversation started, and the current one: `{ cases }`  |

A session is `{ id, name, status, created_at, last_activity_at }`; a name is
kept on one line and cut at 80 characters. The stream sends `text` events
(`{ text }`, each step's text as it ends), then `done` (`{ status }`) or
`error` (`{ error: { code, message } }`).

The keys make a repeated request safe, and are 1 to 255 visible ASCII
characters each; any other is `400 VALIDATION_FAILED`. The chat sends them;
a request without one is never taken for a repeat.

| Key                                        | A repeat answers                                        |
| ------------------------------------------ | ------------------------------------------------------- |
| `idempotency_key` of `POST /chat/sessions` | The session it opened                                   |
| `idempotency_key` of a message             | The message it stored, and the turn it started unless `turn_idempotency_key` is sent |
| `turn_idempotency_key`                     | The turn it started, running, answered or failed; another key with the same `idempotency_key` runs a new turn on the same message |

A key sent again with another name or message is `409 IDEMPOTENCY_KEY_REUSED`.
naturali keeps the keys:
[sessions](https://naturali.ai/docs/modules/sessions#starting-a-turn-at-most-once).

A turn goes on when its stream is cut. `generating` says one is running: it
turns `false` once the answer is stored in `messages`, or the turn ended without
one. Cut from naturali, the stream ends with `error` `STREAM_INTERRUPTED`, or
with `done` and `status: "running"`.

The case is the session's `playbook_case_id`.

`citations`, on an answer that quotes its sources, lists
`{ start, end, quote, source_name, page, page_end }`: `start` and `end` are
code points into `content`. `source_name` is the document's title or file
name, read with the project key; `null` when the key may not read it
(`documents:GetDocument`, `files:GetFile`).

## Data

The person's cases in the Expert's playbooks. Definitions are read with the
project key, cases with the person's token. Why a case is paused, and its
resume, take the project key, held to the person's actor. A playbook that is
not the Expert's, or a case of another playbook, is `404`.

| Route                                                                    | Does                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `GET /data/playbooks`                                                    | The Expert's playbooks, entry first: `{ playbooks }`                              |
| `GET /data/playbooks/{id}/cases`                                         | The person's cases in one, newest first: `{ cases, next_cursor }`                 |
| `GET /data/playbooks/{id}/cases/{case_id}`                               | One case laid out by its playbook version: `{ case }`                             |
| `POST /data/playbooks/{id}/cases`                                        | Opens the person's case on `{ subject }`: `{ case }`, `201` new or `200` existing |
| `POST /data/playbooks/{id}/cases/{case_id}/inputs`                       | Writes `{ inputs: [{ node_id, name, value, expected_revision }] }`: `{ case }`    |
| `POST /data/playbooks/{id}/cases/{case_id}/nodes/{node_id}/confirmation` | Answers a decision node: `{ decision, reason?, decision_id }`: `{ case }`         |
| `POST /data/playbooks/{id}/cases/{case_id}/resume`                       | Continues a case stopped for lack of credits; any other is left as it is: `{ case }` |

- A playbook is `{ id, name, description, entry, per_actor, subject }`. A
  `per_actor` playbook takes no subject: its case is the person's.
- A case's `nodes` follow its version, each `{ id, title, kind, state, final,
missing, fields, output, presentation, upstream, decision_id,
decision_expired }`.
- A case's `paused` is `null`, `credits` when it stopped because the person's
  account cannot pay, or `other` for any other pause of it or its project. It is
  also `other` when the project key may not read the case's runs.
- A field is `{ name, value, revision, title, description, type, format,
options, minimum, maximum, pattern, required, manual, editable }`. `required`
  says the case needs the answer; `manual`, that it is asked of the person, not
  read from another node or the case; `editable`, that the page draws an editor
  for it.
- The inputs route writes the manual inputs of collect nodes, `editable` or
  not, and nothing else. naturali checks each value by its schema.

| Error                                | When                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| `409 PLAYBOOK_INPUT_CONFLICT`        | An answer changed since it was read; nothing is written                                   |
| `409 DECISION_NOT_PENDING`           | `decision_id` is not the node's pending decision                                          |
| `409 DECISION_EXPIRED`               | The decision expired unanswered                                                           |
| `409 PROJECT_PAUSED`                 | The project is paused, so the case does not resume                                        |
| `502 EXPERT_UNAVAILABLE`             | The project key could not read the case's runs or resume it                               |
| `400 PLAYBOOK_CASE_UPSTREAM_INVALID` | The playbook reads another playbook's case the person lacks, named in `error.playbook_id` |

## MCP

For an Expert declared with `mcp` ([Connect an AI](https://naturali.ai/experts/docs/connect-an-ai)).
When a client names an actor the session does not hold, the handler reads the
session's actor with the person's own token; a person whose actor was joined
into another is answered `401 UNAUTHENTICATED` and signs in again.

| Route                               | Does                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------- |
| `GET /mcp`                          | `{ mcp: { url, title, actions, tools, clients } }`, or `{ mcp: null }` |
| `POST /mcp/clients/{id}/disconnect` | Disconnects one of the person's clients                                |
| `GET /mcp/consent/{id}`             | `{ consent: { id, client_name, redirect_host, actions, tools, all_profiles, expires_at } }` |
| `POST /mcp/consent/{id}/approve`    | Connects the client as the person, with `{ profile_ids }` to each of those profiles: `{ redirect_url }`; `{ all_profiles: true }` is `400` |
| `POST /mcp/consent/{id}/deny`       | Refuses the client: `{ redirect_url }`                                 |

`actions` are the session operations the Expert's `mcp` serves; `tools`, each
`{ name, description }`, the project's tools its server serves beside them
(the Expert's `mcp.tools`), `[]` for none. The consent reads the server too, so
the person sees all a client may call: a server that cannot be read is `502`.
`all_profiles` is `false`: the person names each profile
([Profiles](../guides/profiles.md#the-model)). A client is `{ id, name, connected_at, last_used_at }`; another person's is
`404`. A consent request expired, answered or not the Expert's is
`404 CONSENT_NOT_FOUND`.

## Linked accounts

With `accounts` ([Linked accounts](../guides/linked-accounts.md)); `404`
without.

| Route                                    | Does                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /accounts`                          | `{ accounts: [{ id, name, method, contact, accounts: [{ account_id, name, linked_at }], missing_scopes }] }` |
| `POST /accounts/{provider}/link`         | `{ next }`: sets the flow cookie and answers `{ authorize_url }`                      |
| `GET /accounts/{provider}/link/callback` | naturali's return: binds the addresses, back to `next` with the outcome               |
| `POST /accounts/{provider}/code`         | `{ language?, bring_cases? }`: answers `201 { code, url, expires_in }`, the code that links the chat it is sent from |
| `POST /accounts/{provider}/unlink`       | Releases the addresses and unlinks the person's accounts at the provider              |

`missing_scopes` names the scopes the provider's OAuth client requests that
the person's connection was not granted; `POST /accounts/{provider}/link` on a
linked account reconnects it.

`method` is `oauth` or `chat`, and says which of `link` and `code` serves the
account; the other is `404`. For a linked chat, `account_id` is the person's id
on the channel, `name` what they are called there and `linked_at` `null`; for
an account linked by OAuth, `name` is `null`. `contact` is the handler's own.

`language` is a tag such as `pt-BR`, the language the chat asks in, else
`400 VALIDATION_FAILED`. `bring_cases` says whether the chat's cases move to
the person's account, as naturali does when it is absent; `false` deletes them,
and a value that is no boolean is `400 VALIDATION_FAILED` too. `url` opens the
chat with the code written, `null` for a channel with no such link;
`expires_in` is in seconds. Past the person's codes of the day the route is
`429 CHANNEL_LINK_CODE_LIMIT`.

A provider the handler does not serve is `404`. Unlinking the last
account of the person's own actor is `409 ACCOUNT_SIGN_IN_ONLY`; a refused
naturali call is `502 ACCOUNT_LINK_UNAVAILABLE`.

## Connected services

With `services` ([Connected services](../guides/connected-services.md));
`404` without.

| Route                                       | Does                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /services`                             | `{ services: [{ id, name, description?, connected, connected_at }] }`        |
| `POST /services/{service}/connect`          | `{ next }`: sets the flow cookie and answers `{ authorize_url }`             |
| `GET /services/{service}/connect/callback`  | naturali's return: back to `next` with the outcome                           |
| `POST /services/{service}/disconnect`       | Deletes the person's connections through the service's client                |

A service the handler does not serve is `404 RESOURCE_NOT_FOUND`; a refused
naturali call is `502 SERVICE_CONNECT_UNAVAILABLE`.

## Tools

| Route                     | Does                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `POST /tools/{name}/call` | `{ input? }`: runs a tool of [`tools`](../guides/tools.md) for the person and answers `{ output }` |

`input` is an object; any other field of the body is ignored. A tool the
handler does not list is `404 RESOURCE_NOT_FOUND`, the same as a deleted one. Every refusal:
[What it answers](../guides/tools.md#what-it-answers).

## Approvals

With `approvals` ([Approvals](../guides/approvals.md)); `404` without. Each
called as the signed-in person.

| Route                          | Does                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `GET /approvals`               | The requests that wait for the person: `{ approvals }`                                 |
| `GET /approvals/{id}`          | One of theirs, whatever its status: `{ approval }`                                     |
| `POST /approvals/{id}/answer`  | `{ decision: 'approve' }`, or `{ decision: 'reject', reason? }`: answers `{ approval }` |
| `GET /approvals/mode`          | `{ mode, modes }`: the mode in force and the ones allowed                              |
| `POST /approvals/mode`         | `{ mode }`: chooses one of `modes`, and answers as the `GET`                           |

An approval is `{ id, status, description, action, arguments, can_approve,
expires_at }`. `status` is `pending`, `approved`,
`rejected`, `expired` or `closed`; `can_approve` is `false` in mode `read`.

| Error                           | When                                                                   |
| ------------------------------- | ---------------------------------------------------------------------- |
| `402 ACTOR_SPEND_UNPAYABLE`     | Approving, when the person's account cannot pay the turn that follows; relayed |
| `403 APPROVAL_READ_ONLY`        | Approving in mode `read`                                               |
| `403 SPENDING_CAP_REACHED`      | Approving, once the app's account reached its monthly spending cap; relayed |
| `403 APPROVALS_NOT_GRANTED`     | naturali refused the person's token with any other `403`: `policyId` lacks a grant, or they signed in before it was set |
| `404 RESOURCE_NOT_FOUND`        | No such request, or another person's                                   |
| `409 DECISION_NOT_PENDING`      | It was already answered                                                |
| `409 DECISION_EXPIRED`          | It expired                                                             |
| `502 APPROVAL_MODE_UNAVAILABLE` | `getMode` or `setMode` threw; logged                                   |

## Profiles

With `profiles` ([Profiles](../guides/profiles.md)); `404` without.

| Route                                 | Does                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /profiles`                     | `{ profiles: [{ id, name, primary, accounts: [{ provider, account_id }] }], active_id, max }` |
| `POST /profiles`                    | `{ name }`: creates a profile and answers `201 { profile }`; does not select it      |
| `GET /profiles/{actor_id}`          | `{ profile }`                                                                          |
| `PATCH /profiles/{actor_id}`        | `{ name }`: renames it and answers `{ profile }`                                       |
| `POST /profiles/{actor_id}/select`  | Makes it the active profile and answers `{ actor }`, as `/session` would               |

The person's own actor comes first, with `primary: true`; selecting it goes
back to it. `accounts` lists the identities of the handler's account and
sign-in providers. A name is 1 to 80 characters, else `400 VALIDATION_FAILED`.
An actor the person does not own is `404 RESOURCE_NOT_FOUND`; signed out is
`401 UNAUTHENTICATED`; a create at `max` is `409 PROFILE_LIMIT_REACHED`; a
refused naturali call is `502 PROFILE_UNAVAILABLE`.

## Groups

With `groups` ([Groups](../guides/groups.md)); `404` without.

| Route                                                 | Does                                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /groups`                                         | The groups the person is in: `{ groups: [{ id, name }], active_id }`       |
| `POST /groups/select`                                 | `{ group_id }`: acts in the group, or in none with `null`, and answers `{ actor }`, as `/session` would |
| `POST /groups/{group_id}/leave`                       | Takes the person out of the group: `204`                                   |
| `GET /groups/{group_id}/members`                      | `{ group, role, members: [{ actor_id, name, email, role, you }], next_cursor }`; `?cursor=` for more |
| `POST /groups/{group_id}/members`                     | Admin: `{ email, role }` adds someone: `201 { member, notified }`          |
| `PATCH /groups/{group_id}/members/{actor_id}`         | Admin: `{ role }` changes a role: `{ actor_id, role }`                     |
| `POST /groups/{group_id}/members/{actor_id}/remove`   | Admin: removes a member: `204`                                             |

`role` is `admin` or `member`; the one beside `group` is the person's own.
`email` is `null` to a reader who is not an admin, except on their own row.
`notified` says whether `onGroupMemberAdded` ran without throwing.

| Refusal                      | When                                                      |
| ---------------------------- | --------------------------------------------------------- |
| `404 RESOURCE_NOT_FOUND`     | The person is not in the group, or the member is not      |
| `403 GROUP_ADMIN_REQUIRED`   | The person is not an admin of the group                   |
| `409 GROUP_LAST_ADMIN`       | The group would be left without an admin                  |
| `409 GROUP_MEMBER_EXISTS`    | The address added is of someone in the group              |
| `403 EMAIL_NOT_ALLOWED`      | The address may not sign in                               |
| `502 GROUP_UNAVAILABLE`      | naturali refused a call; the reason is logged             |

## Credits

When the Expert names a `credits_ledger_id` ([Credits](../guides/credits.md)); `404 NOT_FOUND` when it names none.

| Route          | Does                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| `GET /credits` | The active actor's account, read with its token: `{ credits: { balance, min_balance, frozen } }` |
| `GET /credits/checkouts/{checkout_session_id}` | Whether the checkout's credits are in the active actor's account: `{ checkout: { status, credits } }` |
| `GET /credits/transfers` | The active actor's movements of credits: `{ transfers, next_cursor }`; `?cursor=` for older ones |
| `GET /credit-packages` | What is on sale, cheapest first: `{ packages: [{ id, name, credits, price, currency }], may_buy }` |
| `POST /credit-packages/{credit_package_id}/checkouts` | Opens a checkout of the package for the active actor: `201 { checkout_url }`, the page to send the person to |

`balance` and `min_balance` are decimal strings in the ledger's scale;
`min_balance` is `null` for an unbounded account. `{ credits: null }` when the
actor has no account open. Signed out is `401 UNAUTHENTICATED`; any other refusal is
relayed with naturali's status and code.

A checkout's `status` is `paid`, with the `credits` it added, once naturali
transferred them, and `pending` until then, whether or not the person paid; it
is looked for in the account's latest 300 transfers. A checkout of someone else
is `pending`.

`transfers` are newest first, 100 at most, each
`{ id, kind, amount, package_name, created_at }` with the
[kinds of `useCreditHistory()`](hooks.md#credits). The account is always the
active actor's; the request cannot name another.

`packages` are the project's active
[credit packages](https://naturali.ai/docs/modules/stripe/credit-packages) of the
Expert's ledger, up to 100; `credits` and `price` are decimal strings. A
checkout takes `{}`: it always pays for the active actor and returns to the
app's Credits page, whatever the body says. A package of another ledger is
`404 RESOURCE_NOT_FOUND`; naturali's own refusals, such as
`409 CREDIT_PACKAGE_ARCHIVED` and `409 STRIPE_ACCOUNT_NOT_ACTIVE`, are
relayed. One of the project key's own is logged and answers
`502 CREDITS_UNAVAILABLE`.

In a [group](../guides/credits.md#in-a-group) the account is the group's:
`GET /credits/transfers` is `403 GROUP_ADMIN_REQUIRED` for a member who is not an
admin. A checkout pays for the group and is opened with the person's own token,
so naturali's `403 FORBIDDEN` for a person who may not buy is relayed.
`GET /credit-packages` answers `{ packages, may_buy }`: `may_buy` is `false`,
with no package, for a member of a group that has no `member_policy_ids`.

A message the person's account cannot pay is refused by naturali with
`402 ACTOR_SPEND_UNPAYABLE`, relayed by `POST /chat/sessions/{id}/messages`.

## Expert errors

| Error                     | When                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `502 SIGN_IN_UNAVAILABLE` | Sign-in, while the Expert cannot be read or is not deployed |
| `502 EXPERT_UNAVAILABLE`  | The chat, in the same case                                  |
| `502 ACCOUNT_DELETION_UNAVAILABLE` | `onDeleteAccount` threw or naturali refused the deletion; nothing is signed out |
| `409 SUBSCRIPTION_ACTIVE` | A subscription of the account renews and could not be ended: the person cancels it, then deletes again |
