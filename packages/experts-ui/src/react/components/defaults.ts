import { catalogFor } from './catalog/index.js';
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

const en = catalogFor('en');

/** The English texts of each part. */
export const DEFAULT_SIGN_IN_MESSAGES = signInText(en);
export const DEFAULT_ERROR_MESSAGES = signInErrors(en);
export const DEFAULT_CHAT_MESSAGES = chatText(en);
export const DEFAULT_CHAT_ERROR_MESSAGES = chatErrors(en);
export const DEFAULT_SHELL_MESSAGES = shellText(en);
export const DEFAULT_DATA_MESSAGES = dataText(en);
export const DEFAULT_MCP_MESSAGES = mcpText(en);
export const DEFAULT_MCP_CONSENT_MESSAGES = consentText(en);
export const DEFAULT_DELETE_ACCOUNT_MESSAGES = deleteAccountText(en);
export const DEFAULT_LINKED_ACCOUNTS_MESSAGES = linkedAccountsText(en);
export const DEFAULT_CONNECTED_SERVICES_MESSAGES = connectedServicesText(en);
export const DEFAULT_CONNECTIONS_MESSAGES = connectionsText(en);
export const DEFAULT_PROFILES_MESSAGES = profilesText(en);
export const DEFAULT_GROUPS_MESSAGES = groupsText(en);
export const DEFAULT_APPROVALS_MESSAGES = approvalsText(en);
export const DEFAULT_CREDITS_MESSAGES = creditsText(en);
