# Languages

The UI ships in English (`en`) and Brazilian Portuguese (`pt-BR`). With no
`locale`, a person's first visit opens in the best match of their browser's
languages; "Language" in the account menu switches without a reload and keeps
the choice in the `experts_locale` cookie.

| Prop             | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `locale`         | Fixes the language; the switch shows only with `onLocaleChange`      |
| `initialLocale`  | The first language when none is fixed, e.g. from `readLocale`        |
| `locales`        | What the switch offers; `en`, `pt-BR` and every locale in `messages` |
| `onLocaleChange` | Takes the choice in place of the cookie                              |
| `messages`       | Messages by locale and id, over the shipped catalogs                 |

```tsx
<ExpertsApp
  locale="pt-BR"
  messages={{
    'pt-BR': {
      'experts.shell.brand': 'Acme',
      'experts.data.title': 'Meus dados',
      'experts.data.playbookTitles.dre': 'DRE',
      'experts.errors.INVALID_TOKEN': 'Código incorreto.',
    },
  }}
/>
```

- Messages are ICU (`Conversation of {date}`). The ids and the English text are
  `EN_MESSAGES`, the Portuguese `PT_BR_MESSAGES`.
- `experts.errors.<CODE>` is the text of an error code in every part, and
  `experts.data.playbookTitles.<name>` the title of a playbook.
- A locale the UI does not ship, such as `es`, is offered once `messages`
  names it; an id it leaves out reads in English.
- Numbers, money and dates follow the locale. The playbooks' titles and
  options and the Expert's answers are not translated: write them in the
  person's language.

## Render the first page in the person's language

```tsx
// app/page.tsx
import { cookies, headers } from 'next/headers';
import { ExpertsApp } from '@naturali/experts-ui/react';
import { readLocale } from '@naturali/experts-ui/server';

export default async function Page() {
  const locale = readLocale({
    cookie: (await cookies()).get('experts_locale')?.value,
    acceptLanguage: (await headers()).get('accept-language'),
  });
  return <ExpertsApp initialLocale={locale} />;
}
```

Draw your own switch with `useLocale()` (`{ locale, locales, setLocale,
switchable }`) and pass it as `components.LocaleMenu`, or `null` to leave the
switch out.
