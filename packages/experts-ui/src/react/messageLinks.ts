import { matchView, trimPath, type CompiledView, type ViewMatch } from './views.js';

/** A piece of a message's text: plain text, or a URL as written. */
export type MessagePart = { kind: 'text'; text: string } | { kind: 'url'; url: string };

/** A run of a message's text, in bold or not, split into its parts. */
export type MessageRun = { bold: boolean; parts: MessagePart[] };

// A URL runs to the first whitespace or character no URL in text holds.
const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;
const TRAILING_PUNCTUATION = '.,;:!?';

const count = (text: string, char: string) => text.split(char).length - 1;

/**
 * `raw` without what likely closes the sentence around it, not the URL: a
 * trailing `.,;:!?`, a `)` with no `(` to close within the URL, a `**`.
 */
export const trimUrl = (raw: string): string => {
  let url = raw;
  for (;;) {
    const last = url.at(-1);
    if (url.endsWith('**')) url = url.slice(0, -2);
    else if (last && TRAILING_PUNCTUATION.includes(last)) url = url.slice(0, -1);
    else if (last === ')' && count(url, ')') > count(url, '(')) url = url.slice(0, -1);
    else return url;
  }
};

// The URLs in `text` as parts; with `open`, a URL that reaches the end of
// the text may still grow, so it stays text.
const splitUrls = (text: string, open: boolean): MessagePart[] => {
  const parts: MessagePart[] = [];
  let at = 0;
  const push = (piece: string) => {
    if (!piece) return;
    const previous = parts.at(-1);
    if (previous?.kind === 'text') previous.text += piece;
    else parts.push({ kind: 'text', text: piece });
  };
  for (const found of text.matchAll(URL_PATTERN)) {
    const raw = found[0];
    const start = found.index;
    if (open && start + raw.length === text.length) break;
    const url = trimUrl(raw);
    push(text.slice(at, start));
    // `https://` alone, once trimmed, is no link.
    if (url.length > raw.indexOf('//') + 2) parts.push({ kind: 'url', url });
    else push(url);
    at = start + url.length;
  }
  push(text.slice(at));
  return parts;
};

/**
 * Splits a message's text into its `**bold**` runs and, within each, the
 * `http(s)://` URLs it holds. While `streaming`, a URL at the very end of the
 * text stays text: the next chunk may continue it.
 */
export const splitMessage = (text: string, streaming = false): MessageRun[] => {
  const pieces = text.split(/\*\*(.+?)\*\*/g);
  return pieces
    .map((piece, index) => ({
      bold: index % 2 === 1,
      parts: splitUrls(piece, streaming && index === pieces.length - 1),
    }))
    .filter((run) => run.parts.length > 0);
};

/**
 * The view whose page `href` is, with its params: only an absolute URL on
 * `origin` whose path and query a view with a page matches (`parse`
 * included); `null` otherwise. A path that is no view's from the site's root,
 * nor one of the library's `pages`, is read from `mount`, as `defineApp` and
 * the Expert's instructions write it.
 */
export const matchViewUrl = (args: {
  views: readonly CompiledView[];
  href: string;
  origin: string;
  mount: string;
  pages: readonly string[];
}): ViewMatch | null => {
  const { views, href, origin } = args;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const { pathname, searchParams } = url;
  const match = matchView(views, pathname, searchParams);
  const mount = trimPath(args.mount);
  if (match || mount === '/' || args.pages.includes(trimPath(pathname))) return match;
  return matchView(views, `${mount}${pathname}`, searchParams);
};
