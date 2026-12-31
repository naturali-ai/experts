'use client';

import { useId, useState } from 'react';
import { useExperts } from '../hooks.js';
import { MAIN_SIDEBAR, pathParams, type SidebarGroup, type SidebarItem } from '../sidebars.js';
import type { ViewParams } from '../views.js';
import { ChevronIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { plainClick } from './plainClick.js';
import { Optional, ScreenBoundary, viewKey } from './ScreenBoundary.js';
import { useShellText } from './strings.js';

export type SidebarNavProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

type Link = {
  item: SidebarItem;
  href: string;
  params: Record<string, string>;
  /** The link to the page itself, or to the nearest page above one without a link. */
  current: 'page' | 'above' | null;
};

const pathOf = (href: string) => href.split('?')[0]!;

// The view whose link is marked on `page`: its own, or else the one with the
// longest path that whole segments of the page's path start with.
const markedView = (links: Link[], page: { viewId: string; href: string | null }) => {
  if (links.some((link) => link.item.view.id === page.viewId)) return page.viewId;
  if (!page.href) return null;
  const path = pathOf(page.href);
  const above = links
    .filter((link) => path.startsWith(`${pathOf(link.href)}/`))
    .sort((a, b) => pathOf(b.href).length - pathOf(a.href).length);
  return above[0]?.item.view.id ?? null;
};

const NavLink = (props: { link: Link }) => {
  const { openView } = useExperts();
  const { item, href, params, current } = props.link;
  const { view } = item;
  return (
    <a
      href={href}
      className="experts-nav-item"
      aria-current={current === 'above' ? 'true' : (current ?? undefined)}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        openView(view.id, params);
      }}
    >
      {view.icon ? (
        <Optional>
          <span className="experts-nav-item__icon" aria-hidden="true">
            {view.icon}
          </span>
        </Optional>
      ) : null}
      <span className="experts-nav-item__label">{view.title}</span>
      {view.badge ? (
        <Optional>
          <span className="experts-nav-item__badge">{view.badge}</span>
        </Optional>
      ) : null}
    </a>
  );
};

const Section = (props: { group: SidebarGroup; links: Link[]; params: ViewParams }) => {
  const { section } = props.group;
  const id = useId();
  const holdsCurrent = props.links.some((link) => link.current !== null);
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
          <Optional>
            <span className="experts-nav-item__icon" aria-hidden="true">
              {section.icon}
            </span>
          </Optional>
        ) : null}
        <span className="experts-nav-item__label">
          {section.label ? (
            <ScreenBoundary resetKey={viewKey(section.id, props.params)} fallback={() => section.title}>
              <section.label params={props.params} title={section.title} />
            </ScreenBoundary>
          ) : (
            section.title
          )}
        </span>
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
 * param is left out, and so is a section without links. The current page's
 * link is marked, or that of the nearest page above it.
 */
export const SidebarNav = (props: SidebarNavProps) => {
  const { page, sidebar, viewHref } = useExperts();
  const text = useShellText(props.messages);
  const from: ViewParams = page.kind === 'view' ? page.params : {};
  const linkTo = (item: SidebarItem): Link[] => {
    const params = pathParams(item.view, from);
    const href = viewHref(item.view.id, params);
    return href ? [{ item, href, params, current: null }] : [];
  };
  const groups = sidebar.entries.map((entry) => ({
    entry,
    links: (entry.kind === 'item' ? [entry] : entry.items).flatMap(linkTo),
  }));
  const marked =
    page.kind === 'view'
      ? markedView(
          groups.flatMap((group) => group.links),
          { viewId: page.viewId, href: viewHref(page.viewId, page.params) },
        )
      : null;
  const mark = (link: Link): Link => {
    if (page.kind !== 'view' || link.item.view.id !== marked) return link;
    return { ...link, current: marked === page.viewId ? 'page' : 'above' };
  };
  const entries = groups.flatMap(({ entry, links: unmarked }) => {
    const links = unmarked.map(mark);
    if (entry.kind === 'item') {
      return links.map((link) => <NavLink key={`item:${entry.view.id}`} link={link} />);
    }
    return links.length
      ? [<Section key={`section:${entry.section.id}`} group={entry} links={links} params={from} />]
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
