'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES, negotiate } from '../shared/locales.js';

export type UseLocale = {
  locale: string;
  locales: string[];
  setLocale: (locale: string) => void;
  /** False when the app fixes the locale and takes no change. */
  switchable: boolean;
};

const LocaleContext = createContext<UseLocale>({
  locale: DEFAULT_LOCALE,
  locales: [DEFAULT_LOCALE],
  setLocale: () => {},
  switchable: false,
});

/** The language the UI speaks and how to change it. */
export const useLocale = (): UseLocale => useContext(LocaleContext);

export type LocaleProviderProps = {
  /** Fixes the locale; the switch shows only with `onLocaleChange`. */
  locale?: string;
  /** The first locale when none is fixed, e.g. from `readLocale` on the server. */
  initialLocale?: string;
  /** The locales a person may choose; `en` and `pt-BR` by default. */
  locales?: string[];
  /** Takes a person's choice in place of the `experts_locale` cookie. */
  onLocaleChange?: (locale: string) => void;
  children?: ReactNode;
};

const readCookie = () =>
  document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${LOCALE_COOKIE}=`))
    ?.slice(LOCALE_COOKIE.length + 1);

const ignore = () => () => {};

export const LocaleProvider = (props: LocaleProviderProps) => {
  const { locale: fixed, onLocaleChange } = props;
  const locales = props.locales ?? LOCALES;
  const key = locales.join(',');
  const [chosen, setChosen] = useState<string | null>(null);
  const cookie = onLocaleChange === undefined;

  const detected = useSyncExternalStore(
    ignore,
    () =>
      negotiate({
        requested: [cookie ? readCookie() : undefined, ...navigator.languages],
        locales: key.split(','),
      }) ?? null,
    () => null,
  );

  const locale = fixed ?? chosen ?? props.initialLocale ?? detected ?? DEFAULT_LOCALE;

  const setLocale = useCallback(
    (next: string) => {
      if (fixed === undefined) setChosen(next);
      if (onLocaleChange) onLocaleChange(next);
      else if (fixed === undefined) {
        document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
      }
    },
    [fixed, onLocaleChange],
  );

  const value = useMemo(
    () => ({
      locale,
      locales: key.split(','),
      setLocale,
      switchable: fixed === undefined || onLocaleChange !== undefined,
    }),
    [locale, key, setLocale, fixed, onLocaleChange],
  );

  return <LocaleContext.Provider value={value}>{props.children}</LocaleContext.Provider>;
};
