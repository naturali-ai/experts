# Getting started

`@naturali/experts-ui` signs a person in with a code emailed to them and gives
them the chat, their data and a way to connect an AI, in one page. This page
mounts it in a Next.js app; [the guides](README.md#guides) cover every other way.

You need a naturali project with an Expert
([Get started](https://naturali.ai/experts/docs/get-started)).

```bash
pnpm add @naturali/experts-ui
```

1. **Environment.** On the server only:

   | Variable                 | Value                                                     |
   | ------------------------ | --------------------------------------------------------- |
   | `NATURALI_API_KEY`       | A project API key (`nat_sk_…`)                            |
   | `NATURALI_PROJECT_ID`    | The project's id (`proj_…`)                               |
   | `EXPERTS_SESSION_SECRET` | At least 32 random characters (`openssl rand -base64 32`) |
   | `EXPERTS_EXPERT_ID`      | The Expert people talk to (`exp_…`)                       |

2. **The handler**, at `app/api/experts/[...path]/route.ts`:

   ```ts
   import { createExpertsHandler } from '@naturali/experts-ui/server';

   const experts = createExpertsHandler({
     apiKey: process.env.NATURALI_API_KEY!,
     projectId: process.env.NATURALI_PROJECT_ID!,
     sessionSecret: process.env.EXPERTS_SESSION_SECRET!,
     expertId: process.env.EXPERTS_EXPERT_ID!,
   });

   export const { GET, POST } = experts;
   ```

3. **The page** and its styles. The app's pages have paths of their own
   (`/`, `/data`, `/mcp`), so the route renders it on every path:

   ```tsx
   // app/[[...path]]/page.tsx
   import { ExpertsApp } from '@naturali/experts-ui/react';

   export default function Page() {
     return <ExpertsApp />;
   }
   ```

   ```tsx
   // app/layout.tsx
   import '@naturali/experts-ui/styles.css';
   ```

Open the page, sign in with your address and the code it receives, and talk
to the Expert. The browser holds only an encrypted session cookie; the API key
and the person's refresh token stay on your server ([The handler](guides/handler.md)).

Does the Expert change things for people, not only answer? Next,
[ask before changing something](https://naturali.ai/experts/docs/tutorials/ask-before-changing-something).

Next, give it your brand: the Storybook has
[a prompt for your assistant](https://naturali.ai/experts/storybook/?path=/story/your-theme--paste-or-upload)
that writes the theme.
