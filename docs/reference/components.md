# Components

From `@naturali/experts-ui/react`, with `@naturali/experts-ui/styles.css`.

## `<ExpertsApp/>`

| Prop                                                               | Is                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `basePath`                                                         | Where the handler is mounted                                             |
| `onSignedIn`, `onSignedOut`                                        |                                                                          |
| `locale`, `initialLocale`, `locales`, `onLocaleChange`, `messages` | [Languages](../guides/languages.md)                                          |
| `components`                                                       | Replaces or removes parts ([parts](../guides/experts-app.md#replace-a-part)) |
| `className`                                                        |                                                                          |

## Standalone

| Component   | Props                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| `<SignIn/>` | `basePath`, `onSignedIn`, `onSignedOut`, `messages`, `errorMessages`, `className` |
| `<Chat/>`   | `basePath`, `messages`, `errorMessages`, `className`                              |

On its own, `<Chat/>` resumes the person's latest open session; inside
`<ExpertsProvider>`, it shows the selected one.

## Parts

Each reads what it needs from `useExperts()`, inside `<ExpertsProvider>`.

| Component                   | Is                                                                             |
| --------------------------- | ------------------------------------------------------------------------------ |
| `<AppShell/>`               | The columns: `left`, `right`, `brand`, `children` in the center                |
| `<Brand/>`                  | The product name                                                               |
| `<SignInPage/>`             | The brand above the centered `<SignIn/>` card                                  |
| `<SessionActions/>`         | New conversation and the session search                                        |
| `<SessionList/>`            | The person's open sessions                                                     |
| `<SessionTools/>`           | The open session's details                                                     |
| `<AccountMenu/>`            | The person, "Connect an AI", the language and "Sign out"                       |
| `<LocaleMenu/>`             | The language switch                                                            |
| `<DataLink/>`, `<Data/>`    | "Your data", and the page it opens                                             |
| `<McpLink/>`, `<Mcp/>`      | "Connect an AI", and the page it opens                                         |
| `<McpConsent/>`             | The card where a person allows an AI client; `navigate` takes the URL to go to |
| `<McpConsentPage/>`         | The brand above `<McpConsent/>`                                                |
| `<Presentation/>`           | A result drawn from its [`presentation`](https://naturali.ai/experts/docs/concepts/presentation)          |
| `<SignedIn>`, `<SignedOut>` | Render their children by the person's state                                    |

## Catalogs

`EN_MESSAGES` and `PT_BR_MESSAGES` hold every message id and its text
([Languages](../guides/languages.md)).
