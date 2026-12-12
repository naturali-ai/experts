'use client';

import { useLocale } from '../react/locale.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type LocaleMenuProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

/** A locale's own name, in its own language: `Português (Brasil)`. */
const nameOf = (locale: string) => {
  const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
};

/** Account menu items that switch the language; nothing when it cannot change. */
export const LocaleMenu = (props: LocaleMenuProps) => {
  const { locale, locales, setLocale, switchable } = useLocale();
  const text = useShellText(props.messages);
  if (!switchable || locales.length < 2) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  return (
    <div role="group" aria-label={text.language} className="experts-menu__group">
      <p className="experts-menu__caption">{text.language}</p>
      {locales.map((item) => (
        <button
          key={item}
          type="button"
          role="menuitemradio"
          aria-checked={item === locale}
          lang={item}
          className={className}
          onClick={() => setLocale(item)}
        >
          {nameOf(item)}
        </button>
      ))}
    </div>
  );
};
