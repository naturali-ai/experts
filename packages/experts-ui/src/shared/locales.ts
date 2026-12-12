import { negotiateLocale } from '@ttoss/i18n-core';

/** The locales experts-ui ships a catalog for; `en` is the source. */
export const LOCALES = ['en', 'pt-BR'];

export const DEFAULT_LOCALE = 'en';

/** Keeps the language a person chose, unless the app takes `onLocaleChange`. */
export const LOCALE_COOKIE = 'experts_locale';

/** The best of `locales` for each request in turn, or `undefined`. */
export const negotiate = (args: {
  requested: (string | null | undefined)[];
  locales: string[];
}): string | undefined => {
  for (const requested of args.requested) {
    if (!requested) continue;
    const match = negotiateLocale({ requested, supported: args.locales });
    if (match) return match;
  }
  return undefined;
};
