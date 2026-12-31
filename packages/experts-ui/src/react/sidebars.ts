import type { ComponentType, ReactNode } from 'react';
import type { CompiledView, ViewParams } from './views.js';

/** The sidebar every app has: conversations, the person's data and the views placed in it. */
export const MAIN_SIDEBAR = 'main';

/** A collapsible group of a sidebar's items. */
export type ExpertsSidebarSection = {
  /** Names the section for a view's `nav`; unique in its sidebar. */
  id: string;
  title: string;
  icon?: ReactNode;
  /** Its place among the sidebar's sections and the items outside them. */
  order?: number;
};

/**
 * A sidebar of the app. One shows at a time: the one of the page the URL
 * names. `main` always exists; name it only to give it sections.
 */
export type ExpertsSidebar = {
  /** Names the sidebar for a view's `nav` and `sidebar`. */
  id: string;
  /** At the top, in the brand's place. Required, except on `main`, which has none. */
  title?: string;
  /** Under the title, such as a switch between projects; gets the page's params. */
  header?: ComponentType<{ params: ViewParams }>;
  sections?: ExpertsSidebarSection[];
  /**
   * At the bottom, a link to a view's page in the sidebar above this one, in
   * place of "Back to main app"; it keeps the page's params the view's path
   * names. Not on `main`.
   */
  back?: { view: string; title: string };
};

/** A view's link in a sidebar. */
export type SidebarItem = { kind: 'item'; view: CompiledView };

/** A section with its views' links. */
export type SidebarGroup = { kind: 'section'; section: ExpertsSidebarSection; items: SidebarItem[] };

/** A sidebar with its entries in the order they show. */
export type CompiledSidebar = ExpertsSidebar & { entries: (SidebarItem | SidebarGroup)[] };

export type CompiledSidebars = {
  sidebars: CompiledSidebar[];
  /** The sidebar each view's page shows, by the view's id. */
  byView: Map<string, string>;
};

// By `order`; without one, last and as declared.
const byOrder = <T extends { order?: number }>(a: T, b: T) => {
  const one = a.order ?? Infinity;
  const other = b.order ?? Infinity;
  return one === other ? 0 : one - other;
};

const checkSidebars = (sidebars: readonly ExpertsSidebar[]): ExpertsSidebar[] => {
  const ids = new Set<string>();
  for (const { id, title, header, back, sections = [] } of sidebars) {
    if (ids.has(id)) throw new Error(`Sidebar "${id}": another sidebar has the same id.`);
    ids.add(id);
    if (id === MAIN_SIDEBAR && (title !== undefined || header)) {
      throw new Error(`Sidebar "${id}": it shows the brand, not a title or a header.`);
    }
    if (id === MAIN_SIDEBAR && back) {
      throw new Error(`Sidebar "${id}": it is the top one, with nothing to go back to.`);
    }
    if (id !== MAIN_SIDEBAR && !title) throw new Error(`Sidebar "${id}": give it a title.`);
    const names = new Set<string>();
    for (const section of sections) {
      if (names.has(section.id)) {
        throw new Error(`Sidebar "${id}": two sections are named: section "${section.id}".`);
      }
      names.add(section.id);
    }
  }
  return ids.has(MAIN_SIDEBAR) ? [...sidebars] : [{ id: MAIN_SIDEBAR }, ...sidebars];
};

const sidebarOf = (view: CompiledView): string => {
  if (view.sidebar !== undefined) return view.sidebar;
  const places = Object.keys(view.nav ?? {});
  if (places.length > 1) {
    throw new Error(
      `View "${view.id}": it is in several sidebars (${places.join(', ')}); name in "sidebar" the one its page shows.`,
    );
  }
  return places[0] ?? MAIN_SIDEBAR;
};

/**
 * Checks the app's sidebars and the views' places in them; throws an Error
 * naming the sidebar or the view on the first problem.
 */
export const compileSidebars = (
  own: readonly ExpertsSidebar[],
  views: readonly CompiledView[],
): CompiledSidebars => {
  const sidebars = checkSidebars(own);
  const byId = new Map(sidebars.map((sidebar) => [sidebar.id, sidebar]));
  const byView = new Map<string, string>();
  for (const view of views) {
    if (!view.page && (view.nav || view.sidebar !== undefined)) {
      throw new Error(`View "${view.id}": only a view with a page has a place in a sidebar.`);
    }
    for (const [id, place] of Object.entries(view.nav ?? {})) {
      const sidebar = byId.get(id);
      if (!sidebar) throw new Error(`View "${view.id}": no sidebar is named "${id}".`);
      if (
        place.section !== undefined &&
        !sidebar.sections?.some((section) => section.id === place.section)
      ) {
        throw new Error(
          `View "${view.id}": sidebar "${id}" has no section named "${place.section}".`,
        );
      }
    }
    const shown = sidebarOf(view);
    if (!byId.has(shown)) throw new Error(`View "${view.id}": no sidebar is named "${shown}".`);
    byView.set(view.id, shown);
  }
  for (const { id, back } of sidebars) {
    if (!back) continue;
    const view = views.find((one) => one.id === back.view);
    if (!view?.page) {
      throw new Error(`Sidebar "${id}": "back" names no view with a page: "${back.view}".`);
    }
    if (byView.get(view.id) === id) {
      throw new Error(`Sidebar "${id}": "back" goes to "${back.view}", whose page shows this same sidebar.`);
    }
  }

  const itemsOf = (sidebar: string, section: string | undefined) =>
    views
      .flatMap((view) => {
        const place = view.nav?.[sidebar];
        return place && place.section === section ? [{ view, order: place.order }] : [];
      })
      .sort(byOrder)
      .map(({ view, order }) => ({ order, entry: { kind: 'item' as const, view } }));

  return {
    byView,
    sidebars: sidebars.map((sidebar) => {
      const groups = (sidebar.sections ?? []).map((section) => ({
        order: section.order,
        entry: {
          kind: 'section' as const,
          section,
          items: itemsOf(sidebar.id, section.id).map((item) => item.entry),
        },
      }));
      return {
        ...sidebar,
        entries: [...itemsOf(sidebar.id, undefined), ...groups]
          .sort(byOrder)
          .map(({ entry }) => entry),
      };
    }),
  };
};

/**
 * The params a link from a page with `params` to `view` keeps: those the
 * view's path names. The rest are the page's own.
 */
export const pathParams = (view: CompiledView, params: ViewParams): ViewParams =>
  Object.fromEntries(
    (view.segments ?? []).flatMap((segment) => {
      const value = segment.kind === 'param' ? params[segment.name] : undefined;
      return segment.kind === 'param' && value ? [[segment.name, value]] : [];
    }),
  );
