# @naturali/experts-ui

`@naturali/experts-ui` is the UI people talk to an Expert in: sign-in by a
code emailed to them or an OAuth provider, the chat, their data and a page to
connect an AI. A person becomes an actor of your project; the browser holds
only an encrypted httpOnly session cookie, and the project API key and the
person's refresh token stay on your server.

It serves one of an Expert's [interfaces](https://naturali.ai/experts/docs/concepts/interfaces),
your app. A view you add complements a case; it is never the only way to
finish it.

| Entry                             | Exports                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| `@naturali/experts-ui/server`     | `createExpertsHandler(config)`, `readLocale`                                                     |
| `@naturali/experts-ui/react`      | `<ExpertsProvider>`, the hooks, `<ExpertsApp/>`, `defineApp`, its parts, `<SignIn/>`, `<Chat/>`, the catalogs |
| `@naturali/experts-ui/styles.css` | The default theme: naturali's brand, dark                                                        |
| `@naturali/experts-ui/browser/*`  | The same app as files for a page without a bundler ([Host apps without a bundler](guides/hosting.md)) |

Three levels, each built only from the one below it:

| Level | Use                                        | When                      |
| ----- | ------------------------------------------ | ------------------------- |
| Page  | `<ExpertsApp/>`                            | The whole app, as it is   |
| Parts | `<ExpertsProvider>` and the parts          | Your own layout or routes |
| Hooks | `useExperts()`, `useChat()`, `useSignIn()` | Your own markup           |

Start with [Getting started](getting-started.md): a Next.js app that mounts
the handler and renders `<ExpertsApp/>`. See every component work in the
[Storybook](https://naturali.ai/experts/storybook/). A coding agent learns the
package from the [`experts-ui` skill](https://github.com/naturali-ai/skills/blob/main/plugins/experts/skills/experts-ui/SKILL.md).

## Tutorials

- [Getting started](getting-started.md): the handler and the page in a Next.js app.
- [Ask before changing something](https://naturali.ai/experts/docs/tutorials/ask-before-changing-something):
  each person approves what the Expert changes for them.

## Guides

- [The handler](guides/handler.md): the server routes every level calls.
- [Sign-in](guides/sign-in.md): email codes, OAuth providers, and calling
  naturali as the person.
- [Linked accounts](guides/linked-accounts.md): a person's WhatsApp, X or
  Discord speaking as their actor on the Expert's channels.
- [Connected services](guides/connected-services.md): a person's account at
  a service the Expert's tools reach as them.
- [Tools from a screen](guides/tools.md): the naturali tools the app's screens
  call as the signed-in person.
- [Approvals](guides/approvals.md): how each person lets the Expert change
  things for them, by a click or not at all.
- [Profiles](guides/profiles.md): one person working as one of several
  actors, such as one per brand.
- [Groups](guides/groups.md): the people who use the Expert together, their
  roles, and the page that manages them.
- [Credits](guides/credits.md): each person's balance, and the refusal once
  they run out, welcome credits, and the page selling more.
- [`<ExpertsApp/>`](guides/experts-app.md): the whole app.
- [Your app in one file](guides/define-app.md): `defineApp`, the app's screens,
  parts and texts apart from where it is mounted.
- [The layout and its slots](guides/layout.md): what each slot is for, and
  filling it with your own part or view.
- [Navigation](guides/navigation.md): what goes in the sidebar, in a sidebar of
  its own, in tabs, in the side panel or in a modal, where actions go and what an
  empty page says.
- [Compose your own page](guides/compose.md): the provider, the parts and the
  hooks in your layout.
- [Languages](guides/languages.md): English and Brazilian Portuguese, and your
  own messages.
- [Theme](guides/theme.md): fonts, colors, corners and the shape of buttons, links, titles, fields, options and errors.
- [Host apps without a bundler](guides/hosting.md): the files of each release
  for a browser, the page that loads them and an app's screens built apart.

## Reference

- [Handler routes](reference/handler-routes.md)
- [Components](reference/components.md)
- [Hooks](reference/hooks.md)
- [Storybook](https://naturali.ai/experts/storybook/): every component working, on made-up data

Projects, Experts, playbooks and the naturali API are documented at
[naturali.ai/experts/docs](https://naturali.ai/experts/docs/).
