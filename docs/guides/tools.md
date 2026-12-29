# Tools from a screen

A screen of your app calls a naturali
[tool](https://naturali.ai/docs/modules/tools) with `useTool`, as the
signed-in person. The handler's `tools` option names the ones it may call:

```ts
const experts = createExpertsHandler({
  // …
  tools: [
    { name: 'quote', toolId: 'tool_…' },
    { name: 'list-notes', toolId: 'tool_…', action: 'list-notes' },
  ],
});
```

```tsx
'use client';

import { useTool } from '@naturali/experts-ui/react';

export const Quote = ({ sku }: { sku: string }) => {
  const quote = useTool<{ price: number }>('quote');
  return (
    <>
      <button type="button" disabled={quote.calling} onClick={() => void quote.call({ sku })}>
        Get a price
      </button>
      {quote.output && <p>{quote.output.price}</p>}
      {quote.error && <p role="alert">{quote.error.message}</p>}
    </>
  );
};
```

| Key      | Is                                                                                        |
| -------- | ----------------------------------------------------------------------------------------- |
| `name`   | What screens call it by: up to 64 lowercase letters, digits, `-` and `_`, unique          |
| `toolId` | The tool's id; the browser never receives it                                              |
| `action` | The operation it runs. Name it for every `builtin` and `mcp` tool, so no screen chooses it |

Without `tools`, no screen can call any.

## What listing a tool allows

**Listing a tool lets every signed-in person call it, with any input its schema
accepts**, as often as they like and without your screen: a person can post to
the route by hand. The Expert's instructions do not apply, and hiding a
button protects nothing. Before you list one:

- **Make its `parameters` as narrow as the screen needs.** naturali checks an
  `http` or `pipeline` tool's input against them; an `mcp` server and a
  `builtin` operation check their own.
- **Take the person from the call, never from the input.** The tool receives
  the signed-in person as its
  [`actor_id`](https://naturali.ai/docs/modules/tools#calling-a-tool-directly):
  read it from the header naturali sends, or pin an input to
  `{{context:actor_id}}` in `preset_parameters`. An input that names a record,
  such as an order's id, needs a check that it is that person's.
- **Pin what they must not choose** in `preset_parameters`, which win over the
  input.
- **Prefer a tool made for the screen** over a `builtin` one. A builtin runs
  with what your key may do, not the person: `list-memories` without a pinned
  `actor_id` answers everybody's.
- **Mind the cost.** Every call counts as a run of the project, and what it
  spends counts toward the person's
  [quotas](https://naturali.ai/docs/modules/quotas) and
  [credit](https://naturali.ai/docs/modules/actor-spend-bindings). A tool that
  spends nothing is bounded only by the project's limits: put a limit per person
  in the service it calls.

## Whom it runs as

The handler calls naturali with the project key and names the signed-in
person's actor, as it does for [connected services](connected-services.md):
the person's own token may not call tools. With [profiles](profiles.md) the
actor is the active one. The active [group](groups.md) is not passed to the
tool, and does not pay for the call: the person does.

Only `input` is read from the browser. An `actor_id` at its top level is
replaced by the signed-in actor's, and any other field of the body is ignored.
A tool that signs in to a service with the person's
[connection](connected-services.md) uses theirs.

## What it answers

`call(input)` answers `{ ok: true, output }` or `{ ok: false, error }`, and
never rejects. Each call is sent once: call again only what is safe to repeat.
Leaving the screen, or switching profile or group, gives up the calls still
running (`ABORTED`); the tool may have run by then.

| Error                                            | When                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| `401 UNAUTHENTICATED`                            | Nobody is signed in                                               |
| `404 RESOURCE_NOT_FOUND`                         | The app does not list the tool, the tool was deleted, or a `builtin` one did not find what the input names |
| `400 VALIDATION_FAILED`                          | The input breaks the tool's schema, or is not an object           |
| `413 PAYLOAD_TOO_LARGE`                          | The body passes 256 KiB                                           |
| `422 TOOL_CALL_NOT_SUPPORTED`                    | A `client` tool, which runs only in a conversation                |
| `422 TOOL_DISPATCH_FAILED`                       | A guardrail refused it, or asks for an approval: a screen's call never waits for one |
| `409 OAUTH_CONNECTION_REQUIRED`                  | The person has not connected the service the tool uses             |
| `402 ACTOR_SPEND_UNPAYABLE`, `402 SPEND_UNPAYABLE` | The credits ran out                                             |
| `403 PLAN_LIMIT_REACHED`, `409 PROJECT_PAUSED`, `429` | The project's plan, state or limits, or the person's quota, refuse it |
| `502 TOOL_HTTP_ERROR`, `502 MCP_TOOL_ERROR`, `502 TOOL_UNREACHABLE` | The tool's target failed; what it said stays on the server |
| `502 TOOL_RESPONSE_TOO_LARGE`                    | The output passes 1 MiB                                           |
| `502 TOOL_UNAVAILABLE`                           | Any other refusal, such as a key without the permission; logged   |

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `tools:CallTool` on each tool; for one that uses the person's
connection, `oauth-connections:UseOauthConnection`; and for a `builtin` one,
the action it runs.

The route: [Handler routes](../reference/handler-routes.md#tools). The hook:
[`useTool`](../reference/hooks.md#tools).
