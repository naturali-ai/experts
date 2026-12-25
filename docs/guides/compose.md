# Compose your own page

`<ExpertsProvider>` holds what the parts share: the person, their sessions,
the open session, the page and the search. It renders nothing; the layout is
yours. With `sessionId` and `onSelectSession`, your routes hold the open
session instead of `?session=`:

```tsx
// app/(app)/layout.tsx
'use client';

import { useParams, useRouter } from 'next/navigation';
import {
  AccountMenu,
  AppShell,
  ExpertsProvider,
  SessionActions,
  SessionList,
} from '@naturali/experts-ui/react';

export default function Layout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  const router = useRouter();
  return (
    <ExpertsProvider
      sessionId={id ?? null}
      onSelectSession={(next) => router.push(next ? `/sessions/${next}` : '/')}
      onSignedOut={() => router.push('/login')}
    >
      <AppShell
        left={
          <>
            <SessionActions />
            <SessionList />
            <AccountMenu />
          </>
        }
      >
        {children}
      </AppShell>
    </ExpertsProvider>
  );
}
```

```tsx
// app/(app)/page.tsx and app/(app)/sessions/[id]/page.tsx
import { ChatPage } from '@naturali/experts-ui/react';

export default function Page() {
  return <ChatPage />;
}
```

- `<SignedIn>` and `<SignedOut>` render their children by the person's state.
- `<ChatPage/>` is the chat page with its header, details and side panel; it
  takes the chat page's slots as `components`
  ([The layout and its slots](layout.md)). The side panel shows the
  `views` on `<ExpertsProvider>` that have a panel.
- `openData()` and `openMcp()` go to the provider's `paths` (`/data` and
  `/mcp` by default): give those routes `<Data/>` and `<Mcp/>`.
- `openView()` goes to a view's `path`: give it a route rendering
  `<ViewPage/>` ([View pages](experts-app.md#view-pages)). With `sessionId`,
  a path neither the library nor a view has is the chat's `page`, as your
  routes render the chat.
- Inside the provider, `<Chat/>` shows the open session without a header,
  which is the page's, and `<SignIn/>` signs in the provider's person.
- `ask(message)` from `useExperts()` opens a new conversation whose first
  message `<Chat/>` sends.

## Your own markup

| Hook                              | Reads or does                                                    |
| --------------------------------- | ---------------------------------------------------------------- |
| `useExperts()`                    | Everything the provider holds                                    |
| `useSignIn()`                     | The sign-in steps                                                |
| `useChat()`                       | The open session's history, and sending with the streamed answer |
| `usePlaybooks()`                  | The Expert's playbooks                                           |
| `useCases(id)`                    | The person's cases in one playbook                               |
| `useCase({ playbookId, caseId })` | One case; `write`s answers, `confirm`s a decision node           |
| `useSessionCase()`                | The case the Expert is working on in the open session            |
| `useOpenCase()`                   | Opens a case and shows it                                        |
| `useMcp()`                        | The Expert's MCP server; disconnects a client                    |
| `useMcpConsent()`                 | The request on `?consent_request=`; approves or denies it        |

Every hook and what it returns: [Hooks](../reference/hooks.md).
