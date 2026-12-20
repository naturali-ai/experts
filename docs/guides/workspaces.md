# Workspaces

With `workspaces`, one signed-in person owns several actors of the project and
works as one at a time: a workspace per brand, client or project. Each
workspace keeps its own sessions, cases, memories, linked accounts, connected
services and MCP clients, as every actor does
([Actors](https://naturali.ai/docs/modules/actors)).

```ts
const experts = createExpertsHandler({
  // …
  workspaces: { max: 5 },
  onWorkspaceCreated: async ({ actorId, personActorId }) => {
    await db.workspaces.insert({ actorId, ownerId: personActorId });
  },
});

export const { GET, POST, PATCH } = experts;
```

- `max` counts every workspace, the person's own included; default `10`.
- The routes rename a workspace with `PATCH`: mount it beside `GET` and
  `POST`.
- Without `workspaces`, the `workspaces` routes are `404`, the cookie holds
  one actor and `<ExpertsApp/>` shows no switch.

## The model

- The person signs in as before and gets their own actor, P. P is their first
  workspace: what they had before keeps working.
- Each further workspace is an actor the handler creates with the project key
  and tags `owner_actor_id: <P>`. Only the project key writes that tag; the
  Expert's actor policy must not grant `actors:MergeActorTags`,
  `actors:ReplaceActorTags` or `actors:UpdateActor` to an actor token.
- Selecting a workspace re-reads its tag, mints an actor token for it under
  the Expert's actor policy, and keeps it in the session cookie beside the
  person's own. Each is refreshed on its own; a workspace whose token no
  longer refreshes falls back to P.
- Every route acts for the active workspace: the chat, the data, `accounts`
  and `services`.
- The MCP consent page shows a checkbox per workspace, the active one ticked,
  and connects the client to every workspace ticked, at least one. The
  handler checks each is the person's and approves with a token per
  workspace. A client of one workspace works as before; one of several names
  the workspace each call acts in (`workspace`, listed by `list_workspaces`,
  [MCP servers](https://naturali.ai/docs/modules/mcp-servers#connect-several-actors-at-once)).
- An OAuth client connects once per actor: X and LinkedIn both connect on one
  workspace, and X connected in two workspaces is two connections.

## Signing in through a workspace

An account linked to a workspace is one of its actor's identities, so signing
in with it lands on that actor. The handler then signs its owner in with that
workspace active: `onSignIn` names P, with `created: false`. A sign-in whose
actor cannot be read is refused with `SIGN_IN_UNAVAILABLE`.

## Hooks and session

- `onWorkspaceCreated({ actorId, personActorId })` runs after the actor is
  created and tagged; a throw deletes it and answers
  `502 WORKSPACE_UNAVAILABLE`.
- `experts.getSession(request)` and `experts.withActor` answer `actorId`, the
  active workspace, and `personActorId`, the person's own.
- Deleting the account deletes every workspace, then P; `onDeleteAccount`
  runs once for each.

## Calling them something else

The switch takes its words from `experts.workspaces.*` and the consent's from
`experts.consent.workspace` ([Languages](languages.md)):

```tsx
<ExpertsApp
  messages={{
    en: {
      'experts.workspaces.title': 'Projects',
      'experts.workspaces.create': 'New project',
      'experts.workspaces.nameLabel': 'Project name',
    },
  }}
/>
```

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `actors:UpdateActor` and `actors:MergeActorTags`.

Every route: [Handler routes](../reference/handler-routes.md#workspaces).
