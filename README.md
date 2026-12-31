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

**See it: [Storybook](https://naturali.ai/experts/storybook/)**, every component on made-up data, and
[your brand on it](https://naturali.ai/experts/storybook/?path=/story/your-theme--paste-or-upload).

**Build it with a coding agent: [the `experts-ui` skill](https://github.com/naturali-ai/skills/blob/main/plugins/experts/skills/experts-ui/SKILL.md)**
teaches it the package.

## Packages

| Path                  | What                                          |
| --------------------- | --------------------------------------------- |
| `packages/experts-ui` | `@naturali/experts-ui`                        |
| `storybook`           | Storybook of the components, on made-up data  |
| `docs`                | The package's documentation                   |

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm --filter experts-storybook dev  # http://localhost:6006, needs no naturali project
pnpm exec playwright install chromium  # once
pnpm test:browser  # dist/browser and every story, in a browser
```

## License

MIT
