'use client';

import { useMemo, type ComponentType, type ReactNode } from 'react';
import { ExpertsProvider, useExperts, type ExpertsProviderProps } from '../react/index.js';
import { LocaleProvider, useLocale, type LocaleProviderProps } from '../react/locale.js';
import { LOCALES } from '../shared/locales.js';
import { AccountMenu } from './AccountMenu.js';
import { AppShell } from './AppShell.js';
import { Brand } from './Brand.js';
import { Chat } from './Chat.js';
import { Data } from './Data.js';
import { DataLink } from './DataLink.js';
import { Mcp } from './Mcp.js';
import { McpConsentPage } from './McpConsentPage.js';
import { McpLink } from './McpLink.js';
import { LocaleMenu } from './LocaleMenu.js';
import type { LocaleMessages } from './messages.js';
import { SessionActions } from './SessionActions.js';
import { SessionList } from './SessionList.js';
import { SessionTools } from './SessionTools.js';
import { SignedIn, SignedOut } from './SignedIn.js';
import { SignInPage } from './SignInPage.js';
import { MessagesContext, useShellText } from './strings.js';

/**
 * The parts `<ExpertsApp/>` renders. Each reads what it needs from
 * `useExperts()`; `null` leaves an optional part out.
 */
export type ExpertsAppComponents = {
  Brand: ComponentType | null;
  SignInPage: ComponentType<{ brand?: ReactNode }>;
  SessionActions: ComponentType | null;
  /** Opens the person's data; `null` leaves the data page out. */
  DataLink: ComponentType | null;
  SessionList: ComponentType | null;
  AccountMenu: ComponentType<{ children?: ReactNode }> | null;
  /** The account menu's language switch; `null` leaves it out. */
  LocaleMenu: ComponentType | null;
  /** The account menu item opening `Mcp`; `null` leaves the MCP page out. */
  McpLink: ComponentType | null;
  Chat: ComponentType;
  /** The person's data in the Expert's playbooks, in place of the chat. */
  Data: ComponentType;
  /** How to connect an AI client to the Expert's MCP server, in place of the chat. */
  Mcp: ComponentType;
  /** The right sidebar; `null` renders two columns. */
  SessionTools: ComponentType | null;
  /**
   * In place of the shell on `?consent_request=`: the person allows or refuses
   * an AI client; `null` leaves it out.
   */
  McpConsentPage: ComponentType<{ brand?: ReactNode }> | null;
};

export type ExpertsAppProps = Pick<
  ExpertsProviderProps,
  'basePath' | 'onSignedIn' | 'onSignedOut'
> &
  Pick<LocaleProviderProps, 'locale' | 'initialLocale' | 'onLocaleChange'> & {
  /**
   * The locales a person may choose; by default `en`, `pt-BR` and every
   * locale `messages` names.
   */
  locales?: string[];
  /** Messages by locale and id, over the shipped catalogs. */
  messages?: LocaleMessages;
  /** Replaces or removes parts. */
  components?: Partial<ExpertsAppComponents>;
  className?: string;
};

const DEFAULT_COMPONENTS: ExpertsAppComponents = {
  Brand,
  SignInPage,
  SessionActions,
  DataLink,
  SessionList,
  AccountMenu,
  LocaleMenu,
  McpLink,
  Chat,
  Data,
  Mcp,
  SessionTools,
  McpConsentPage,
};

const Loading = () => {
  const { auth } = useExperts();
  const text = useShellText();
  return auth.status === 'loading' ? (
    <p className="experts-app__loading" aria-busy="true">
      {text.loading}
    </p>
  ) : null;
};

const Page = (props: { className: string; children: ReactNode }) => {
  const { locale } = useLocale();
  return (
    <div className={props.className} lang={locale}>
      {props.children}
    </div>
  );
};

const SignedInShell = (props: { parts: ExpertsAppComponents; brand: ReactNode }) => {
  const { parts, brand } = props;
  const { page } = useExperts();
  if (page.kind === 'consent' && parts.McpConsentPage) {
    return <parts.McpConsentPage brand={brand ?? undefined} />;
  }
  const data = page.kind === 'data' && parts.DataLink !== null;
  const mcp = page.kind === 'mcp' && parts.McpLink !== null;
  const main = data ? <parts.Data /> : mcp ? <parts.Mcp /> : <parts.Chat />;
  return (
    <AppShell
      brand={brand}
      left={
        <>
          {brand ? <div className="experts-shell__brand">{brand}</div> : null}
          {parts.SessionActions ? <parts.SessionActions /> : null}
          {parts.DataLink ? <parts.DataLink /> : null}
          {parts.SessionList ? <parts.SessionList /> : null}
          {parts.AccountMenu ? (
            <parts.AccountMenu>
              {parts.McpLink ? <parts.McpLink /> : null}
              {parts.LocaleMenu ? <parts.LocaleMenu /> : null}
            </parts.AccountMenu>
          ) : null}
        </>
      }
      right={!data && !mcp && parts.SessionTools ? <parts.SessionTools /> : undefined}
    >
      {main}
    </AppShell>
  );
};

/**
 * The whole page: sign-in for a signed-out person, then the session list, the
 * chat and the session's tools, or the person's data. The open session is the
 * URL's `?session=`; the data page is `?view=data`, the MCP page `?view=mcp`,
 * and an AI client's request to connect `?consent_request=`.
 */
export const ExpertsApp = (props: ExpertsAppProps) => {
  const parts = { ...DEFAULT_COMPONENTS, ...props.components };
  const { messages } = props;
  const named = props.locales?.join(',');
  const locales = useMemo(
    () => (named ? named.split(',') : [...new Set([...LOCALES, ...Object.keys(messages ?? {})])]),
    [named, messages],
  );
  const brand = parts.Brand ? <parts.Brand /> : null;
  const className = ['experts-app', props.className].filter(Boolean).join(' ');

  return (
    <LocaleProvider
      locale={props.locale}
      initialLocale={props.initialLocale}
      locales={locales}
      onLocaleChange={props.onLocaleChange}
    >
      <MessagesContext.Provider value={messages}>
        <ExpertsProvider
        basePath={props.basePath}
        onSignedIn={props.onSignedIn}
        onSignedOut={props.onSignedOut}
      >
          <Page className={className}>
            <Loading />
            <SignedOut>
              <parts.SignInPage brand={brand ?? undefined} />
            </SignedOut>
            <SignedIn>
              <SignedInShell parts={parts} brand={brand} />
            </SignedIn>
          </Page>
        </ExpertsProvider>
      </MessagesContext.Provider>
    </LocaleProvider>
  );
};
