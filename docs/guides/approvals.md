# Approvals

With `approvals`, each person chooses how the Expert asks before it changes
something for them: it only reads, or it changes after a click.

What the modes do and who decides what:
[Approvals](https://naturali.ai/experts/docs/concepts/approvals). To set it up
from start to end, with the guardrail and the policy it needs, follow
[Ask before changing something](https://naturali.ai/experts/docs/tutorials/ask-before-changing-something).
This page is the package's part.

## The option

```ts
const experts = createExpertsHandler({
  // …
  approvals: {
    modes: ['read', 'click'],
    default: 'click',
    policyId: 'pol_…',
    getMode,
    setMode,
    describe: ({ action, arguments: args }) =>
      action === 'update-project' ? `Rename the project to ${args.name}` : null,
  },
});
```

| Key           | Value                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `modes`       | The modes a person may choose, any of `read` and `click`                                      |
| `default`     | The mode of a person who chose none; default `click`                                           |
| `policyId`    | The policy that lets a person's access token read and answer their held calls, beside the Expert's actor policy |
| `getMode`     | `({ actorId })`: the mode the person chose, or `null` when they never did                      |
| `setMode`     | `({ actorId, mode })`: keeps it                                                                |
| `describe`    | What the card says the action does. `null`, or without it, the card shows the operation and its data |

- `getMode` and `setMode` get the actor of the session, never one the browser
  sent. With [profiles](profiles.md), each profile has its own mode.
- `describe` gets `{ action, toolId, arguments }`, from the call
  naturali holds and never from what the Expert wrote, so a card cannot say one
  thing and do another.
- Without `approvals`, the routes are `404` and the app shows nothing of it.
- A person signed in before `policyId` was set is asked to sign out and in.

## Refuse at once in "Read only"

`experts.approvalMode(actorId)` answers the mode in force for a person, with
`modes` and `default` applied. Answer it from a route of yours that the
guardrail asks before each change
([the route](https://naturali.ai/experts/docs/tutorials/ask-before-changing-something#4-tell-naturali-the-mode)):

```ts
// `actorId` comes from the token naturali signed, once verified.
return Response.json({ approval_mode: await experts.approvalMode(actorId) });
```

- In mode `read` the guardrail then refuses the change, on every channel, and no
  request waits. Without the route, it holds the change as in `click`,
  and the person can only reject it.
- It throws when `getMode` does, and without `approvals`. Let the route fail: the
  guardrail refuses the change.
- The Expert needs a policy that lets it call the guardrail's `context_tool_id`,
  in its `policy_ids`. Without it, every change is refused.

## Without the right to approve

A request may already wait when the person turns to `read`. The handler never
approves when it cannot tell that the person may:

| When                                  | Then                                                           |
| ------------------------------------- | -------------------------------------------------------------- |
| The mode in force is `read`           | `403 APPROVAL_READ_ONLY`; the card offers only "Reject"        |
| `getMode` throws                      | `502 APPROVAL_MODE_UNAVAILABLE`; the person can only reject    |
| `getMode` answers a mode it never had | As `read`                                                      |
| The person's mode is not in `modes`   | `read`                                                         |

So `getMode` throws when its read fails: answering `null` would give the
default to a person who chose `read`.

## The parts

`<ExpertsApp/>` shows the card above the message box, and the page at
`/approvals` and `/approvals/{id}`. The parts are `<ApprovalCard/>`,
`<ApprovalPage/>`, `<ApprovalMode/>` and `<ApprovalsLink/>`
([Components](../reference/components.md#parts)); the hooks,
[`useApprovals()` and its siblings](../reference/hooks.md#approvals); the
routes, [Handler routes](../reference/handler-routes.md#approvals). See the card
in each state [in the Storybook](https://naturali.ai/experts/storybook/?path=/docs/chat-approvalcard--docs).
