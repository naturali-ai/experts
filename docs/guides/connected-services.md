# Connected services

A signed-in person connects their account at a service, such as a calendar
or another app's MCP server, so the Expert's agent reaches the service as
them: a tool the Expert calls sends the token of the person's connection,
never one of the app's.

`services` names the services. Each is an
[OAuth client](https://naturali.ai/docs/modules/oauth-clients) of the project
without `identity`, pointing at the service's OAuth server; a tool or MCP
server that names the client uses the connection of the actor it runs for
([Using a connection from a tool](https://naturali.ai/docs/modules/oauth-connections#using-a-connection-from-a-tool)):

```ts
const experts = createExpertsHandler({
  // …
  services: [
    {
      id: "calendar",
      name: "Calendar",
      oauthClientId: "oauc_…",
      description: "Read and schedule your meetings.",
    },
  ],
});
```

- `id` is the route segment: lowercase letters, digits, `-` and `_`, unique.
- `description`, when given, shows under the service's name.
- Without `services`, the `services` routes are `404` and `<ExpertsApp/>`
  shows no "Services" tab in "Connections".

## Connecting

1. The page posts `services/{service}/connect`. The handler starts an OAuth
   connection for the person's actor through the client
   ([OAuth connections](https://naturali.ai/docs/modules/oauth-connections)),
   sets a flow cookie, and answers the service's `authorize_url`.
2. The person allows it at the service; naturali keeps the tokens on the
   connection and returns the browser to the handler's callback.
3. The callback checks the flow cookie, its nonce and that the same person is
   signed in.
4. The browser goes back to the page with `?service_connected={service}`, or
   `?service_error=` and one of:

| Code                          | When                                                     |
| ----------------------------- | -------------------------------------------------------- |
| `SERVICE_CONNECT_EXPIRED`     | The flow expired, or another browser or person returned  |
| `SERVICE_CONNECT_DENIED`      | The person did not allow it at the service               |
| `SERVICE_CONNECT_UNAVAILABLE` | naturali refused a call or the connection failed; logged |

A service is connected while the person's connection through its client is
`connected`.

## Disconnecting

`services/{service}/disconnect` deletes the person's connections through the
client; a tool that uses it then fails for them until they connect again.

## The key's permissions

Beyond [the handler's](handler.md#the-keys-permissions), a key bounded by
policies needs `oauth-connections:CreateOauthConnection`,
`oauth-connections:ListOauthConnections` and
`oauth-connections:DeleteOauthConnection`.

Every route: [Handler routes](../reference/handler-routes.md#connected-services).
