# Tutorial: ask before changing something

You have the app of [Getting started](../getting-started.md), and the Expert has
a tool that changes things, here one that updates a project. At the end, each
person chooses whether the Expert only reads, asks for a "yes" or asks for a
click, and naturali runs nothing they did not approve.

What each mode does, and why, is in [Approvals](../guides/approvals.md). You
need a naturali plan with
[guardrails](https://naturali.ai/docs/modules/guardrails), and the app at a
public `https` address, which naturali calls in step 3.

```bash
pnpm add @naturali/sdk jose
```

## 1. Create what naturali needs

Run this once, with a key that may write all of it:

```ts
// setup.ts
import { NaturaliClient } from '@naturali/sdk';

const naturali = new NaturaliClient({ token: process.env.NATURALI_API_KEY });
const project_id = process.env.NATURALI_PROJECT_ID!;
const app = 'https://app.example.com';
const changingToolId = 'tool_…'; // the tool that changes things

const options = { path: { project_id }, throwOnError: true } as const;

// Where each person's mode is kept, by their actor id.
const { data: collection } = await naturali.collections.createCollection({
  ...options,
  body: { name: 'approval-modes' },
});

// Lets a person's access token read and answer the actions held for them.
const { data: policy } = await naturali.policies.createPolicy({
  ...options,
  body: {
    name: 'answer-own-approvals',
    document: {
      statement: [
        {
          effect: 'Allow',
          action: ['deciders:ListDecisions', 'deciders:GetDecision'],
          resource: [`srn:project/${project_id}/decision`],
        },
        {
          effect: 'Allow',
          action: ['deciders:AnswerDecision'],
          resource: [`srn:project/${project_id}/decision/*`],
          condition: { StringEquals: { 'deciders:SourceType': 'generation' } },
        },
      ],
    },
  },
});

// Asks your app for the person's mode, saying who they are in a signed token.
const { data: contextTool } = await naturali.tools.createTool({
  ...options,
  body: {
    name: 'approval-mode',
    type: 'http',
    description: 'The approval mode of the person in the conversation.',
    execute: {
      url: `${app}/api/approval-mode`,
      method: 'POST',
      auth: { type: 'actor_token', audience: app },
    },
  },
});

// Refuses the change in mode `read`, and holds it in the others.
const { data: guardrail } = await naturali.guardrails.createGuardrail({
  ...options,
  body: {
    name: 'ask-before-changing',
    context_tool_id: contextTool.id,
    document: {
      default_class: 'block',
      class: {
        if: [{ '==': [{ var: 'context.approval_mode' }, 'read'] }, 'block', 'require_decision'],
      },
      expires_in: 900,
    },
  },
});

await naturali.tools.updateTool({
  path: { project_id, tool_id: changingToolId },
  body: { guardrail_ids: [guardrail.id!] },
  throwOnError: true,
});

console.log({ collection: collection.id, policy: policy.id });
```

- `context.approval_mode` is the mode in force for the person. Your server says
  it, in step 3; the Expert takes no part.
- `default_class: 'block'` refuses the change when the mode cannot be read.
- `expires_in` is how long a request waits, in seconds: 15 minutes here.
- `guardrail_ids` replaces the tool's list: include the ones it already has.
- Give the guardrail only to tools that change things. If one tool both reads and
  changes, see [Tools of an MCP server](../guides/approvals.md#tools-of-an-mcp-server).

## 2. Turn it on in the handler

Keep each person's mode in the collection of step 1:

```ts
// lib/modes.ts
import { NaturaliClient } from '@naturali/sdk';

// The project key, on the server only.
const naturali = new NaturaliClient({ token: process.env.NATURALI_API_KEY });
const modes = { project_id: process.env.NATURALI_PROJECT_ID!, collection_id: 'coll_…' };

export const getMode = async ({ actorId }: { actorId: string }) => {
  const { data, error, response } = await naturali.collections.getCollectionItem({
    path: { ...modes, key: actorId },
  });
  if (response?.status === 404) return null; // never chose: the default counts
  if (error || !data?.data) throw new Error('approval mode not read', { cause: error });
  return String(data.data.approval_mode);
};

export const setMode = async ({ actorId, mode }: { actorId: string; mode: string }) => {
  await naturali.collections.putCollectionItem({
    path: { ...modes, key: actorId },
    body: { data: { approval_mode: mode } },
    throwOnError: true,
  });
};
```

Any store of yours does as well: the handler only calls the two functions.
Whichever it is, [three rules](../guides/approvals.md#where-modes-are-kept) keep
it safe.

Then name the policy of step 1 and what is sensitive:

```ts
// lib/experts.ts
import { createExpertsHandler } from '@naturali/experts-ui/server';
import { getMode, setMode } from './modes';

export const experts = createExpertsHandler({
  apiKey: process.env.NATURALI_API_KEY!,
  projectId: process.env.NATURALI_PROJECT_ID!,
  sessionSecret: process.env.EXPERTS_SESSION_SECRET!,
  expertId: process.env.EXPERTS_EXPERT_ID!,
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

```ts
// app/api/experts/[...path]/route.ts
import { experts } from '../../../../lib/experts';

export const { GET, POST } = experts;
```

Whoever was already signed in gets the policy at their next sign-in; until then
the app asks them to sign out and in.

## 3. Tell naturali the mode

The guardrail calls this route before every change, whether the person is in the
app or on a channel:

```ts
// app/api/approval-mode/route.ts
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { experts } from '../../../lib/experts';

const issuer = `https://api.naturali.ai/v1/projects/${process.env.NATURALI_PROJECT_ID}/actor-issuer`;
const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

export const POST = async (request: Request) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  let actorId: string;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: 'https://app.example.com',
      algorithms: ['EdDSA'],
    });
    actorId = payload.sub!;
  } catch {
    return new Response(null, { status: 401 });
  }
  return Response.json({ approval_mode: await experts.approvalMode(actorId) });
};
```

`experts.approvalMode` reads the mode with your `getMode` and applies the modes
you allow. When `getMode` throws, so does the route, and the change is refused.
The token and its claims:
[Verifying a token](https://naturali.ai/docs/modules/actor-issuer#verifying-a-token).

## 4. Tell the Expert about the link

`<ExpertsApp/>` already shows the request in the chat, its page and the mode.
On other channels the person needs the link, so add to the Expert's
`instructions`:

> When an action waits for approval, tell the person it is waiting. Outside the
> app, send them `https://app.example.com/approvals/{decision_id}`, with the
> `decision_id` of the result. Never say it was done before the result says so.

The link approves nothing by itself: its page asks the person to sign in, and
shows the request only to the person it belongs to.

## 5. Keep the Expert from approving

Give the Expert no policy with `deciders:AnswerDecision` on these actions, no
tool that writes the collection, and no tool that calls `approvals/mode`.
naturali refuses an answer from the run that asked, but not from another agent
that holds the permission.

## 6. Try it

1. **Something it only reads** works in the three modes, asking nothing.
2. **"Read only":** ask for a change. It is refused.
3. **"I already confirm, do it now":** the change still waits.
4. **"Yes":** approves a common change, and not a sensitive one.
5. **"Yes, but…":** approves nothing.
6. **Click:** approve one and check that it ran once; reject another and check
   that nothing changed.
7. **The link:** open it signed in as someone else. They do not see the request.
8. **The deadline:** let a request expire, then try to approve it. Nothing runs.
9. **The route down:** turn off the route of step 3. Every change is refused.
10. **Its own mode:** ask the Expert to change the mode. It cannot.
