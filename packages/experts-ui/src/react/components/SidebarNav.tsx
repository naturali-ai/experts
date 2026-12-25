'use client';

import { useId, useState } from 'react';
import { useExperts } from '../hooks.js';
import { MAIN_SIDEBAR, pathParams, type SidebarGroup, type SidebarItem } from '../sidebars.js';
import { ChevronIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { plainClick } from './plainClick.js';
import { useShellText } from './strings.js';

export type SidebarNavProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

type Link = { item: SidebarItem; href: string; params: Record<string, string>; current: boolean };

const NavLink = (props: { link: Link }) => {
  const { openView } = useExperts();
  const { item, href, params, current } = props.link;
  const { view } = item;
  return (
    <a
      href={href}
      className="experts-nav-item"
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        openView(view.id, params);
      }}
    >
      {view.icon ? (
        <span className="experts-nav-item__icon" aria-hidden="true">
          {view.icon}
        </span>
      ) : null}
      <span className="experts-nav-item__label">{view.title}</span>
      {view.badge ? <span className="experts-nav-item__badge">{view.badge}</span> : null}
    </a>
  );
};

const Section = (props: { group: SidebarGroup; links: Link[] }) => {
  const { section } = props.group;
  const id = useId();
  const holdsCurrent = props.links.some((link) => link.current);
  // Arriving at one of its pages opens the section; only the person closes it,
  // so the links never move under them.
  const [open, setOpen] = useState(holdsCurrent);
  const [held, setHeld] = useState(holdsCurrent);
  if (held !== holdsCurrent) {
    setHeld(holdsCurrent);
    if (holdsCurrent) setOpen(true);
  }
  return (
    <div className="experts-nav-section">
      <button
        type="button"
        className={`experts-nav-item${!open && holdsCurrent ? ' experts-nav-item--active' : ''}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {section.icon ? (
          <span className="experts-nav-item__icon" aria-hidden="true">
            {section.icon}
          </span>
        ) : null}
        <span className="experts-nav-item__label">{section.title}</span>
        <ChevronIcon />
      </button>
      <div id={id} className="experts-nav-section__items" hidden={!open}>
        {open
          ? props.links.map((link) => (
              <NavLink key={link.item.view.id} link={link} />
            ))
          : null}
      </div>
    </div>
  );
};

/**
 * The links to the views placed in the current page's sidebar, in its
 * sections. A link keeps the page's params its path names; one missing a
 * param is left out, and so is a section without links.
 */
export const SidebarNav = (props: SidebarNavProps) => {
  const { page, sidebar, viewHref } = useExperts();
  const text = useShellText(props.messages);
  const from = page.kind === 'view' ? page.params : {};
  const linkTo = (item: SidebarItem): Link[] => {
    const params = pathParams(item.view, from);
    const href = viewHref(item.view.id, params);
    const current = page.kind === 'view' && page.viewId === item.view.id;
    return href ? [{ item, href, params, current }] : [];
  };
  const entries = sidebar.entries.flatMap((entry) => {
    if (entry.kind === 'item') {
      return linkTo(entry).map((link) => <NavLink key={`item:${entry.view.id}`} link={link} />);
    }
    const links = entry.items.flatMap(linkTo);
    return links.length
      ? [<Section key={`section:${entry.section.id}`} group={entry} links={links} />]
      : [];
  });
  if (!entries.length) return null;
  const className = [
    'experts-nav',
    sidebar.id === MAIN_SIDEBAR ? 'experts-nav--main' : null,
    props.className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <nav className={className} aria-label={sidebar.title ?? text.pages}>
      {entries}
    </nav>
  );
};
