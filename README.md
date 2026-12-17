# Experts

`@naturali/experts-ui` is the UI people talk to a [naturali](https://naturali.ai)
Expert in: sign-in, the chat, their data and a page to connect an AI, from one
component to your own markup.

A person signs in with a code emailed to them, or an OAuth provider, and
becomes an actor of your naturali project. The browser holds only an
encrypted httpOnly session cookie; the project API key and the person's
refresh token stay on your server.

**Documentation: [naturali.ai/experts/docs](https://naturali.ai/experts/docs/)**

## Getting started

You need a naturali project with an Expert
([Get started](https://naturali.ai/experts/docs/get-started)).

```bash
pnpm add @naturali/experts-ui
```

Set, on the server only:

| Variable                 | Value                                                     |
| ------------------------ | --------------------------------------------------------- |
| `NATURALI_API_KEY`       | A project API key (`nat_sk_…`)                            |
| `NATURALI_PROJECT_ID`    | The project's id (`proj_…`)                               |
| `EXPERTS_SESSION_SECRET` | At least 32 random characters (`openssl rand -base64 32`) |
| `EXPERTS_EXPERT_ID`      | The Expert people talk to (`exp_…`)                       |

Mount the handler, in Next.js at `app/api/experts/[...path]/route.ts`:

```ts
import { createExpertsHandler } from "@naturali/experts-ui/server";

const experts = createExpertsHandler({
  apiKey: process.env.NATURALI_API_KEY!,
  projectId: process.env.NATURALI_PROJECT_ID!,
  sessionSecret: process.env.EXPERTS_SESSION_SECRET!,
  expertId: process.env.EXPERTS_EXPERT_ID!,
});

export const { GET, POST } = experts;
```

A provider sign-in returns the browser to the origin of `request.url`. Behind
a proxy, or in a container where `request.url` carries the address the server
listens on (such as `http://0.0.0.0:3000`), set `publicUrl` to the origin
people reach the app at, such as `publicUrl: "https://app.example.com"`.

Render the app and its styles:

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

Next, in the docs: [sign-in methods](https://naturali.ai/experts/docs/ui/sign-in),
[replacing parts](https://naturali.ai/experts/docs/ui/experts-app),
[your own layout](https://naturali.ai/experts/docs/ui/compose),
[languages](https://naturali.ai/experts/docs/ui/languages),
[theme](https://naturali.ai/experts/docs/ui/theme) and the
[reference](https://naturali.ai/experts/docs/ui-reference/handler-routes).

## Packages

| Path                  | What                                          |
| --------------------- | --------------------------------------------- |
| `packages/experts-ui` | `@naturali/experts-ui`                        |
| `examples/next`       | Next.js (app router) app mounting the handler |

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
cp examples/next/.env.example examples/next/.env.local  # then fill it in
pnpm --filter experts-example-next dev
```

## License

MIT
