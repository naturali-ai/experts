'use client';

import {
  createContext,
  useContext,
  useId,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import Markdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { MessageCitation } from '../../shared/citations.js';
import { remarkCitations } from './citationMarks.js';
import type { MessageMarkdownProps } from './MessageMarkdown.js';
import { InlineView } from './InlineView.js';
import { useChatPartText } from './strings.js';
import { ViewLink } from './ViewLink.js';

type Hast = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: Hast[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};

const textOf = (node: Hast | undefined): string =>
  node?.type === 'text' ? (node.value ?? '') : (node?.children ?? []).map(textOf).join('');

const OutLink = (props: { href: string; children: ReactNode }) =>
  props.href.startsWith('#') ? (
    <a className="experts-link" href={props.href}>
      {props.children}
    </a>
  ) : (
    <a className="experts-link" href={props.href} target="_blank" rel="noopener noreferrer">
      {props.children}
    </a>
  );

// The absolute URL of a link written with or without the app's origin.
const absolute = (href: string): string => {
  try {
    return new URL(href, window.location.origin).href;
  } catch {
    return href;
  }
};

const CitationRef = (props: {
  number: number;
  citation: MessageCitation;
  open: boolean;
  onToggle: (open: boolean) => void;
}) => {
  const { number, citation, open, onToggle } = props;
  const text = useChatPartText();
  const id = useId();
  const name = citation.source_name ?? text.citationSource;
  const pages = citation.page === null ? null : text.citationPages(citation.page, citation.page_end);
  const source = pages ? `${name}, ${pages}` : name;
  return (
    <>
      <button
        type="button"
        className="experts-citation"
        aria-label={text.citation(number, source)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={source}
        onClick={() => onToggle(!open)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onToggle(false);
        }}
      >
        {number}
      </button>
      {open ? (
        <span id={id} role="note" className="experts-citation__note">
          <span className="experts-citation__source">{source}</span>
          <q className="experts-citation__quote">{citation.quote}</q>
        </span>
      ) : null}
    </>
  );
};

// The message being rendered, read by components whose identity must not
// change while it streams: a new one would drop a chip's focus.
const BodyContext = createContext<
  MessageMarkdownProps & { cited: number | null; setCited: (index: number | null) => void }
>({ text: '', cited: null, setCited: () => {} });

const BodyLink = ({ href, node, children }: ComponentProps<'a'> & ExtraProps) => {
  const { text, streaming } = useContext(BodyContext);
  if (!href) return <>{children}</>;
  const label = textOf(node as Hast | undefined);
  const bare = /^https?:\/\//.test(label);
  // The next chunk may continue a URL at the very end.
  const start = node?.position?.start.offset;
  if (streaming && bare && start !== undefined && !/\s/.test(text.slice(start))) {
    return <>{children}</>;
  }
  const out = <OutLink href={href}>{children}</OutLink>;
  if (href.startsWith('#')) return out;
  return <ViewLink url={absolute(href)} label={bare ? undefined : label} fallback={out} />;
};

// The link that is a paragraph's only text, as a bare URL; `null` for any other paragraph.
const aloneLink = (node: Hast | undefined) => {
  const children = (node?.children ?? []).filter(
    (child) => !(child.type === 'text' && !child.value?.trim()),
  );
  const [link] = children;
  if (children.length !== 1 || link?.type !== 'element' || link.tagName !== 'a') return null;
  const href = link.properties?.href;
  if (typeof href !== 'string' || !/^https?:\/\/\S+$/.test(textOf(link).trim())) return null;
  return { href, end: link.position?.end.offset };
};

// A paragraph whose only text is one URL may show the view it cites (`<InlineView/>`).
const BodyParagraph = ({ node, children }: ComponentProps<'p'> & ExtraProps) => {
  const { text, streaming } = useContext(BodyContext);
  const plain = <p>{children}</p>;
  const link = aloneLink(node as Hast | undefined);
  if (!link || link.href.startsWith('#')) return plain;
  // The next chunk may continue a URL at the very end.
  if (streaming && (link.end === undefined || !/\s/.test(text.slice(link.end)))) return plain;
  return (
    <InlineView
      url={absolute(link.href)}
      offset={node?.position?.start.offset ?? 0}
      fallback={plain}
    />
  );
};

const Cite = ({ node }: ComponentProps<'cite'> & ExtraProps) => {
  const { citations, cited, setCited } = useContext(BodyContext);
  const index = Number(node?.properties.dataCitation);
  const citation = citations?.[index];
  if (!citation) return null;
  return (
    <CitationRef
      number={index + 1}
      citation={citation}
      open={cited === index}
      onToggle={(open) => setCited(open ? index : null)}
    />
  );
};

const COMPONENTS: Components = {
  a: BodyLink,
  cite: Cite,
  p: BodyParagraph,
  // An image would load from any host the answer names, with no click.
  img: ({ src, alt }) =>
    typeof src === 'string' && src ? <OutLink href={src}>{alt || src}</OutLink> : <>{alt}</>,
  table: ({ children }) => (
    <div className="experts-markdown__table">
      <table>{children}</table>
    </div>
  ),
};

/** `<MessageMarkdown/>`'s body, loaded apart as it holds the parser. */
const MarkdownBody = (props: MessageMarkdownProps) => {
  const { text, citations } = props;
  const prefix = useId();
  // One note at a time, as each lies over the text below its button.
  const [cited, setCited] = useState<number | null>(null);
  const plugins = useMemo(
    () => [remarkGfm, ...(citations?.length ? [remarkCitations({ text, citations })] : [])],
    [citations, text],
  );
  return (
    <BodyContext.Provider value={{ ...props, cited, setCited }}>
      <div className="experts-markdown">
        <Markdown
          remarkPlugins={plugins}
          remarkRehypeOptions={{ clobberPrefix: `${prefix}-` }}
          components={COMPONENTS}
        >
          {text}
        </Markdown>
      </div>
    </BodyContext.Provider>
  );
};

export default MarkdownBody;
