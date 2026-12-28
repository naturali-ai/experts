'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useExperts } from '../hooks.js';
import { ChevronIcon, LogoutIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type AccountMenuProps = {
  messages?: Partial<ShellMessages>;
  /** More menu items, above "Sign out"; give each the `experts-menu__item` class. */
  children?: ReactNode;
  className?: string;
};

/** The signed-in person and a menu that signs them out. */
export const AccountMenu = (props: AccountMenuProps) => {
  const { auth } = useExperts();
  const text = useShellText(props.messages);
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (menu.current && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const who = auth.actor?.email ?? auth.actor?.name ?? null;
  const label = who ?? text.account;
  const className = ['experts-account', props.className].filter(Boolean).join(' ');

  return (
    <details ref={menu} className={className}>
      <summary className="experts-account__summary">
        <span className="experts-account__avatar" aria-hidden="true">
          {label.replace(/^@/, '').charAt(0)}
        </span>
        <span className="experts-account__name">
          {label}
          {auth.actor?.group ? (
            <span className="experts-account__group">{auth.actor.group.name}</span>
          ) : null}
        </span>
        <ChevronIcon />
      </summary>
      <div className="experts-menu" role="menu">
        {who ? <p className="experts-menu__caption">{who}</p> : null}
        {props.children}
        <button
          type="button"
          role="menuitem"
          className="experts-menu__item experts-menu__item--separated"
          disabled={auth.pending}
          onClick={() => void auth.signOut()}
        >
          <LogoutIcon />
          {text.signOut}
        </button>
      </div>
    </details>
  );
};
