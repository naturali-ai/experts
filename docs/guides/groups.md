# Groups

With `groups`, a signed-in person acts in one of the project's
[actor groups](https://naturali.ai/docs/modules/actor-groups) they are in, such
as their company, or on their own, one at a time. An admin of a group manages
its members in the app.

```ts
const experts = createExpertsHandler({
  // …
  groups: true,
  onGroupMemberAdded: async ({ email, group }) => {
    await mail.send({ to: email, subject: `You were added to ${group.name}` });
  },
});

export const { GET, POST, PATCH } = experts;
```

- A role is changed with `PATCH`: mount it beside `GET` and `POST`.
- Without `groups`, the `groups` routes are `404`, the cookie holds no group
  and `<ExpertsApp/>` shows no switch.
- Your server creates each group and its first admin, through the
  [naturali API](https://naturali.ai/docs/modules/actor-groups). The app has no
  page that creates one.

## Acting in a group

The account menu lists the person's groups beside "Just me". Choosing one mints
the person's own actor a token in that group and keeps it in the session cookie
beside their own:

| In a group                   | What it is                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------- |
| Conversations                | The person's in that group; those of another group, or of none, are not listed or opened |
| Cases, accounts and services | The person's own, the same in every group                                         |
| Credits                      | The group's ([Credits](credits.md#in-a-group))                                    |
| An AI client they connect    | Acts for the person, in no group                                                  |

A person taken out of the active group acts on their own again.

A group is not a [profile](profiles.md): a profile is another actor of one
person, a group is several people. With both, choosing one leaves the other.

## The members page

`/group-members` shows the active group's members, from "Members" in the
account menu.

| Who        | Can                                                                  |
| ---------- | -------------------------------------------------------------------- |
| Any member | See the members and their roles, and leave the group                 |
| An admin   | Also see their addresses, add someone by email, change a role and remove someone |

- The handler reads the person's role from naturali on every request; the page
  hiding a control is not the check.
- A member who is not an admin sees names, never addresses: one whose name is an
  address shows as "Unnamed member".
- A group always keeps an admin: its last one cannot leave, be removed or become
  a member. Deleting that person's account does leave the group without one.

## Calling it something else

"Group" is in two of the UI's texts only: set both, in each locale, and the app
speaks of clinics.

```tsx
<ExpertsApp
  messages={{
    en: { 'experts.groups.title': 'Clinics', 'experts.groups.group': 'Clinic' },
    'pt-BR': { 'experts.groups.title': 'Clínicas', 'experts.groups.group': 'Clínica' },
  }}
/>
```

More on `messages`: [Languages](languages.md).

## Adding someone

There is no invitation to accept: whoever is added is in the group at once.

1. The handler finds the actor that signs in with the address, or creates it. An
   address [`signIn.allowedEmails`](sign-in.md#who-may-sign-in) does not list is
   refused.
2. It adds the actor to the group with the role chosen.
3. It runs `onGroupMemberAdded({ actorId, email, role, group, addedByActorId })`,
   where your app sends its own notice. When it throws, or is not set, the person
   stays in the group and the page asks the admin to tell them.

The first sign-in of someone added this way has `created: false` in `onSignIn`,
since their actor exists already.

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `actor-groups:ListActorGroups`, `actor-groups:GetActorGroup`,
`actor-groups:ListActorGroupMembers`, `actor-groups:PutActorGroupMember` and
`actor-groups:RemoveActorGroupMember`, and `ledgers:GetLedgerAccount` for an
Expert with credits.

Every route: [Handler routes](../reference/handler-routes.md#groups).
