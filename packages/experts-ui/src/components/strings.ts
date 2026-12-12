'use client';

import { createContext, useContext } from 'react';
import {
  DEFAULT_CHAT_ERROR_MESSAGES,
  DEFAULT_CHAT_MESSAGES,
  DEFAULT_DATA_MESSAGES,
  DEFAULT_ERROR_MESSAGES,
  DEFAULT_MCP_MESSAGES,
  DEFAULT_SHELL_MESSAGES,
  DEFAULT_SIGN_IN_MESSAGES,
  type ChatMessages,
  type DataMessages,
  type ErrorMessages,
  type ExpertsMessages,
  type McpMessages,
  type ShellMessages,
  type SignInMessages,
} from './messages.js';

export type Strings = {
  messages: Partial<ExpertsMessages>;
  errorMessages: Partial<ErrorMessages>;
};

/** Strings `<ExpertsApp/>` hands its parts; a part's own props override them. */
export const StringsContext = createContext<Strings>({ messages: {}, errorMessages: {} });

export const useShellText = (own?: Partial<ShellMessages>): ShellMessages => {
  const strings = useContext(StringsContext);
  return { ...DEFAULT_SHELL_MESSAGES, ...strings.messages.shell, ...own };
};

export const useDataText = (own?: Partial<DataMessages>): DataMessages => {
  const strings = useContext(StringsContext);
  return { ...DEFAULT_DATA_MESSAGES, ...strings.messages.data, ...own };
};

export const useMcpText = (own?: Partial<McpMessages>): McpMessages => {
  const strings = useContext(StringsContext);
  return { ...DEFAULT_MCP_MESSAGES, ...strings.messages.mcp, ...own };
};

export const useChatText = (own?: Partial<ChatMessages>, ownErrors?: Partial<ErrorMessages>) => {
  const strings = useContext(StringsContext);
  return {
    text: { ...DEFAULT_CHAT_MESSAGES, ...strings.messages.chat, ...own },
    errors: { ...DEFAULT_CHAT_ERROR_MESSAGES, ...strings.errorMessages, ...ownErrors },
  };
};

export const useSignInText = (
  own?: Partial<SignInMessages>,
  ownErrors?: Partial<ErrorMessages>,
) => {
  const strings = useContext(StringsContext);
  return {
    text: { ...DEFAULT_SIGN_IN_MESSAGES, ...strings.messages.signIn, ...own },
    errors: { ...DEFAULT_ERROR_MESSAGES, ...strings.errorMessages, ...ownErrors },
  };
};

export const errorText = (
  errors: Partial<ErrorMessages> & { DEFAULT: string },
  code: string | undefined,
): string | null => (code === undefined ? null : (errors[code] ?? errors.DEFAULT));
