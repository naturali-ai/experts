'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useExperts } from '../hooks.js';
import { MAIN_SIDEBAR } from '../sidebars.js';
import { BackIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { Optional, viewKey } from './ScreenBoundary.js';
import { SidebarNav } from './SidebarNav.js';
import { useShellText } from './strings.js';

export type SidebarProps = {
  /** The main sidebar's content; the app's other sidebars show in its place. */
  children?: ReactNode;
  /** At the bottom of every sidebar: the credits and the account menu. */
  footer?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * The current page's sidebar: `children` on `main`; on another, its title,
 * its header, its links and the way back to the main app. When one replaces
 * the other under the person's focus, focus moves to the new one.
 */
export const Sidebar = (props: SidebarProps) => {
  const { page, sidebar, backToMain } = useExperts();
  const text = useShellText(props.messages);
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef(sidebar.id);

  useEffect(() => {
    if (shown.current === sidebar.id) return;
    shown.current = sidebar.id;
    const active = document.activeElement;
    if (!active || active === document.body) root.current?.focus({ preventScroll: true });
  }, [sidebar.id]);

  const params = page.kind === 'view' ? page.params : {};
  const className = ['experts-sidebar', props.className].filter(Boolean).join(' ');
  return (
    <div ref={root} className={className} tabIndex={-1}>
      {sidebar.id === MAIN_SIDEBAR ? (
        props.children
      ) : (
        <>
          <h2 className="experts-sidebar__title">{sidebar.title}</h2>
          {sidebar.header ? (
            <Optional resetKey={viewKey(sidebar.id, params)}>
              <div className="experts-sidebar__header">
                <sidebar.header params={params} />
              </div>
            </Optional>
          ) : null}
          <SidebarNav key={sidebar.id} />
          <div className="experts-sidebar__back">
            <button type="button" className="experts-nav-item" onClick={backToMain}>
              <BackIcon />
              {text.backToMain}
            </button>
          </div>
        </>
      )}
      {props.footer}
    </div>
  );
};
