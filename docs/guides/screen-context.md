# Screen context

With `shareScreen`, each message tells the Expert which of your
[views](layout.md#views) the person has open in the side panel, so "why did
this one fail?" has a "this". The person sees it above the composer and can
take it out; a button on each [view link](layout.md#view-links) adds that view
to the message too, up to 10.

It is off by default: turn it on once the Expert has the tool below, or the
page would say a view goes with the message that the Expert cannot read.

## 1. Give the Expert a tool that reads it

The screen reaches the Expert's tools, not its prompt, as the `tool_context`
key `experts_screen`. A `pipeline` tool without steps hands it to the model and
calls nothing outside naturali:

```json
{
  "name": "read-screen",
  "type": "pipeline",
  "description": "The views on the person's screen for this message: the one open and the ones they attached.",
  "parameters": {
    "type": "object",
    "properties": { "screen": { "type": "string" } }
  },
  "preset_parameters": { "screen": "{{context:experts_screen}}" },
  "pipeline": { "steps": [], "output": { "var": "input.screen" } }
}
```

Create it in the Expert's project and add its id to the Expert's `tool_ids`.
Then say in the Expert's `instructions` when to call it and what your views
are:

```text
When the person points at their screen ("this", "here", "compare these"), call
read-screen first. It answers `open`, the view open, and `attached`, the views
they added. The view `runs` shows the runs of the project `params.project`.
Read each thing with your tools; never answer from the params alone.
```

It answers:

```json
{
  "open": { "view": "runs", "params": { "project": "p_1" } },
  "attached": [{ "view": "runs", "params": { "project": "p_2" } }]
}
```

## 2. Turn it on

```tsx
<ExpertsApp views={[runsView]} shareScreen />
```

`<ExpertsProvider>` takes it too.

## What to know

- **Every tool may receive it.** `tool_context` goes as a header to every
  `http` and `mcp` tool the Expert calls. On a tool that should not get the
  screen, such as another company's, set `context_keys` to the keys it needs.
- **Params are untrusted.** They may come from a URL someone else wrote. Check
  them in the view's `parse`, and keep the Expert's tools confined to what the
  person may read.
- **Only this page sends it.** A conversation from an AI client or a channel
  carries no screen, and `read-screen` fails there with
  `MISSING_TOOL_CONTEXT_KEY`.
- **One message's.** Added views leave once the message is sent, and come back
  if it is refused. A view the person takes out stays out until a view is
  opened again.
- A view whose id and params pass 512 characters of JSON is not sent.
