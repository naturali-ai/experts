# `<ExpertsApp/>`

The whole app, in one component:

```tsx
// app/page.tsx
import { ExpertsApp } from "@naturali/experts-ui/react";

export default function Page() {
  return <ExpertsApp />;
}
```

```tsx
// app/layout.tsx
import "@naturali/experts-ui/styles.css";
```

## What a person sees

- **Signed out:** the brand above one centered sign-in card.
- **Signed in:** the sidebar (actions, their sessions and the account menu)
  and the current page. The chat page has a header, the open session's
  details and a side panel for the app's panels. On narrow screens the
  sidebar, the details and the side panel are drawers.
- **The open session** is the page URL's `?session=`, so a session can be
  linked to. The first message of a new conversation names it.

### Your data

"Your data" (`?view=data`) shows the person's cases, playbook by playbook. A
case (`&playbook=&case=`) shows each node of its playbook in order: the
answers of a `collect` node, the [`presentation`](https://naturali.ai/experts/docs/concepts/presentation)
of a result, and what is still needed. The person can:

- answer and correct a `collect` node's manual inputs, of the types the page
  draws: text, number, yes or no, a choice or several;
- approve a `decision` node, or reject it with a reason;
- open a case, and continue it in a conversation.

An answer changed in a conversation since the page read it is
`409 PLAYBOOK_INPUT_CONFLICT`, and nothing is written.

### Connect an AI

"Connect an AI" in the account menu (`?view=mcp`) shows how to reach the
Expert from an MCP client, and the clients the person connected. It is there
only when the Expert declares `mcp` ([Connect an AI](https://naturali.ai/experts/docs/connect-an-ai)).

## Replace a part

`components` replaces the part in a slot, or removes an optional one with
`null`; `panels` gives the side panel its content. Each slot, what belongs in
it and how to fill it: [The layout and its slots](layout.md).

```tsx
"use client";

import { useExperts } from "@naturali/experts-ui/react";

const Facts = () => {
  const { session } = useExperts();
  return session ? <aside>{session.name}</aside> : null;
};

<ExpertsApp components={{ SessionDetails: Facts, Brand: Logo }} />;
```

For a layout of your own, [compose your own page](compose.md).
