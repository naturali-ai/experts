'use client';

import { createContext, useContext, useMemo } from 'react';
import { useLocale } from '../locale.js';
import { catalogFor, type Catalog } from './catalog/index.js';
import type {
  ApprovalsMessages,
  ChatMessages,
  ConnectedServicesMessages,
  ConnectionsMessages,
  CreditsMessages,
  DataMessages,
  DeleteAccountMessages,
  LinkedAccountsMessages,
  ErrorMessages,
  LocaleMessages,
  McpConsentMessages,
  McpMessages,
  ShellMessages,
  SignInMessages,
  ProfilesMessages,
  GroupsMessages,
} from './messages.js';
import {
  approvalsText,
  chatErrors,
  chatText,
  connectedServicesText,
  connectionsText,
  consentText,
  creditsText,
  dataText,
  deleteAccountText,
  linkedAccountsText,
  mcpText,
  shellText,
  signInErrors,
  signInText,
  profilesText,
  groupsText,
} from './text.js';

/** The app's messages by locale, over the shipped catalogs. */
export const MessagesContext = createContext<LocaleMessages | undefined>(undefined);

const useCatalog = (): Catalog => {
  const overrides = useContext(MessagesContext);
  const { locale } = useLocale();
  return catalogFor(locale, overrides);
};

/** A part's texts in the current locale; the part's own props override them. */
const usePart = <T extends object>(build: (catalog: Catalog) => T, own?: Partial<T>): T => {
  const catalog = useCatalog();
  const base = useMemo(() => build(catalog), [build, catalog]);
  return own ? { ...base, ...own } : base;
};

export const useShellText = (own?: Partial<ShellMessages>) => usePart(shellText, own);
export const useDataText = (own?: Partial<DataMessages>) => usePart(dataText, own);
export const useConnectionsText = (own?: Partial<ConnectionsMessages>) =>
  usePart(connectionsText, own);
export const useMcpText = (own?: Partial<McpMessages>) => usePart(mcpText, own);
export const useConsentText = (own?: Partial<McpConsentMessages>) => usePart(consentText, own);
export const useLinkedAccountsText = (own?: Partial<LinkedAccountsMessages>) =>
  usePart(linkedAccountsText, own);
export const useConnectedServicesText = (own?: Partial<ConnectedServicesMessages>) =>
  usePart(connectedServicesText, own);
export const useProfilesText = (own?: Partial<ProfilesMessages>) =>
  usePart(profilesText, own);
export const useGroupsText = (own?: Partial<GroupsMessages>) => usePart(groupsText, own);
export const useCreditsText = (own?: Partial<CreditsMessages>) => usePart(creditsText, own);
export const useApprovalsText = (own?: Partial<ApprovalsMessages>) => usePart(approvalsText, own);
export const useDeleteAccountText = (own?: Partial<DeleteAccountMessages>) =>
  usePart(deleteAccountText, own);

export const useChatText = (own?: Partial<ChatMessages>, ownErrors?: Partial<ErrorMessages>) => ({
  text: usePart(chatText, own),
  errors: usePart(chatErrors, ownErrors),
});

/** `<Chat/>`'s texts, its `messages` included, for the parts it renders. */
export const ChatTextContext = createContext<ChatMessages | null>(null);

export const useChatPartText = (): ChatMessages => {
  const { text } = useChatText();
  return useContext(ChatTextContext) ?? text;
};

export const useSignInText = (
  own?: Partial<SignInMessages>,
  ownErrors?: Partial<ErrorMessages>,
) => ({
  text: usePart(signInText, own),
  errors: usePart(signInErrors, ownErrors),
});

export const errorText = (
  errors: Partial<ErrorMessages> & { DEFAULT: string },
  code: string | undefined,
): string | null => (code === undefined ? null : (errors[code] ?? errors.DEFAULT));
