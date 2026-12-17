'use client';

import type { ReactNode } from 'react';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

/** One step of a page's breadcrumbs; the last one is the page itself. */
export type Breadcrumb = {
  label: ReactNode;
  /** A link to a page of another app, or one that reloads. */
  href?: string;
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
