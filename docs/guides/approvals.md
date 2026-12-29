# Approvals

An Expert that only answers questions needs no permission. One that changes
things for a person does. With `approvals`, each person chooses how the Expert
asks for it:

| Mode    | When the Expert wants to change something                          | Good for                                 |
| ------- | ------------------------------------------------------------------ | ---------------------------------------- |
| `read`  | The change is refused at once                                      | Looking things up, or a person who does not trust it yet |
| `reply` | The request shows in the chat, and the person replies "yes"        | Frequent changes that are easy to undo   |
| `click` | The person clicks "Approve" in the app, or on the page of a link   | The default, and everything sensitive    |

Looking things up works in the three, asking nothing.

To set it up from start to end, follow the
[tutorial](../tutorials/approvals.md). This page is what you decide and what
happens.

## How it works

naturali holds the action, not the Expert's good behavior:

1. The Expert calls a tool that changes something. A
   [guardrail](https://naturali.ai/docs/modules/guardrails) on that tool asks
   your app for the person's mode, then refuses the call or holds it for a
   [decision](https://naturali.ai/docs/modules/deciders#approvals).
2. The handler shows the held call to the person it belongs to, and to nobody
   else, and decides whether their answer counts under their mode.
3. Approved, naturali runs the call as it was held, and the Expert tells the
   result in the same conversation.

`reply` and `click` hold the call alike: they differ only in the answers the
handler takes.

## The option

```ts
const experts = createExpertsHandler({
  // …
  approvals: {
    modes: ['read', 'reply', 'click'],
    default: 'click',
    policyId: 'pol_…',
    getMode,
    setMode,
    isSensitive: ({ action }) => /^(delete|buy|create-api-key)/.test(action),
    describe: ({ action, arguments: args }) =>
      action === 'update-project' ? `Rename the project to ${args.name}` : null,
  },
});
```

| Key           | Value                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `modes`       | The modes a person may choose, such as `['read', 'click']` for a bank                          |
| `default`     | The mode of a person who chose none; default `click`                                           |
| `policyId`    | The policy that lets a person's access token read and answer their held calls, beside the Expert's actor policy |
| `getMode`     | `({ actorId })`: the mode the person chose, or `null` when they never did                      |
| `setMode`     | `({ actorId, mode })`: keeps it                                                                |
| `isSensitive` | `true` for an action that needs a click in every mode. Without it, every action does           |
| `describe`    | What the card says the action does. `null`, or without it, the card shows the operation and its data |

- `getMode` and `setMode` get the actor of the session, never one the browser
  sent. With [profiles](profiles.md), each profile has its own mode.
- `isSensitive` and `describe` get `{ action, toolId, arguments }`, from the call
  naturali holds and never from what the Expert wrote, so a card cannot say one
  thing and do another. When `isSensitive` throws, the action is sensitive.
- Without `approvals`, the routes are `404` and the app shows nothing of it.

`experts.approvalMode(actorId)` answers the mode in force, for the route the
guardrail asks. It throws when `getMode` does: let the route fail, and the change
is refused.

## Who decides what

|            | You                                              | The person                   |
| ---------- | ------------------------------------------------ | ---------------------------- |
| **Choose** | The modes allowed, the default and what is sensitive | Their mode               |
| **For**    | Everyone in the app                              | Themselves, on every channel |

When the two disagree, the stricter counts:

- A sensitive action needs a click even from a person who chose `reply`.
- `read` refuses every change, sensitive or not.
- A person whose mode you no longer allow goes to the next stricter one you do,
  never to a looser one. From the loosest: `reply`, `click`, `read`. Without a
  stricter one, changes are refused until they choose again.

### What is sensitive

What is hard to undo or costs a lot: deleting, spending money or credits,
creating API keys, and changing who has access. When in doubt, it is sensitive.

### Where modes are kept

In any store of yours. The tutorial uses a naturali
[collection](https://naturali.ai/docs/modules/collections).

- **Only your server writes there.** Give neither the Expert nor the person's
  access token permission to: whoever writes it changes the mode.
- **Failing is not the same as never having chosen.** When the read fails, throw.
  Answering `null` would give the default to a person who chose `read`.
- **Check what "not found" means in your store.** With a collection, a wrong
  `collection_id` is `404` too, and everyone would get the default.

## What a person sees

- **In the chat,** a card above the message box says what will be done, with
  "Approve" and "Reject". The reason for rejecting is optional; the Expert reads
  it.
- **A "yes" in the chat** approves in mode `reply`, when the card invites it: a
  single request waits and it is not sensitive. The message must be a clear yes
  and nothing else, in English or Portuguese, such as "yes", "go ahead", "sim" or
  "pode fazer". Anything else is an ordinary message: "yes, but rename it"
  approves nothing, and the Expert reads it.
- **On WhatsApp, Discord and other channels,** the Expert sends a link to
  `/approvals/{id}`. The page asks the person to sign in, and shows the request
  only to the person it belongs to. A "yes" counts only in the app: whoever chose
  `reply` gets the link there too, and the choice says so.
- **"Approvals" in the account menu** (`/approvals`) is where the person chooses
  the mode, outside the conversation, and sees every request that waits. With a
  single mode allowed there is nothing to choose, and the choice does not show.

The [parts](../reference/components.md#parts) are `<ApprovalCard/>`,
`<ApprovalPage/>`, `<ApprovalMode/>` and `<ApprovalsLink/>`; the hooks,
[`useApprovals()` and its siblings](../reference/hooks.md#approvals).

## What may happen to a request

| When                               | Then                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------- |
| Approved                           | The action runs, and the Expert tells the result in the same conversation |
| Rejected                           | Nothing runs                                                            |
| Expired                            | Nothing runs; the person asks the Expert again                          |
| Answered on another screen         | The card says how it ended                                              |
| Two requests wait                  | A "yes" approves neither; the person clicks on each                     |
| The mode changed while one waits   | It still waits, and the answer follows the new mode. In `read` it can only be rejected |
| The mode cannot be read            | New changes are refused, and a request can only be rejected              |
| The person signed in before `policyId` was set | The app asks them to sign out and in                        |

## Tools of an MCP server

One MCP tool holds many operations, some that read and some that change. Classify
each one in your code, answer it beside the mode, and let the guardrail pass
what only reads:

```ts
const levels: Record<string, 'read' | 'change' | 'sensitive'> = {
  'get-project': 'read',
  'update-project': 'change',
  'create-api-key': 'sensitive',
};
export const levelOf = (action: string) => levels[action] ?? 'sensitive';
```

1. In the handler, `isSensitive: ({ action }) => levelOf(action) === 'sensitive'`.
2. In the route the guardrail asks, answer `read_only` too, always `true` or
   `false`: `levelOf(body.call.action) === 'read'`. naturali
   [sends the call](https://naturali.ai/docs/modules/guardrails) in the body.
3. Put the guardrail on the whole MCP tool, and let reads through first:

```json
{
  "default_class": "block",
  "class": {
    "if": [
      { "==": [{ "var": "context.read_only" }, true] },
      "execute",
      { "==": [{ "var": "context.approval_mode" }, "read"] },
      "block",
      "require_decision"
    ]
  },
  "expires_in": 900
}
```

Reads go through the guardrail too: when the route is down, they stop with the
changes.

### Starting from the server's annotations

An MCP server may say how each tool behaves, in its
[`annotations`](https://modelcontextprotocol.io/specification/2025-06-18/schema#toolannotations).
They are a start for the list above, so you do not write it all by hand:

| The server says                       | Take it as                            |
| ------------------------------------- | ------------------------------------- |
| `readOnlyHint: true`                  | `read`: runs, asking nothing          |
| `destructiveHint: false`              | `change`: follows the person's mode   |
| `destructiveHint: true`, or nothing   | `sensitive`: always needs a click     |

Read them with `tools/list`, keep the result in your code, where you can review
it, and put your corrections last, so they win.

- **They are hints, not guarantees.** Use those of a server you trust; classify
  the others by hand.
- **They do not cover everything.** None says that an action spends money,
  creates keys or changes access: mark those yourself.
- **A new tool is sensitive** until you review it.
