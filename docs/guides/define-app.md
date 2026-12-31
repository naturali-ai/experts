# Your app in one file

`defineApp` puts what your project makes of the app in one file: its screens,
sidebars, parts and texts. `<ExpertsApp/>` renders it with `app`, and the file
says nothing about where it is served.

```tsx
// screens/app.tsx
'use client';

import { defineApp, useExperts, type ViewParams } from '@naturali/experts-ui/react';
import styles from './note.module.css';

const Note = ({ params }: { params: ViewParams }) => {
  const { auth } = useExperts();
  return (
    <p className={styles.note}>
      Note {params.id}, for {auth.actor?.email}
    </p>
  );
};

export default defineApp({
  views: [{ id: 'note', title: 'Note', path: '/notes/:id', page: Note, panel: Note }],
  messages: { en: { 'experts.shell.brand': 'Acme' } },
});
```

```tsx
// app/[[...path]]/page.tsx
import { ExpertsApp } from '@naturali/experts-ui/react';
import app from '@/screens/app';

export default function Page() {
  return <ExpertsApp app={app} />;
}
```

- **Export it as the default**, and start the file with `'use client'`: its
  components run in the browser.
- [`storybook/src/screens.tsx`](../../storybook/src/screens.tsx) has a complete one.

## What it takes

| Key                         | Is                                                                    |
| --------------------------- | --------------------------------------------------------------------- |
| `views`                     | The app's screens ([views](layout.md#views))                          |
| `sidebars`                  | [Sidebars of your own](layout.md#sidebars-of-your-own)                |
| `components`                | Replaces or removes parts ([slots](layout.md))                        |
| `messages`                  | Texts by locale and id ([Languages](languages.md))                    |
| `className`                 | On the app's root element                                             |
| `onSignedIn`, `onSignedOut` | Called when the person signs in or out                                |
| `buyCreditsUrl`             | [Where "Buy credits" goes](credits.md#where-buy-credits-goes)         |

`basePath`, `paths` and the language (`locale`, `initialLocale`, `locales`,
`onLocaleChange`) belong to where the app is mounted: they are props of
`<ExpertsApp/>`, and a type error here.

## Where it is mounted

A view's `path` starts at `mount`, which is `/` by default. The same file under
`/app`:

```tsx
<ExpertsApp app={app} mount="/app" paths={{ chat: '/app', data: '/app/data' }} />
```

The note above is then at `/app/notes/:id`.

- **Link with `viewHref` and `openView`**, never with a path written by hand:
  they include the mount.
- **In the Expert's instructions**, write a view's path as this file does,
  such as `/notes/<id>`: a [link in an answer](layout.md#view-links) opens the
  view whether or not it names the mount, so it survives a move of the app. A
  path that is one of the library's pages stays that page's. Anywhere else,
  such as an email, a link needs the whole address.
- **`mount` moves the app's views only.** The library's pages, the chat
  included, are where [`paths`](experts-app.md#paths) says.
- **The `views` prop** of `<ExpertsApp/>` keeps its paths from the site's root,
  whatever `mount` is.

## Props beside `app`

A prop given with `app` wins over the app's own:

| Prop                                                                | With the app's own                                   |
| ------------------------------------------------------------------- | ---------------------------------------------------- |
| `messages`                                                          | Text by text: the texts it leaves out are the app's  |
| `components`                                                        | Slot by slot: the slots it leaves out are the app's  |
| `className`                                                         | Both                                                 |
| `views`, `sidebars`, `onSignedIn`, `onSignedOut`, `buyCreditsUrl`   | Replaces it                                          |

## When your code throws

An error in what you supply stays where it happened, and the chat goes on
([When a view or a part throws](layout.md#when-a-view-or-a-part-throws)). It
covers what runs inside the app, not the file itself: an error while the file
loads, or a [view the provider refuses](layout.md#views), breaks the page that
imports it. A [page without a bundler](hosting.md#when-the-screens-fail) renders the
app without the file instead.
