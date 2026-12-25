'use client';

import { useState, type ReactNode } from 'react';
import { useOptionalExperts } from '../hooks.js';
import { CloseIcon, MenuIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type AppShellProps = {
  /** The sidebar: the brand, actions, the session list, the account menu. */
  left?: ReactNode;
  /** Shown in the bar that replaces the sidebar on narrow screens. */
  brand?: ReactNode;
  /** Main: the current page, which lays out its own columns. */
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * The sidebar and main, filling the viewport. On narrow screens the sidebar
 * becomes a drawer, which closes when the person goes to another page or
 * session.
 */
export const AppShell = (props: AppShellProps) => {
  const text = useShellText(props.messages);
  const experts = useOptionalExperts();
  const place = JSON.stringify([experts?.sessionId ?? null, experts?.page ?? null]);
  // The drawer is open for the page and session it was opened on.
  const [drawer, setDrawer] = useState<string | null>(null);
  const open = drawer === place;
  const className = ['experts-shell', props.className].filter(Boolean).join(' ');

  return (
    <div className={className} data-drawer={open ? 'left' : undefined}>
      <header className="experts-shell__bar">
        {props.left ? (
          <button
            type="button"
            className="experts-icon-button"
            aria-label={open ? text.close : text.openMenu}
            aria-expanded={open}
            onClick={() => setDrawer(open ? null : place)}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        ) : null}
        <div className="experts-shell__bar-brand">{props.brand}</div>
      </header>
      {props.left ? <aside className="experts-shell__left">{props.left}</aside> : null}
      <main className="experts-shell__main">{props.children}</main>
      {open ? (
        <div className="experts-shell__scrim" aria-hidden="true" onClick={() => setDrawer(null)} />
      ) : null}
    </div>
  );
};
