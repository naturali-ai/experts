# Profiles

With `profiles`, one signed-in person owns several actors of the project and
works as one at a time: a profile per brand, client or project. Each
profile keeps its own sessions, cases, memories, linked accounts, connected
services and MCP clients, as every actor does
([Actors](https://naturali.ai/docs/modules/actors)).

```ts
const experts = createExpertsHandler({
  // …
  profiles: { max: 5 },
  onProfileCreated: async ({ actorId, personActorId }) => {
    await db.profiles.insert({ actorId, ownerId: personActorId });
  },
});

export const { GET, POST, PATCH } = experts;
```

- `max` counts every profile, the person's own included; default `10`.
- The routes rename a profile with `PATCH`: mount it beside `GET` and
  `POST`.
- Without `profiles`, the `profiles` routes are `404`, the cookie holds
  one actor and `<ExpertsApp/>` shows no switch.

## The model

- The person signs in as before and gets their own actor, P. P is their first
  profile: what they had before keeps working.
- Each further profile is an actor the handler creates with the project key
  and gives `owner_actor_id: <P>`
  ([Actors](https://naturali.ai/docs/modules/actors)). naturali refuses that
  field from a request serving an actor, so only the project key writes it.
- When P was joined into another actor, naturali answers that actor for P
  and moves P's profiles to it: it is the person's own profile, and the
  profiles listed are the ones it owns, whichever of the two ids the session
  holds. A new profile is owned by the id naturali answers.
- Selecting a profile re-reads its owner, mints an actor token for it under
  the Expert's actor policy, and keeps it in the session cookie beside the
  person's own. Each is refreshed on its own; a profile whose refresh token
  naturali refuses falls back to P, and one whose refresh goes unanswered
  stays active. A profile whose access token naturali refuses is refreshed
  once the same way.
- Every route acts for the active profile: the chat, the data, `accounts`
  and `services`.
- The MCP consent page shows a checkbox per profile, the active one ticked,
  and connects the client to every profile ticked, at least one. The
  handler checks each is the person's and approves with a token per
  profile. A client of one profile works as before; one of several names
  the profile each call acts in (`actor`, listed by `list_actors`,
  [MCP servers](https://naturali.ai/docs/modules/mcp-servers#connect-several-actors-at-once)).
- A server's `mcp.auth.owner_tag` reads an actor tag, and a profile's owner
  is no tag: the page never offers every profile (`all_profiles` is
  `false`). A client connected to every profile is still listed, and
  disconnected, in every profile.
- An OAuth client connects once per actor: X and LinkedIn both connect on one
  profile, and X connected in two profiles is two connections.

## Signing in through a profile

An account linked to a profile is one of its actor's identities, so signing
in with it lands on that actor. The handler then signs its owner in with that
profile active: `onSignIn` names P, with `created: false`. A sign-in whose
actor cannot be read is refused with `SIGN_IN_UNAVAILABLE`.

## Hooks and session

- `onProfileCreated({ actorId, personActorId })` runs after the actor is
  created and owned; a throw deletes it and answers
  `502 PROFILE_UNAVAILABLE`.
- `experts.getSession(request)` and `experts.withActor` answer `actorId`, the
  active profile, with its `accessToken`, and `personActorId`, the person's
  own, with its `personAccessToken`.
- Deleting the account deletes every profile, then P, which naturali refuses
  to delete while it owns any; `onDeleteAccount` runs once for each.

## Calling them something else

The switch takes its words from `experts.profiles.*` and the consent's from
`experts.consent.profile` and `experts.consent.allProfiles` ([Languages](languages.md)):

```tsx
<ExpertsApp
  messages={{
    en: {
      'experts.profiles.title': 'Projects',
      'experts.profiles.create': 'New project',
      'experts.profiles.nameLabel': 'Project name',
    },
  }}
/>
```

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `actors:UpdateActor`.

Every route: [Handler routes](../reference/handler-routes.md#profiles).
