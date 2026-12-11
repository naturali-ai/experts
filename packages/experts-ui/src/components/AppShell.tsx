'use client';

import { useState, type ReactNode } from 'react';
import { useOptionalExperts } from '../react/index.js';
import { CloseIcon, MenuIcon, PanelIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type AppShellProps = {
  /** The left sidebar: actions, the session list, the account menu. */
  left?: ReactNode;
  /** The right sidebar: the open session's tools. Left out, there is none. */
  right?: ReactNode;
  /** Shown in the bar that replaces the sidebars on narrow screens. */
  brand?: ReactNode;
  /** The center: the chat. */
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

type Drawer = { side: 'left' | 'right'; sessionId: string | null } | null;

/**
 * Three columns that fill the viewport. On narrow screens the sidebars become
 * drawers, which close when another session is selected.
 */
export const AppShell = (props: AppShellProps) => {
  const text = useShellText(props.messages);
  const experts = useOptionalExperts();
  const sessionId = experts?.sessionId ?? null;
  const [drawer, setDrawer] = useState<Drawer>(null);
  const open = drawer && drawer.sessionId === sessionId ? drawer.side : null;
  const toggle = (side: 'left' | 'right') =>
    setDrawer(open === side ? null : { side, sessionId });
  const className = ['experts-shell', props.className].filter(Boolean).join(' ');

  return (
    <div className={className} data-drawer={open ?? undefined}>
      <header className="experts-shell__bar">
        {props.left ? (
          <button
            type="button"
            className="experts-icon-button"
            aria-label={open === 'left' ? text.close : text.openMenu}
            aria-expanded={open === 'left'}
            onClick={() => toggle('left')}
          >
            {open === 'left' ? <CloseIcon /> : <MenuIcon />}
          </button>
        ) : null}
        <div className="experts-shell__bar-brand">{props.brand}</div>
        {props.right ? (
          <button
            type="button"
            className="experts-icon-button"
            aria-label={open === 'right' ? text.close : text.openTools}
            aria-expanded={open === 'right'}
            onClick={() => toggle('right')}
          >
            {open === 'right' ? <CloseIcon /> : <PanelIcon />}
          </button>
        ) : null}
      </header>
      {props.left ? <aside className="experts-shell__left">{props.left}</aside> : null}
      <main className="experts-shell__main">{props.children}</main>
      {props.right ? <aside className="experts-shell__right">{props.right}</aside> : null}
      {open ? (
        <div className="experts-shell__scrim" aria-hidden="true" onClick={() => setDrawer(null)} />
      ) : null}
    </div>
  );
};
