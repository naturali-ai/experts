# `<ExpertsApp/>`

The whole app, in one component:

```tsx
// app/page.tsx
import { ExpertsApp } from '@naturali/experts-ui/react';

export default function Page() {
  return <ExpertsApp />;
}
```

```tsx
// app/layout.tsx
import '@naturali/experts-ui/styles.css';
```

## What a person sees

- **Signed out:** the brand above one centered sign-in card.
- **Signed in:** three columns that fill the viewport: actions, their sessions
  and the account menu; the chat; the open session's panel. On narrow screens
  the sidebars are drawers.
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

`components` replaces a part, or removes an optional one with `null`. A part
takes no props: it reads what it needs from `useExperts()`.

```tsx
'use client';

import { useExperts } from '@naturali/experts-ui/react';

const Details = () => {
  const { session } = useExperts();
  return session ? <aside>{session.name}</aside> : null;
};

<ExpertsApp components={{ SessionTools: Details, Brand: Logo }} />;
```

| Part             | Default                                                       |
| ---------------- | ------------------------------------------------------------- |
| `Brand`          | `experts.shell.brand` in the display face                     |
| `SignInPage`     | The brand above the centered `<SignIn/>` card; gets `brand`   |
| `SessionActions` | New conversation and the session search                       |
| `DataLink`       | "Your data"; `null` leaves the data page out                  |
| `SessionList`    | The person's open sessions                                    |
| `AccountMenu`    | The person's email, `McpLink`, `LocaleMenu` and "Sign out"    |
| `LocaleMenu`     | The language switch; `null` leaves it out                     |
| `McpLink`        | "Connect an AI"; `null` leaves the MCP page out               |
| `Chat`           | `<Chat/>`                                                     |
| `Data`           | The person's data, in place of the chat                       |
| `Mcp`            | How to connect an AI client, in place of the chat             |
| `SessionTools`   | The open session's details; `null` renders two columns        |
| `McpConsentPage` | The consent card on `?consent_request=`; `null` leaves it out |

For a layout of your own, [compose your own page](compose.md).
