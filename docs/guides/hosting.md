# Host apps without a bundler

Each release of `@naturali/experts-ui` ships the app ready for a browser, in
`dist/browser/`. A server that hosts apps answers a plain HTML page and these
files; it builds nothing, and runs none of an app's code. The screens of an app
([`defineApp`](define-app.md)) arrive as a file built apart, which shares the
page's React and `@naturali/experts-ui/react`.

An app of your own, with a bundler such as Next.js, does not need this:
[Getting started](../getting-started.md).

## The files

```ts
import type { BootSettings, BrowserManifest } from '@naturali/experts-ui/browser';

const manifestPath = require.resolve('@naturali/experts-ui/browser/manifest.json');
```

`@naturali/experts-ui/browser` has types only. Each file is at
`@naturali/experts-ui/browser/<file>`, all in the manifest's folder:

```json
{
  "format": 1,
  "version": "0.43.0",
  "react": "19.3.1",
  "imports": {
    "react": "react.js",
    "react/jsx-runtime": "react-jsx-runtime.js",
    "react-dom": "react-dom.js",
    "react-dom/client": "react-dom-client.js",
    "@naturali/experts-ui/react": "experts-ui-react.js"
  },
  "boot": "boot.js",
  "styles": "styles.css",
  "files": ["LICENSES.txt", "boot.js", "chunk-2FEDNZXV.js", "…"]
}
```

| Field     | Is                                                                                |
| --------- | --------------------------------------------------------------------------------- |
| `format`  | `1`. Another number when a field here, or [the page's settings](#the-settings), changes in a way that breaks a reader: refuse one you do not know |
| `version` | The release the files are                                                         |
| `react`   | The version of React and react-dom in them                                        |
| `imports` | The file of each shared specifier; a later release may share more                 |
| `boot`    | The module that starts the page                                                   |
| `styles`  | The [default theme](theme.md)                                                     |
| `files`   | Every file a page may ask for: all but the manifest                               |

- **Serve only what `files` names**, under a prefix with the version in it, such
  as `/app/shared/0.43.0/`. A name says nothing about its content, so the prefix
  is what makes the files `immutable`.
- **Keep them together.** They import each other by relative URL, and the
  names of the chunks differ in each release.
- **The names are safe in a URL**: letters, digits, `-`, `_` and one dot, with no folder.
- **The types to answer** are `text/javascript` for `.js`, `text/css` for
  `.css` and `text/plain` for `LICENSES.txt`, the notices of the packages in
  the files.
- **Several versions** may be served at once: install each under an alias, such
  as `"experts-ui-0.43.0": "npm:@naturali/experts-ui@0.43.0"`. Each page takes
  all of its files from one.

## The page

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Acme</title>
    <link rel="stylesheet" href="/app/shared/0.43.0/styles.css">
    <link rel="stylesheet" href="/app/screens/4f1c/app.css">
    <script type="importmap">{"imports":{"react":"/app/shared/0.43.0/react.js","react/jsx-runtime":"/app/shared/0.43.0/react-jsx-runtime.js","react-dom":"/app/shared/0.43.0/react-dom.js","react-dom/client":"/app/shared/0.43.0/react-dom-client.js","@naturali/experts-ui/react":"/app/shared/0.43.0/experts-ui-react.js"}}</script>
    <script type="module" src="/app/shared/0.43.0/boot.js"></script>
  </head>
  <body style="margin: 0">
    <div data-experts-app="{&quot;basePath&quot;:&quot;/app/api/experts&quot;,&quot;mount&quot;:&quot;/app&quot;,&quot;paths&quot;:{&quot;chat&quot;:&quot;/app&quot;},&quot;initialLocale&quot;:&quot;en&quot;,&quot;screens&quot;:&quot;/app/screens/4f1c/app.js&quot;}"></div>
  </body>
</html>
```

- **The import map** is the manifest's `imports`, each file under your prefix. It
  comes before the first module.
- **The stylesheets** go in this order: the theme, the one of the screens,
  yours. The later wins.
- **The title, the language of `<html>` and the icon** are the page's:
  `boot.js` leaves them as they are.
- **What the element holds** shows until the app takes its place.

### The settings

`boot.js` renders `<ExpertsApp/>` in the first element with the attribute
`data-experts-app`, whose value is a JSON object (`BootSettings`). Every key is
optional:

| Key             | Is                                                                                     |
| --------------- | -------------------------------------------------------------------------------------- |
| `basePath`      | Where [the handler](handler.md) is mounted; default `/api/experts`                     |
| `mount`         | Where the screens' paths start ([Where it is mounted](define-app.md#where-it-is-mounted)) |
| `paths`         | Where the library's pages are ([Paths](experts-app.md#paths))                          |
| `initialLocale`, `locale`, `locales` | The language ([Languages](languages.md))                          |
| `messages`      | Texts by locale and id; each wins over the screens' own                                |
| `screens`       | The URL of the module of the screens, from the page's; `null` or left out, there are none |

`boot.js` ignores any other key.

**Escape the JSON for a double-quoted attribute**, in this order: `&` becomes
`&amp;`, `"` becomes `&quot;`, `<` becomes `&lt;`. A message may hold any of them.

```ts
const attribute = JSON.stringify(settings satisfies BootSettings)
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;');
```

### The policy

The import map is the page's only inline script, so a strict policy allows it by
its hash and needs no nonce, which a script of the screens could reuse:

```
script-src 'self' 'sha256-<base64 SHA-256 of the text between the script tags>'
```

Nothing in the files calls `eval` or inserts a stylesheet: `style-src 'self'` is
enough for them. A `style` attribute in the page, or screens that insert
stylesheets, need `'unsafe-inline'` there.

## The screens

The module at `screens` is one ES module whose default export is what
`defineApp` answers. Build it with the manifest's `imports` as externals: read the
names from the manifest of the release its page will use.

```ts
import { build } from 'esbuild';

await build({
  entryPoints: ['screens/app.tsx'],
  outfile: 'app.js',
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  minify: true,
  external: Object.keys(manifest.imports),
});
```

A dependency bundled as CommonJS reaches React by `require`, which a browser
does not have: have the bundler rewrite those calls to imports.

### When the screens fail

The app renders without them, and the browser's console has the error, when
the module:

- does not load, or throws while it does;
- has a default export that is not an object `defineApp` could answer;
- has [views](layout.md#views) or [sidebars](layout.md#sidebars-of-your-own) the
  provider refuses.

The settings' `messages` still apply. An error in a screen that renders stays in
its place, as [anywhere](layout.md#when-a-view-or-a-part-throws). Until the
module answers, the page shows what the element holds.
