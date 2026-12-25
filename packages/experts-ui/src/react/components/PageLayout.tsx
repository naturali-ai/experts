'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { ShellMessages } from './messages.js';
import { plainClick } from './plainClick.js';
import { useShellText } from './strings.js';

/** One step of a page's breadcrumbs; the last one is the page itself. */
export type Breadcrumb = {
  label: ReactNode;
  /** A link to a page of another app, or a view's `viewHref()`; `null` is no link. */
  href?: string | null;
  /** Goes there inside the app, such as `openData()` from `useExperts()`. */
  onSelect?: () => void;
};

export type PageLayoutProps = {
  /** Left out while the page is still loading what names it. */
  title?: ReactNode;
  /** A short label above the title: what kind of page it is. */
  eyebrow?: ReactNode;
  /** One paragraph under the title. */
  description?: ReactNode;
  /** Where the page is, from the top; the last step is this page. */
  breadcrumbs?: Breadcrumb[];
  /** Buttons for the whole page, under the description. */
  actions?: ReactNode;
  /** The page's content, usually `<PageSection/>`s. */
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

const Step = (props: { step: Breadcrumb; current: boolean }) => {
  const { step, current } = props;
  if (current) return <span aria-current="page">{step.label}</span>;
  if (step.href) {
    return (
      <a
        className="experts-link"
        href={step.href}
        onClick={
          step.onSelect
            ? (event) => {
                if (!plainClick(event)) return;
                event.preventDefault();
                step.onSelect?.();
              }
            : undefined
        }
      >
        {step.label}
      </a>
    );
  }
  if (step.onSelect) {
    return (
      <button type="button" className="experts-link" onClick={step.onSelect}>
        {step.label}
      </button>
    );
  }
  return <span>{step.label}</span>;
};

/**
 * A page of main other than the chat: breadcrumbs, an eyebrow, the title, a
 * description and the page's actions, then its content in one scrolling
 * column. "Your data" and "Connect an AI" are drawn with it.
 */
export const PageLayout = (props: PageLayoutProps) => {
  const text = useShellText(props.messages);
  const className = ['experts-data', 'experts-page', props.className].filter(Boolean).join(' ');
  const steps = props.breadcrumbs ?? [];
  return (
    <div className={className}>
      <div className="experts-data__scroll">
        {steps.length ? (
          <nav className="experts-page__breadcrumbs" aria-label={text.breadcrumbs}>
            <ol>
              {steps.map((step, index) => (
                <li key={index}>
                  <Step step={step} current={index === steps.length - 1} />
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        {props.title ? (
          <header className="experts-data__header">
            {props.eyebrow ? <p className="experts-label">{props.eyebrow}</p> : null}
            <h1 className="experts-data__title">{props.title}</h1>
            {props.description ? <p className="experts-data__intro">{props.description}</p> : null}
            {props.actions ? <div className="experts-data__actions">{props.actions}</div> : null}
          </header>
        ) : null}
        {props.children}
      </div>
    </div>
  );
};

export type PageSectionProps = {
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** A part of a `<PageLayout/>`, under a rule, with its own heading. */
export const PageSection = (props: PageSectionProps) => {
  const className = ['experts-page__section', props.className].filter(Boolean).join(' ');
  return (
    <section className={className}>
      {props.title ? <h2 className="experts-data__heading">{props.title}</h2> : null}
      {props.description ? <p className="experts-data__intro">{props.description}</p> : null}
      {props.children}
    </section>
  );
};

/** One tab of `<PageTabs/>`. */
export type PageTab = {
  /** Unique among the tabs; what `selected` and `onSelect` name. */
  id: string;
  label: ReactNode;
};

export type PageTabsProps = {
  tabs: PageTab[];
  /** The `id` of the tab shown. */
  selected: string;
  /** Shows a tab: go to its path for a tab of the page, set state for one in a section. */
  onSelect: (id: string) => void;
  /** Names the tabs for assistive technology, when nothing on screen does. */
  label?: string;
  /** The `id` of the panel the tabs show, for `aria-controls`. */
  panelId?: string;
  /** The tabs' ids start with it: tab `x` is `{idPrefix}-x`, for a panel's `aria-labelledby`. */
  idPrefix?: string;
  className?: string;
};

const target = (key: string, index: number, last: number): number | null => {
  if (key === 'ArrowRight') return index === last ? 0 : index + 1;
  if (key === 'ArrowLeft') return index === 0 ? last : index - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
};

/**
 * Tabs: the views of one subject a person switches between. Draws nothing for
 * fewer than two: one view is shown on its own. The arrow keys, Home and End
 * move between them.
 */
export const PageTabs = (props: PageTabsProps) => {
  const generated = useId();
  const prefix = props.idPrefix ?? generated;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  if (props.tabs.length < 2) return null;
  const className = ['experts-tabs', props.className].filter(Boolean).join(' ');
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = target(event.key, index, props.tabs.length - 1);
    const tab = next === null ? undefined : props.tabs[next];
    if (next === null || !tab) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    props.onSelect(tab.id);
  };
  return (
    <div className={className} role="tablist" aria-label={props.label}>
      {props.tabs.map((tab, index) => {
        const selected = tab.id === props.selected;
        return (
          <button
            key={tab.id}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${prefix}-${tab.id}`}
            aria-selected={selected}
            aria-controls={props.panelId}
            tabIndex={selected ? 0 : -1}
            className="experts-tabs__tab"
            onClick={() => props.onSelect(tab.id)}
            onKeyDown={(event) => move(event, index)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};
