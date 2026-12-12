import { DEFAULT_LOCALE, LOCALES, negotiate } from '../shared/locales.js';

/**
 * The locale to render a page in: the `experts_locale` cookie, then the
 * `Accept-Language` header, then English. Pass it as `initialLocale`.
 */
export const readLocale = (args: {
  cookie: string | null | undefined;
  acceptLanguage: string | null | undefined;
  /** The locales the app offers; `en` and `pt-BR` by default. */
  locales?: string[];
}): string =>
  negotiate({ requested: [args.cookie, args.acceptLanguage], locales: args.locales ?? LOCALES }) ??
  DEFAULT_LOCALE;
