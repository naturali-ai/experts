<p align="center">
  <img src="./.github/readme-banner.jpg" alt="naturali Experts: put an Expert in your app" width="100%">
</p>

# Experts

`@naturali/experts-ui` is the UI people talk to a [naturali](https://naturali.ai)
Expert in: sign-in, the chat, their data and a page to connect an AI, from one
component to your own markup.

Your app is one of the [interfaces](https://naturali.ai/experts/docs/concepts/interfaces)
an Expert serves: the same playbooks run in all of them, and the screens you
add here complement the work.

A person signs in with a code emailed to them, or an OAuth provider, and
becomes an actor of your naturali project. The browser holds only an
encrypted httpOnly session cookie; the project API key and the person's
refresh token stay on your server.

```bash
pnpm add @naturali/experts-ui
```

**Documentation: [`docs/`](docs/README.md)**, starting with
[Getting started](docs/getting-started.md). Projects, Experts and playbooks are
documented at [naturali.ai/experts/docs](https://naturali.ai/experts/docs/).

## Packages

| Path                  | What                                          |
| --------------------- | --------------------------------------------- |
| `packages/experts-ui` | `@naturali/experts-ui`                        |
| `examples/next`       | Next.js (app router) app mounting the handler |
| `docs`                | The package's documentation                   |

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
cp examples/next/.env.example examples/next/.env.local  # then fill it in
pnpm --filter experts-example-next dev
pnpm --filter experts-example-next test:browser  # with Playwright on the machine
pnpm --filter @naturali/experts-ui test:browser  # the files of dist/browser, too
```

## License

MIT
