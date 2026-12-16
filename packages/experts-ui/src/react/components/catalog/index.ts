import { createI18n, type I18n } from '@ttoss/i18n-core';
import { DEFAULT_LOCALE } from '../../../shared/locales.js';
import type { LocaleMessages } from '../messages.js';
import { EN, type MessageId } from './en.js';
import { PT_BR } from './pt-BR.js';

export type { MessageId };

const SHIPPED: Record<string, Record<string, string>> = { en: EN, 'pt-BR': PT_BR };

export type Catalog = {
  locale: string;
  t: (id: MessageId, values?: Record<string, string | number>) => string;
  /** Every message whose id starts with `prefix`, by the rest of its id. */
  prefixed: (prefix: string) => Record<string, string>;
};

const build = (locale: string, overrides: LocaleMessages): Catalog => {
  const defaults: Record<string, string> = { ...EN, ...overrides[DEFAULT_LOCALE] };
  const messages: Record<string, string> = { ...SHIPPED[locale], ...overrides[locale] };
  const intl: I18n = createI18n({
    locale,
    messages,
    defaultLocale: DEFAULT_LOCALE,
    onError: (error) => {
      if (error.code !== 'MISSING_TRANSLATION') console.error(error);
    },
  });
  const format = (id: string, values?: Record<string, string | number>) =>
    intl.formatMessage({ id, defaultMessage: defaults[id] ?? id }, values);
  return {
    locale,
    t: format,
    prefixed: (prefix) => {
      const ids = new Set([...Object.keys(defaults), ...Object.keys(messages)]);
      return Object.fromEntries(
        [...ids].filter((id) => id.startsWith(prefix)).map((id) => [id.slice(prefix.length), format(id)]),
      );
    },
  };
};

const NONE: LocaleMessages = {};
const cache = new WeakMap<LocaleMessages, Map<string, Catalog>>();

/** One catalog per locale and overrides object. */
export const catalogFor = (locale: string, overrides: LocaleMessages = NONE): Catalog => {
  let byLocale = cache.get(overrides);
  if (!byLocale) cache.set(overrides, (byLocale = new Map()));
  let catalog = byLocale.get(locale);
  if (!catalog) byLocale.set(locale, (catalog = build(locale, overrides)));
  return catalog;
};
