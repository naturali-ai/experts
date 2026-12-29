'use client';

import { useMemo, type ComponentType, type ReactNode } from 'react';
import type { ExpertsAppDefinition } from '../defineApp.js';
import { ExpertsProvider, useExperts, type ExpertsProviderProps } from '../hooks.js';
import { LocaleProvider, useLocale, type LocaleProviderProps } from '../locale.js';
import { LOCALES } from '../../shared/locales.js';
import { mountViews } from '../views.js';
import { AccountMenu } from './AccountMenu.js';
import { AppShell } from './AppShell.js';
import { ApprovalCard } from './ApprovalCard.js';
import { ApprovalMode } from './ApprovalMode.js';
import { ApprovalPage, type ApprovalPageComponents } from './ApprovalPage.js';
import { ApprovalsLink } from './ApprovalsLink.js';
import { Brand } from './Brand.js';
import { Chat } from './Chat.js';
import { ChatHeader } from './ChatHeader.js';
import { ChatPage } from './ChatPage.js';
import { ConnectedServices } from './ConnectedServices.js';
import { Connections } from './Connections.js';
import { CreditsPageContext } from './buyCredits.js';
import { CreditHistory } from './CreditHistory.js';
import { CreditPackages } from './CreditPackages.js';
import { Credits } from './Credits.js';
import { CreditsPage, type CreditsPageComponents } from './CreditsPage.js';
import { ConnectionsLink } from './ConnectionsLink.js';
import { Data } from './Data.js';
import { DataLink } from './DataLink.js';
import { DeleteAccount } from './DeleteAccount.js';
import { DeleteAccountLink } from './DeleteAccountLink.js';
import { GroupMembers } from './GroupMembers.js';
import { GroupMenu } from './GroupMenu.js';
import { ProfileMenu } from './ProfileMenu.js';
import { LinkedAccounts } from './LinkedAccounts.js';
import { Mcp } from './Mcp.js';
import { McpConsentPage } from './McpConsentPage.js';
import { NotFound } from './NotFound.js';
import { LocaleMenu } from './LocaleMenu.js';
import type { LocaleMessages } from './messages.js';
import { MessageContent } from './MessageContent.js';
import type { ChatPageComponents } from './parts.js';
import { SessionActions } from './SessionActions.js';
import { SessionDetails } from './SessionDetails.js';
import { SessionList } from './SessionList.js';
import { Sidebar } from './Sidebar.js';
import { SidebarNav } from './SidebarNav.js';
import { SidePanel } from './SidePanel.js';
import { SignedIn, SignedOut } from './SignedIn.js';
import { fillSlots } from './slots.js';
import { SignInPage } from './SignInPage.js';
import { MountContext } from './ViewLink.js';
import { ViewPage } from './ViewPage.js';
import { MessagesContext, useShellText } from './strings.js';
import { ToastProvider } from './Toast.js';

/**
 * The parts `<ExpertsApp/>` renders, one per slot. Each reads what it needs
 * from `useExperts()`; `null` leaves an optional slot out.
 */
export type ExpertsAppComponents = ChatPageComponents &
  CreditsPageComponents &
  ApprovalPageComponents & {
  Brand: ComponentType | null;
  SignInPage: ComponentType<{ brand?: ReactNode }>;
  SessionActions: ComponentType | null;
  /** Opens the person's data; `null` leaves the data page out. */
  DataLink: ComponentType | null;
  SessionList: ComponentType | null;
  /**
   * The active actor's balance and the buy link, above the account menu, when
   * the handler serves credits; `null` leaves it out.
   */
  Credits: ComponentType | null;
  AccountMenu: ComponentType<{ children?: ReactNode }> | null;
  /**
   * The account menu's profile switch, shown when the handler serves
   * profiles; `null` leaves it out.
   */
  ProfileMenu: ComponentType | null;
  /**
   * The account menu's group switch, shown to a person in a group; `null`
   * leaves it out.
   */
  GroupMenu: ComponentType<{ members?: boolean }> | null;
  /** The active group's members, in place of the chat; `null` leaves the page out. */
  GroupMembers: ComponentType | null;
  /** The account menu's language switch; `null` leaves it out. */
  LocaleMenu: ComponentType | null;
  /**
   * The account menu item opening "Connections", the page whose tabs are
   * `Mcp`, `LinkedAccounts` and `ConnectedServices`; `null` leaves the page out.
   */
  ConnectionsLink: ComponentType | null;
  /**
   * The account menu item opening `ApprovalPage`, when the handler serves
   * approvals; `null` leaves it out.
   */
  ApprovalsLink: ComponentType | null;
  /**
   * How the assistant asks and the requests waiting for the person, one of
   * them at `/approvals/{id}`, in place of the chat; `null` leaves the page out.
   */
  ApprovalPage: ComponentType<{ components?: Partial<ApprovalPageComponents> }> | null;
  /** The account menu item opening `DeleteAccount`; `null` leaves account deletion out. */
  DeleteAccountLink: ComponentType | null;
  /** The person's data in the Expert's playbooks, in place of the chat. */
  Data: ComponentType;
  /** The "Connections" tab on connecting an AI client; `null` leaves the tab out. */
  Mcp: ComponentType<{ label?: string }> | null;
  /** The "Connections" tab of the linked accounts; `null` leaves the tab out. */
  LinkedAccounts: ComponentType<{ label?: string }> | null;
  /** The "Connections" tab of the connected services; `null` leaves the tab out. */
  ConnectedServices: ComponentType<{ label?: string }> | null;
  /**
   * The person's credits and the packages on sale, in place of the chat;
   * `null` leaves the page out, and the buy links that lead to it.
   */
  CreditsPage: ComponentType<{ components?: Partial<CreditsPageComponents> }> | null;
  /** Confirms deleting the person's account, in place of the chat. */
  DeleteAccount: ComponentType;
  /** In place of the chat on a path no page has. */
  NotFound: ComponentType;
  /**
   * In place of the shell on `?consent_request=`: the person allows or refuses
   * an AI client; `null` leaves it out.
   */
  McpConsentPage: ComponentType<{ brand?: ReactNode }> | null;
};

export type ExpertsAppProps = Pick<
  ExpertsProviderProps,
  'basePath' | 'fetch' | 'onSignedIn' | 'onSignedOut' | 'paths' | 'views' | 'sidebars' | 'buyCreditsUrl'
> &
  Pick<LocaleProviderProps, 'locale' | 'initialLocale' | 'onLocaleChange'> & {
  /**
   * An app made with `defineApp`. A prop given beside it wins: `messages`
   * text by text, `components` slot by slot; `className` adds to the app's.
   */
  app?: ExpertsAppDefinition;
  /** Where `app`'s views start, such as `/app`; default `/`. `paths` moves the library's pages. */
  mount?: string;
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

// `own` over `base`, text by text.
const mergeMessages = (base?: LocaleMessages, own?: LocaleMessages) => {
  if (!base || !own) return own ?? base;
  const locales = new Set([...Object.keys(base), ...Object.keys(own)]);
  return Object.fromEntries(
    [...locales].map((locale) => [locale, { ...base[locale], ...own[locale] }]),
  );
};

const DEFAULT_COMPONENTS: ExpertsAppComponents = {
  Brand,
  SignInPage,
  SessionActions,
  DataLink,
  SessionList,
  Credits,
  AccountMenu,
  ProfileMenu,
  GroupMenu,
  GroupMembers,
  LocaleMenu,
  ConnectionsLink,
  ApprovalsLink,
  ApprovalPage,
  ApprovalCard,
  ApprovalMode,
  DeleteAccountLink,
  ChatHeader,
  Chat,
  MessageContent,
  SessionDetails,
  SidePanel,
  Data,
  Mcp,
  LinkedAccounts,
  ConnectedServices,
  CreditsPage,
  CreditPackages,
  CreditHistory,
  DeleteAccount,
  NotFound,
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
  const connections =
    (page.kind === 'mcp' || page.kind === 'accounts' || page.kind === 'services') &&
    parts.ConnectionsLink !== null;
  const deleteAccount = page.kind === 'delete-account' && parts.DeleteAccountLink !== null;
  const main = page.kind === 'view' ? (
    <ViewPage />
  ) : page.kind === 'not-found' ? (
    <parts.NotFound />
  ) : data ? (
    <parts.Data />
  ) : connections ? (
    <Connections
      components={{
        Mcp: parts.Mcp,
        LinkedAccounts: parts.LinkedAccounts,
        ConnectedServices: parts.ConnectedServices,
      }}
    />
  ) : page.kind === 'credits' && parts.CreditsPage ? (
    <parts.CreditsPage
      components={{ CreditPackages: parts.CreditPackages, CreditHistory: parts.CreditHistory }}
    />
  ) : page.kind === 'group-members' && parts.GroupMembers ? (
    <parts.GroupMembers />
  ) : page.kind === 'approvals' && parts.ApprovalPage ? (
    <parts.ApprovalPage
      components={{ ApprovalCard: parts.ApprovalCard, ApprovalMode: parts.ApprovalMode }}
    />
  ) : deleteAccount ? (
    <parts.DeleteAccount />
  ) : (
    <ChatPage
      components={{
        ChatHeader: parts.ChatHeader,
        Chat: parts.Chat,
        MessageContent: parts.MessageContent,
        ApprovalCard: parts.ApprovalCard,
        SessionDetails: parts.SessionDetails,
        SidePanel: parts.SidePanel,
      }}
    />
  );
  return (
    <AppShell
      brand={brand}
      left={
        <Sidebar
          footer={
            <>
              {parts.Credits ? <parts.Credits /> : null}
              {parts.AccountMenu ? (
                <parts.AccountMenu>
                  {parts.ProfileMenu ? <parts.ProfileMenu /> : null}
                  {parts.GroupMenu ? <parts.GroupMenu members={parts.GroupMembers !== null} /> : null}
                  {parts.ConnectionsLink ? <parts.ConnectionsLink /> : null}
                  {parts.ApprovalsLink && parts.ApprovalPage ? <parts.ApprovalsLink /> : null}
                  {parts.LocaleMenu ? <parts.LocaleMenu /> : null}
                  {parts.DeleteAccountLink ? <parts.DeleteAccountLink /> : null}
                </parts.AccountMenu>
              ) : null}
            </>
          }
        >
          {brand ? <div className="experts-shell__brand">{brand}</div> : null}
          {parts.SessionActions ? <parts.SessionActions /> : null}
          {parts.DataLink ? <parts.DataLink /> : null}
          <SidebarNav />
          {parts.SessionList ? <parts.SessionList /> : null}
        </Sidebar>
      }
    >
      {main}
    </AppShell>
  );
};

/**
 * The whole page: sign-in for a signed-out person, then the current page's
 * sidebar (`main`, or one of `sidebars`) and the page: the chat with its details and side panel, the person's data,
 * the connections (an AI client, linked accounts, connected services),
 * their credits, the requests waiting for them, deleting the account, or a view's page. Each page has its path (`paths`:
 * `/`, `/data`, `/mcp`, `/accounts` and `/services` for the connections'
 * tabs, `/credits`, `/group-members`, `/approvals`
 * and `/delete-account` by default; a view's `path`); any other path
 * shows that no page has it. The open session is the chat's `?session=`, and
 * an AI client's request to connect `?consent_request=` on any path. What a
 * project supplies is contained: a view that throws shows a message, a part
 * its slot's default, and the chat goes on.
 */
export const ExpertsApp = (props: ExpertsAppProps) => {
  const { app, mount = '/' } = props;
  const appViews = app?.views;
  const appMessages = app?.messages;
  const parts = fillSlots(DEFAULT_COMPONENTS, { ...app?.components, ...props.components });
  const messages = useMemo(
    () => mergeMessages(appMessages, props.messages),
    [appMessages, props.messages],
  );
  const mounted = useMemo(
    () => (appViews ? mountViews(appViews, mount) : undefined),
    [appViews, mount],
  );
  const named = props.locales?.join(',');
  const locales = useMemo(
    () => (named ? named.split(',') : [...new Set([...LOCALES, ...Object.keys(messages ?? {})])]),
    [named, messages],
  );
  const brand = parts.Brand ? <parts.Brand /> : null;
  const className = ['experts-app', app?.className, props.className].filter(Boolean).join(' ');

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
          fetch={props.fetch}
          onSignedIn={props.onSignedIn ?? app?.onSignedIn}
          onSignedOut={props.onSignedOut ?? app?.onSignedOut}
          paths={props.paths}
          views={props.views ?? mounted}
          sidebars={props.sidebars ?? app?.sidebars}
          buyCreditsUrl={props.buyCreditsUrl ?? app?.buyCreditsUrl}
        >
          <MountContext.Provider value={props.views ? '/' : mount}>
            <Page className={className}>
              <ToastProvider>
                <Loading />
                <SignedOut>
                  <parts.SignInPage brand={brand ?? undefined} />
                </SignedOut>
                <SignedIn>
                  <CreditsPageContext.Provider value={parts.CreditsPage !== null}>
                    <SignedInShell parts={parts} brand={brand} />
                  </CreditsPageContext.Provider>
                </SignedIn>
              </ToastProvider>
            </Page>
          </MountContext.Provider>
        </ExpertsProvider>
      </MessagesContext.Provider>
    </LocaleProvider>
  );
};
