# Linked accounts

A signed-in person links an account they hold at another provider, such as
Discord, to their actor. Their messages to the Expert's bot then speak as the
same actor the app signs in: one person, with the same conversations' memory,
cases and quotas, in the app and on the channel.

`accounts` names the providers. Each links through an
[OAuth client](https://naturali.ai/docs/modules/oauth-clients) of the project
that declares `identity`. `addresses` names the
[channel addresses](https://naturali.ai/docs/modules/addresses) of an account,
which are bound to the person's actor while the account is linked:

```ts
const experts = createExpertsHandler({
  // …
  accounts: [
    {
      id: "discord",
      name: "Discord",
      oauthClientId: "oauc_…",
      addresses: (id) => [`discord:dm:${id}`],
    },
  ],
});
```

- `id` is the `provider` of the client's `identity`, the prefix of the
  identity a link adds (`discord:<user id>`).
- A person who signs in with a [provider](sign-in.md#oauth-providers) of the
  same `id` gets the account's addresses bound too.
- Without `accounts`, the `accounts` routes are `404` and
  `<ExpertsApp/>` shows no "Accounts" tab in "Connections".

## Discord

The person's DM with the bot is `discord:dm:<user id>`. Their messages in a
server thread are stored under that DM address's actor, so binding it covers
both ([Discord](https://naturali.ai/docs/modules/channel-discord)).

The OAuth client reads the account with the `identify` scope. The bot's own
Discord application can serve: on its **OAuth2** tab, add naturali's callback
([Set up the app at the provider](https://naturali.ai/docs/modules/oauth-clients#set-up-the-app-at-the-provider))
as a redirect, and create the client with its client ID and secret:

```json
{
  "name": "discord",
  "authorize_url": "https://discord.com/oauth2/authorize",
  "token_url": "https://discord.com/api/oauth2/token",
  "revocation_url": "https://discord.com/api/oauth2/token/revoke",
  "scopes": ["identify"],
  "identity": {
    "provider": "discord",
    "userinfo_url": "https://discord.com/api/users/@me",
    "id_path": "id",
    "name_path": "global_name",
    "username_path": "username"
  }
}
```

## Linking

1. The page posts `accounts/{provider}/link`. The handler starts an OAuth
   connection for the person's actor with `link: true`
   ([Linking a provider account](https://naturali.ai/docs/modules/oauth-connections)),
   sets a flow cookie, and answers the provider's `authorize_url`.
2. naturali reads the account and links `<provider>:<account id>` to the
   actor, then returns the browser to the handler's callback.
3. The callback checks the flow cookie, its nonce and that the same person is
   signed in, and binds each of the account's addresses to the actor: it
   finds the address by its identifier, creates it when there is none, and
   updates it by its id. An address already bound to the actor is left alone. A changed binding
   closes the address's earlier conversations
   ([Speak as your own actor](https://naturali.ai/docs/modules/addresses#speak-as-your-own-actor)).
4. The browser goes back to the page with `?account_linked={provider}`, or
   `?account_error=` and one of:

| Code                       | When                                                    |
| -------------------------- | ------------------------------------------------------- |
| `ACCOUNT_LINK_EXPIRED`     | The flow expired, or another browser or person returned |
| `ACCOUNT_LINK_DENIED`      | The person did not allow it at the provider             |
| `ACCOUNT_IN_USE`           | Another actor holds the account                         |
| `ACCOUNT_LINK_UNAVAILABLE` | naturali refused a call; the handler logs it            |

## Reconnecting

When an app adds scopes to a provider's OAuth client, a connection authorized
before keeps the scopes it was granted. `GET accounts` names the scopes the
client requests that the person's connection lacks in `missing_scopes`, and
`<LinkedAccounts/>` offers **Reconnect** for that account, also for the
account the person signs in with.

Reconnect runs [Linking](#linking) again. naturali restarts the actor's own
connection through the client, which keeps its tokens until the provider
returns, then holds the scopes granted; the identity and the addresses are
already the actor's, so they stay as they are
([One connection per actor and client](https://naturali.ai/docs/modules/oauth-connections#one-connection-per-actor-and-client)).

## Unlinking

`accounts/{provider}/unlink` releases each address bound to the person's
actor (an address another actor speaks as is left alone), unlinks the
identities and deletes the actor's connections through the client. An actor
joined into another is the one it was joined into: its addresses are released
too. When naturali cannot say which actor an address is bound to, the unlink
is refused with `ACCOUNT_LINK_UNAVAILABLE` and changes nothing. The
last account of the person's own actor is refused with
`409 ACCOUNT_SIGN_IN_ONLY`: they sign in with it.

A refused address lookup, `404` included, is never read as no address: the
link ends with `ACCOUNT_LINK_UNAVAILABLE` and the unlink is refused.

A profile's only account unlinks: its owner signs in as their own actor. The
profile keeps its data and links an account again.

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `oauth-connections:CreateOauthConnection`,
`oauth-connections:ListOauthConnections`, `oauth-clients:GetOauthClient`,
`oauth-connections:DeleteOauthConnection`, `actors:ListActorIdentities`,
`actors:LinkActorIdentity`, `actors:UnlinkActorIdentity`,
`actors:UnlinkLastActorIdentity` (with `profiles`),
`addresses:ListAddresses`, `addresses:CreateAddress` and
`addresses:UpdateAddress`.

Every route: [Handler routes](../reference/handler-routes.md#linked-accounts).
