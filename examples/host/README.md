# Hosted app example

A proof of concept of one server that hosts many `<ExpertsApp/>`s. The person
writing an app gives its configuration, a stylesheet and React views; the host
gives sign-in, the chat, the tools route and the libraries.

| Path             | What                                                                         |
| ---------------- | ---------------------------------------------------------------------------- |
| `app/`           | The app: views, theme and messages (`defineApp`)                             |
| `src/build.mjs`  | Bundles the app without React or `experts-ui`, under a content-hashed version |
| `src/host.mjs`   | The host: the request's host names the app                                   |
| `src/site.mjs`   | A customer's site that rewrites `/app` to the host                           |
| `src/check.mjs`  | Drives it all in a browser                                                   |

It is not published and not for production: tokens are cached in memory, app
records are a local file, and the tools policy is made beside the Expert.

## Run it

It creates an Expert, a playbook, a tool, a function, a policy and a static
sign-in code in your project, and calls a model.

```bash
export NATURALI_API_KEY=nat_sk_... NATURALI_PROJECT_ID=proj_...
pnpm --filter @naturali/experts-ui build
cd examples/host
pnpm fixtures up
pnpm build
```

Start the host and the site, each in its own terminal, then check them.
`check` needs Playwright. An address gets one sign-in code a minute.

```bash
pnpm start
```

```bash
pnpm site
```

```bash
pnpm check
```

`pnpm fixtures down` deletes everything it created.

## What an app may do

- Import its own files and any browser package; `node:*`, `next/*`,
  `server-only` and URL imports fail the build.
- Read the person, their sessions and their data through the hooks of
  `@naturali/experts-ui/react`.
- Reach anything else through the tools its record lists, with `useTool`. The
  content security policy blocks every other origin.
- Trust `{{context:actor_id}}` in a tool's `preset_parameters`, never an id the
  view sends.

## A proxy's time limit

`GET /app/api/heartbeat?seconds=150` streams one event a second without a model
call, to measure the limit of the proxy in front of the host.
`CUT_AFTER_MS=7000 pnpm site` ends each stream early: the answer is still
stored, and the chat shows it after a reload.

On Vercel the rewrite is:

```json
{
  "rewrites": [
    { "source": "/app", "destination": "https://<app>.<host>/app" },
    { "source": "/app/:path*", "destination": "https://<app>.<host>/app/:path*" }
  ]
}
```
