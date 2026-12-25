import type { ComponentType, ReactNode } from 'react';

/** A view's parameters, by name. They come from a URL or the agent: untrusted. */
export type ViewParams = Record<string, string>;

/** Where a view's link goes in a sidebar. */
export type ViewPlace = {
  /** One of the sidebar's sections; outside them without one. */
  section?: string;
  /** Its place in the section, or in the sidebar; without one, last. */
  order?: number;
};

/**
 * Something of the app's own that the side panel, a page of its own or both
 * show, named by `id` and opened with `params`.
 */
export type ExpertsView = {
  /** Names the view for `openPanel(id)`, `openView(id)` and `viewHref(id)`. */
  id: string;
  /** In the side panel's bar, the chat's chips and the sidebars. */
  title: string;
  /**
   * Names what the view shows with `params`, such as a project's name, in the
   * chat's chips; the title when it answers nothing.
   */
  label?: (params: ViewParams) => string | null | undefined;
  /** In the chat's chips and the sidebars. */
  icon?: ReactNode;
  /** Beside the title in the sidebars, such as a count or "Beta". */
  badge?: ReactNode;
  /**
   * The page's path from the site's root, such as `/projects/:project/runs`:
   * each `:name` segment is a required parameter; any other parameter goes
   * in the query. Required with `page`.
   */
  path?: string;
  /** Renders the view in the side panel. */
  panel?: ComponentType<{ params: ViewParams }>;
  /** Renders the view as a page of its own, at `path`. */
  page?: ComponentType<{ params: ViewParams }>;
  /**
   * The page draws its own `<PageLayout/>`: a title from what it loaded,
   * breadcrumbs, actions. Without it, the page renders under `title`.
   */
  ownLayout?: boolean;
  /** The sidebars with a link to the page, and where in each, by the sidebar's id. */
  nav?: Record<string, ViewPlace>;
  /**
   * The sidebar the page shows. Default the one `nav` names, or `main`;
   * required when `nav` names several.
   */
  sidebar?: string;
  /** Checks and normalizes the parameters; `null` rejects them. */
  parse?: (params: ViewParams) => ViewParams | null;
};

/** One segment of a view's path: literal text, or a required parameter. */
export type PathSegment = { kind: 'static'; value: string } | { kind: 'param'; name: string };

/** A view with its path split into segments; `segments` is `null` without a path. */
export type CompiledView = ExpertsView & { segments: PathSegment[] | null };

// The parameters the library's own pages read from the URL.
export const SESSION_PARAM = 'session';
export const PLAYBOOK_PARAM = 'playbook';
export const CASE_PARAM = 'case';
export const CONSENT_REQUEST_PARAM = 'consent_request';

const RESERVED_PARAMS: readonly string[] = [
  SESSION_PARAM,
  PLAYBOOK_PARAM,
  CASE_PARAM,
  CONSENT_REQUEST_PARAM,
];

const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Splits `path` into segments; throws, naming `id`, on a malformed path. */
export const compilePath = (id: string, path: string): PathSegment[] => {
  if (!path.startsWith('/')) {
    throw new Error(`View "${id}": path "${path}" must start with "/".`);
  }
  const parts = path.slice(1).split('/');
  const segments: PathSegment[] = [];
  const names = new Set<string>();
  for (const part of parts) {
    if (part === '') {
      throw new Error(`View "${id}": path "${path}" has an empty segment.`);
    }
    if (!part.startsWith(':')) {
      segments.push({ kind: 'static', value: part });
      continue;
    }
    const name = part.slice(1);
    if (!PARAM_NAME.test(name)) {
      throw new Error(`View "${id}": path "${path}" has an invalid parameter name "${name}".`);
    }
    if (names.has(name)) {
      throw new Error(`View "${id}": path "${path}" repeats the parameter "${name}".`);
    }
    if (RESERVED_PARAMS.includes(name)) {
      throw new Error(
        `View "${id}": the parameter "${name}" is reserved (${RESERVED_PARAMS.join(', ')}).`,
      );
    }
    names.add(name);
    segments.push({ kind: 'param', name });
  }
  return segments;
};

// The path's shape: every parameter is a wildcard.
const shape = (segments: PathSegment[]) =>
  segments.map((segment) => (segment.kind === 'param' ? ':' : `/${segment.value}`)).join('/');

// Whether `segments` matches the literal path `path`.
const matchesLiteral = (segments: PathSegment[], path: string) => {
  const parts = path === '/' ? [] : path.slice(1).split('/');
  return (
    parts.length === segments.length &&
    segments.every((segment, index) => segment.kind === 'param' || segment.value === parts[index])
  );
};

/**
 * Checks the app's views and compiles their paths; throws an Error naming the
 * view on the first problem. `pages` are the library's own pages' paths,
 * which no view may take.
 */
export const compileViews = (
  views: readonly ExpertsView[],
  pages: Record<string, string>,
): CompiledView[] => {
  const ids = new Set<string>();
  const shapes = new Map<string, string>();
  return views.map((view) => {
    const { id } = view;
    if (ids.has(id)) throw new Error(`View "${id}": another view has the same id.`);
    ids.add(id);
    if (!view.panel && !view.page) {
      throw new Error(`View "${id}": give it a panel, a page or both.`);
    }
    if (view.ownLayout && !view.page) {
      throw new Error(`View "${id}": only a view with a page has its own layout.`);
    }
    if (view.path === undefined) {
      if (view.page) throw new Error(`View "${id}": a view with a page needs a path.`);
      return { ...view, segments: null };
    }
    const segments = compilePath(id, view.path);
    for (const [name, path] of Object.entries(pages)) {
      if (matchesLiteral(segments, path)) {
        throw new Error(
          `View "${id}": path "${view.path}" takes the library's ${name} page (${path}).`,
        );
      }
    }
    const key = shape(segments);
    const other = shapes.get(key);
    if (other !== undefined) {
      throw new Error(`View "${id}": path "${view.path}" has the same shape as view "${other}".`);
    }
    shapes.set(key, id);
    return { ...view, segments };
  });
};

/** The view's parameters after its `parse`, or `null` when it rejects them. */
export const parseViewParams = (view: ExpertsView, params: ViewParams): ViewParams | null => {
  const own = { ...params };
  return view.parse ? view.parse(own) : own;
};

/** The view's name with `params`: its `label`, or its title. */
export const viewLabel = (view: ExpertsView, params: ViewParams): string =>
  view.label?.({ ...params }) || view.title;

/**
 * The URL of the view's page with `params`: the path's parameters filled
 * and encoded, the rest in the query sorted by name (but the library's own,
 * such as `session`, which are dropped). `null` without a page,
 * when a required parameter is missing or empty, or when `parse` rejects them.
 */
export const compiledViewHref = (view: CompiledView, params: ViewParams): string | null => {
  if (!view.page || !view.segments) return null;
  const parsed = parseViewParams(view, params);
  if (!parsed) return null;
  const used = new Set<string>();
  const parts: string[] = [];
  for (const segment of view.segments) {
    if (segment.kind === 'static') {
      parts.push(segment.value);
      continue;
    }
    const value = parsed[segment.name];
    if (!value) return null;
    used.add(segment.name);
    parts.push(encodeURIComponent(value));
  }
  // The library's own parameters never go in a view's query.
  const search = Object.keys(parsed)
    .filter((name) => !used.has(name) && !RESERVED_PARAMS.includes(name) && parsed[name])
    .sort()
    .map((name) => `${encodeURIComponent(name)}=${encodeURIComponent(parsed[name]!)}`)
    .join('&');
  return `/${parts.join('/')}${search ? `?${search}` : ''}`;
};

/** A view whose page a URL shows, with the params read from it. */
export type ViewMatch = { view: CompiledView; params: ViewParams };

/** A path without its trailing slashes; the root stays `/`. */
export const trimPath = (path: string): string => path.replace(/\/+$/, '') || '/';

// The path's segments, decoded; `null` when one is empty or not valid
// percent-encoding, which no view matches.
const decodePath = (pathname: string): string[] | null => {
  const path = trimPath(pathname);
  if (path === '/') return [];
  const parts: string[] = [];
  for (const part of path.slice(1).split('/')) {
    if (part === '') return null;
    try {
      parts.push(decodeURIComponent(part));
    } catch {
      return null;
    }
  }
  return parts;
};

// Whether `a` is more specific than `b`: at the first segment where they
// differ, `a` is static and `b` a param.
const moreSpecific = (a: PathSegment[], b: PathSegment[]) => {
  for (let index = 0; index < a.length; index += 1) {
    const one = a[index]!.kind;
    const other = b[index]!.kind;
    if (one !== other) return one === 'static';
  }
  return false;
};

/**
 * The view whose page shows `pathname` with the query `search`, and its params
 * after `parse`; `null` when none does. Only views with a page match. Each
 * segment is decoded; an empty or malformed one matches nothing. A static
 * segment beats a `:param`, whatever the views' order. The query's params,
 * but the library's own and empty ones, are the view's optional params; a
 * path param beats a query param of the same name. The most specific view
 * owns the URL: when its `parse` rejects the params, nothing matches.
 */
export const matchView = (
  views: readonly CompiledView[],
  pathname: string,
  search: URLSearchParams | string = '',
): ViewMatch | null => {
  const parts = decodePath(pathname);
  if (!parts) return null;
  let best: CompiledView | null = null;
  for (const view of views) {
    const { segments } = view;
    if (!view.page || !segments || segments.length !== parts.length) continue;
    const fits = segments.every(
      (segment, index) => segment.kind === 'param' || segment.value === parts[index],
    );
    if (fits && (!best || moreSpecific(segments, best.segments!))) best = view;
  }
  if (!best) return null;
  // A Map, so a name such as `__proto__` or `toString` is a param like any other.
  const params = new Map<string, string>();
  const query = typeof search === 'string' ? new URLSearchParams(search) : search;
  for (const [name, value] of query) {
    if (value && !RESERVED_PARAMS.includes(name) && !params.has(name)) params.set(name, value);
  }
  best.segments!.forEach((segment, index) => {
    if (segment.kind === 'param') params.set(segment.name, parts[index]!);
  });
  const parsed = parseViewParams(best, Object.fromEntries(params));
  return parsed ? { view: best, params: parsed } : null;
};
