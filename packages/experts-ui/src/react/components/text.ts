import type { ApprovalModeId } from '../../shared/approvals.js';
import type { Catalog } from './catalog/index.js';
import type {
  ApprovalsMessages,
  ChatMessages,
  ConnectionsMessages,
  DataMessages,
  DeleteAccountMessages,
  LinkedAccountsMessages,
  ConnectedServicesMessages,
  CreditsMessages,
  ErrorMessages,
  McpConsentMessages,
  McpMessages,
  ShellMessages,
  ProfilesMessages,
  GroupsMessages,
  SignInMessages,
} from './messages.js';

const errors = (catalog: Catalog, part: string): ErrorMessages => {
  const own = catalog.prefixed(`experts.${part}.errors.`);
  return { ...own, ...catalog.prefixed('experts.errors.'), DEFAULT: own.DEFAULT ?? '' };
};

export const signInErrors = (catalog: Catalog) => errors(catalog, 'signIn');
export const chatErrors = (catalog: Catalog) => errors(catalog, 'chat');

export const signInText = ({ t }: Catalog): SignInMessages => ({
  title: t('experts.signIn.title'),
  intro: t('experts.signIn.intro'),
  emailLabel: t('experts.signIn.emailLabel'),
  emailPlaceholder: t('experts.signIn.emailPlaceholder'),
  sendCode: t('experts.signIn.sendCode'),
  sending: t('experts.signIn.sending'),
  codeSent: (email) => t('experts.signIn.codeSent', { email }),
  codeLabel: t('experts.signIn.codeLabel'),
  verify: t('experts.signIn.verify'),
  verifying: t('experts.signIn.verifying'),
  resend: t('experts.signIn.resend'),
  changeEmail: t('experts.signIn.changeEmail'),
  signedIn: t('experts.signIn.signedIn'),
  signOut: t('experts.signIn.signOut'),
  loading: t('experts.signIn.loading'),
  continueWith: (name) => t('experts.signIn.continueWith', { name }),
  redirecting: t('experts.signIn.redirecting'),
  or: t('experts.signIn.or'),
});

export const chatText = ({ t }: Catalog): ChatMessages => ({
  title: t('experts.chat.title'),
  newTitle: t('experts.chat.newTitle'),
  newConversation: t('experts.chat.newConversation'),
  empty: t('experts.chat.empty'),
  you: t('experts.chat.you'),
  expert: t('experts.chat.expert'),
  thinking: t('experts.chat.thinking'),
  messageLabel: t('experts.chat.messageLabel'),
  messagePlaceholder: t('experts.chat.messagePlaceholder'),
  send: t('experts.chat.send'),
  sending: t('experts.chat.sending'),
  loading: t('experts.chat.loading'),
  awaiting: t('experts.chat.awaiting'),
  buyCredits: t('experts.chat.buyCredits'),
  citation: (number, source) => t('experts.chat.citation', { number: String(number), source }),
  citationSource: t('experts.chat.citationSource'),
  citationPages: (page, pageEnd) =>
    pageEnd !== null && pageEnd !== page
      ? t('experts.chat.citationPageRange', { page: String(page), pageEnd: String(pageEnd) })
      : t('experts.chat.citationPage', { page: String(page) }),
});

export const shellText = ({ t, locale }: Catalog): ShellMessages => {
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(iso),
    );
  return {
    brand: t('experts.shell.brand'),
    newSession: t('experts.shell.newSession'),
    search: t('experts.shell.search'),
    searchPlaceholder: t('experts.shell.searchPlaceholder'),
    sessions: t('experts.shell.sessions'),
    noSessions: t('experts.shell.noSessions'),
    noMatches: t('experts.shell.noMatches'),
    sessionsUnavailable: t('experts.shell.sessionsUnavailable'),
    loadMore: t('experts.shell.loadMore'),
    loading: t('experts.shell.loading'),
    untitled: (createdAt) =>
      createdAt
        ? t('experts.shell.untitled', { date: formatDate(createdAt) })
        : t('experts.shell.untitledUndated'),
    formatDate,
    openMenu: t('experts.shell.openMenu'),
    close: t('experts.shell.close'),
    copy: t('experts.shell.copy'),
    copied: t('experts.shell.copied'),
    account: t('experts.shell.account'),
    signOut: t('experts.shell.signOut'),
    language: t('experts.shell.language'),
    details: t('experts.shell.details'),
    detailsEmpty: t('experts.shell.detailsEmpty'),
    aboutSession: t('experts.shell.aboutSession'),
    closePanel: t('experts.shell.closePanel'),
    openFullPage: t('experts.shell.openFullPage'),
    resizePanel: t('experts.shell.resizePanel'),
    viewDetails: t('experts.shell.viewDetails'),
    breadcrumbs: t('experts.shell.breadcrumbs'),
    started: t('experts.shell.started'),
    lastActivity: t('experts.shell.lastActivity'),
    status: t('experts.shell.status'),
    statuses: {
      open: t('experts.shell.statuses.open'),
      closed: t('experts.shell.statuses.closed'),
      expired: t('experts.shell.statuses.expired'),
    },
    notFound: t('experts.shell.notFound'),
    notFoundIntro: t('experts.shell.notFoundIntro'),
    backToChat: t('experts.shell.backToChat'),
    backToMain: t('experts.shell.backToMain'),
    viewFailed: t('experts.shell.viewFailed'),
    retry: t('experts.shell.retry'),
    pages: t('experts.shell.pages'),
  };
};

export const dataText = ({ t, locale, prefixed }: Catalog): DataMessages => ({
  title: t('experts.data.title'),
  intro: t('experts.data.intro'),
  loading: t('experts.data.loading'),
  unavailable: t('experts.data.unavailable'),
  noCases: t('experts.data.noCases'),
  loadMore: t('experts.data.loadMore'),
  playbookTitles: prefixed('experts.data.playbookTitles.'),
  entryCase: t('experts.data.entryCase'),
  notAnswered: t('experts.data.notAnswered'),
  stillNeeded: t('experts.data.stillNeeded'),
  updated: t('experts.data.updated'),
  fromUpstream: (upstream) => t('experts.data.fromUpstream', { upstream }),
  yes: t('experts.data.yes'),
  no: t('experts.data.no'),
  states: {
    blocked: t('experts.data.states.blocked'),
    ready: t('experts.data.states.ready'),
    running: t('experts.data.states.running'),
    waiting: t('experts.data.states.waiting'),
    done: t('experts.data.states.done'),
    stale: t('experts.data.states.stale'),
    failed: t('experts.data.states.failed'),
    rejected: t('experts.data.states.rejected'),
  },
  failed: t('experts.data.failed'),
  rejected: t('experts.data.rejected'),
  newCase: t('experts.data.newCase'),
  start: t('experts.data.start'),
  subject: t('experts.data.subject'),
  open: t('experts.data.open'),
  cancel: t('experts.data.cancel'),
  openFailed: t('experts.data.openFailed'),
  startFirst: (playbook) => t('experts.data.startFirst', { playbook }),
  continueInChat: t('experts.data.continueInChat'),
  continuePrompt: ({ playbook, subject }) =>
    subject
      ? t('experts.data.continuePrompt', { playbook, subject })
      : t('experts.data.continuePromptEntry', { playbook }),
  edit: t('experts.data.edit'),
  editField: (field) => t('experts.data.editField', { field }),
  save: t('experts.data.save'),
  choose: t('experts.data.choose'),
  answerInvalid: t('experts.data.answerInvalid'),
  conflict: t('experts.data.conflict'),
  saveFailed: t('experts.data.saveFailed'),
  toConfirm: t('experts.data.toConfirm'),
  approve: t('experts.data.approve'),
  reject: t('experts.data.reject'),
  rejectReason: t('experts.data.rejectReason'),
  sendRejection: t('experts.data.sendRejection'),
  decisionClosed: t('experts.data.decisionClosed'),
  decisionExpired: t('experts.data.decisionExpired'),
  confirmFailed: t('experts.data.confirmFailed'),
  progress: ({ done, total }) => t('experts.data.progress', { done, total }),
  showMore: (count) => t('experts.data.showMore', { count }),
  showLess: t('experts.data.showLess'),
  stepsDone: (count) => t('experts.data.stepsDone', { count }),
  stepsNext: (count) => t('experts.data.stepsNext', { count }),
  answerInChat: t('experts.data.answerInChat'),
  saving: t('experts.data.saving'),
  saved: t('experts.data.saved'),
  answersSaved: (count) => t('experts.data.answersSaved', { count }),
  answersSavedIn: ({ count, names }) => t('experts.data.answersSavedIn', { count, names }),
  continueCase: t('experts.data.continueCase'),
  answeredPrompt: (fields) => t('experts.data.answeredPrompt', { fields }),
  answeredPromptMany: (count) => t('experts.data.answeredPromptMany', { count }),
  answeredPromptManyIn: ({ count, names }) =>
    t('experts.data.answeredPromptManyIn', { count, names }),
  outOfCredits: t('experts.data.outOfCredits'),
  buyCredits: t('experts.chat.buyCredits'),
  resumeCase: t('experts.data.resumeCase'),
  resumeFailed: t('experts.data.resumeFailed'),
  stopped: t('experts.data.stopped'),
  conversationCases: (count) => t('experts.data.conversationCases', { count }),
  expertHere: t('experts.data.expertHere'),
  expertMoved: (name) => t('experts.data.expertMoved', { name }),
  goToExpert: t('experts.data.goToExpert'),
  formatNumber: (value) => new Intl.NumberFormat(locale).format(value),
  formatCurrency: (value, currency) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value),
  formatPercent: (value) =>
    new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
      value / 100,
    ),
  formatDate: (iso) => {
    const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  },
});

export const mcpText = ({ t, locale, prefixed }: Catalog): McpMessages => {
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));
  return {
    intro: t('experts.mcp.intro'),
    loading: t('experts.mcp.loading'),
    unavailable: t('experts.mcp.unavailable'),
    notOffered: t('experts.mcp.notOffered'),
    address: t('experts.mcp.address'),
    copy: t('experts.mcp.copy'),
    copied: t('experts.mcp.copied'),
    howTo: t('experts.mcp.howTo'),
    clients: [
      {
        name: 'Claude',
        steps: [
          t('experts.mcp.clients.claude.step1'),
          t('experts.mcp.clients.claude.step2'),
          t('experts.mcp.clients.claude.step3'),
        ],
      },
      {
        name: 'Claude Code',
        steps: [t('experts.mcp.clients.claudeCode.step1')],
        command: (url) => `claude mcp add --transport http expert ${url}`,
      },
      {
        name: 'ChatGPT',
        steps: [
          t('experts.mcp.clients.chatgpt.step1'),
          t('experts.mcp.clients.chatgpt.step2'),
          t('experts.mcp.clients.chatgpt.step3'),
        ],
      },
      {
        name: t('experts.mcp.clients.other'),
        steps: [t('experts.mcp.clients.other.step1')],
      },
    ],
    signInNote: t('experts.mcp.signInNote'),
    actionsTitle: t('experts.mcp.actionsTitle'),
    actions: prefixed('experts.mcp.actions.'),
    connected: t('experts.mcp.connected'),
    noClients: t('experts.mcp.noClients'),
    unnamedClient: t('experts.mcp.unnamedClient'),
    connectedOn: (date) => t('experts.mcp.connectedOn', { date }),
    lastUsed: (date) => t('experts.mcp.lastUsed', { date }),
    neverUsed: t('experts.mcp.neverUsed'),
    disconnect: t('experts.mcp.disconnect'),
    disconnecting: t('experts.mcp.disconnecting'),
    disconnectFailed: t('experts.mcp.disconnectFailed'),
    formatDate,
  };
};

export const consentText = ({ t }: Catalog): McpConsentMessages => ({
  title: (client) => t('experts.consent.title', { client }),
  unnamedClient: t('experts.consent.unnamedClient'),
  intro: (client, email) =>
    email
      ? t('experts.consent.intro', { client, email })
      : t('experts.consent.introNoEmail', { client }),
  actionsTitle: t('experts.consent.actionsTitle'),
  note: (host) => t('experts.consent.note', { host, page: t('experts.connections.title') }),
  allow: t('experts.consent.allow'),
  allowing: t('experts.consent.allowing'),
  cancel: t('experts.consent.cancel'),
  notYou: t('experts.consent.notYou'),
  loading: t('experts.consent.loading'),
  gone: t('experts.consent.gone'),
  unavailable: t('experts.consent.unavailable'),
  failed: t('experts.consent.failed'),
  profile: t('experts.consent.profile'),
  allProfiles: t('experts.consent.allProfiles'),
});

// Every decimal the ledger's scale writes stays, grouped as the locale groups.
const formatAmount = (
  amount: string,
  locale: string,
  signDisplay: 'auto' | 'exceptZero' = 'auto',
): string => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  const digits = amount.split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay,
  }).format(value);
};

const formatPrice = (amount: string, currency: string, locale: string): string => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    // A currency `Intl` does not know the form of.
    return `${amount} ${currency}`;
  }
};

export const creditsText = ({ t, locale, prefixed }: Catalog): CreditsMessages => ({
  balance: (amount) => t('experts.credits.balance', { amount: formatAmount(amount, locale) }),
  none: t('experts.credits.none'),
  buy: t('experts.credits.buy'),
  title: t('experts.credits.title'),
  intro: t('experts.credits.intro'),
  balanceTitle: t('experts.credits.balanceTitle'),
  packagesTitle: t('experts.credits.packagesTitle'),
  groupIntro: t('experts.credits.groupIntro'),
  groupBalanceTitle: (name) => t('experts.credits.groupBalanceTitle', { name }),
  groupPackagesTitle: (name) => t('experts.credits.groupPackagesTitle', { name }),
  price: (amount, currency) => formatPrice(amount, currency, locale),
  buyPackage: t('experts.credits.buyPackage'),
  buyPackageLabel: (name, price) => t('experts.credits.buyPackageLabel', { name, price }),
  opening: t('experts.credits.opening'),
  loading: t('experts.credits.loading'),
  unavailable: t('experts.credits.unavailable'),
  packagesUnavailable: t('experts.credits.packagesUnavailable'),
  noPackages: t('experts.credits.noPackages'),
  off: t('experts.credits.off'),
  confirming: t('experts.credits.confirming'),
  paid: (amount) => t('experts.credits.paid', { amount: formatAmount(amount, locale) }),
  pending: t('experts.credits.pending'),
  late: t('experts.credits.late'),
  checkAgain: t('experts.credits.checkAgain'),
  historyTitle: t('experts.credits.history.title'),
  historyKind: (kind, name) =>
    name && (kind === 'purchase' || kind === 'refund')
      ? t(`experts.credits.history.${kind}Of`, { name })
      : t(`experts.credits.history.${kind}`),
  partialUsage: t('experts.credits.history.partialUsage'),
  signedAmount: (amount) => formatAmount(amount, locale, 'exceptZero'),
  noHistory: t('experts.credits.history.none'),
  historyUnavailable: t('experts.credits.history.unavailable'),
  showMore: t('experts.credits.history.showMore'),
  formatDate: (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  },
  checkoutFailed: t('experts.credits.checkoutFailed'),
  errors: { ...prefixed('experts.credits.errors.'), ...prefixed('experts.errors.') },
});

export const profilesText = ({ t }: Catalog): ProfilesMessages => ({
  title: t('experts.profiles.title'),
  untitled: t('experts.profiles.untitled'),
  create: t('experts.profiles.create'),
  nameLabel: t('experts.profiles.nameLabel'),
  save: t('experts.profiles.save'),
  saving: t('experts.profiles.saving'),
  cancel: t('experts.profiles.cancel'),
  rename: (name) => t('experts.profiles.rename', { name }),
  limitReached: t('experts.profiles.limitReached'),
  failed: t('experts.profiles.failed'),
});

export const groupsText = ({ t, prefixed }: Catalog): GroupsMessages => ({
  title: t('experts.groups.title'),
  personal: t('experts.groups.personal'),
  members: t('experts.groups.members'),
  selectFailed: t('experts.groups.selectFailed'),
  group: t('experts.groups.group'),
  intro: t('experts.groups.intro'),
  noGroup: t('experts.groups.noGroup'),
  loading: t('experts.groups.loading'),
  unavailable: t('experts.groups.unavailable'),
  loadMore: t('experts.groups.loadMore'),
  you: t('experts.groups.you'),
  unnamed: t('experts.groups.unnamed'),
  addTitle: t('experts.groups.addTitle'),
  addIntro: t('experts.groups.addIntro'),
  emailLabel: t('experts.groups.emailLabel'),
  emailPlaceholder: t('experts.groups.emailPlaceholder'),
  roleLabel: t('experts.groups.roleLabel'),
  add: t('experts.groups.add'),
  adding: t('experts.groups.adding'),
  cancel: t('experts.groups.cancel'),
  remove: t('experts.groups.remove'),
  removeIntro: t('experts.groups.removeIntro'),
  leave: t('experts.groups.leave'),
  leaveLabel: (name) => t('experts.groups.leaveLabel', { name }),
  leaveIntro: t('experts.groups.leaveIntro'),
  added: (email) => t('experts.groups.added', { email }),
  addedNotified: (email) => t('experts.groups.addedNotified', { email }),
  roleOf: (name) => t('experts.groups.roleOf', { name }),
  removeLabel: (name) => t('experts.groups.removeLabel', { name }),
  removeTitle: (name) => t('experts.groups.removeTitle', { name }),
  leaveTitle: (name) => t('experts.groups.leaveTitle', { name }),
  roles: { admin: t('experts.groups.roles.admin'), member: t('experts.groups.roles.member') },
  errors: {
    ...prefixed('experts.groups.errors.'),
    ...prefixed('experts.errors.'),
    DEFAULT: t('experts.groups.errors.DEFAULT'),
  },
});

export const deleteAccountText = ({ t }: Catalog): DeleteAccountMessages => ({
  link: t('experts.deleteAccount.link'),
  title: t('experts.deleteAccount.title'),
  intro: t('experts.deleteAccount.intro'),
  confirm: t('experts.deleteAccount.confirm'),
  deleting: t('experts.deleteAccount.deleting'),
  cancel: t('experts.deleteAccount.cancel'),
  failed: t('experts.deleteAccount.failed'),
  cancelPlanFirst: t('experts.deleteAccount.cancelPlanFirst'),
});

export const linkedAccountsText = ({ t, locale }: Catalog): LinkedAccountsMessages => ({
  intro: t('experts.accounts.intro'),
  loading: t('experts.accounts.loading'),
  unavailable: t('experts.accounts.unavailable'),
  none: t('experts.accounts.none'),
  notLinked: t('experts.accounts.notLinked'),
  linkedOn: (date) => t('experts.accounts.linkedOn', { date }),
  linked: t('experts.accounts.linked'),
  link: (provider) => t('experts.accounts.link', { provider }),
  linking: t('experts.accounts.linking'),
  unlink: t('experts.accounts.unlink'),
  unlinking: t('experts.accounts.unlinking'),
  needsReconnect: (provider) => t('experts.accounts.needsReconnect', { provider }),
  reconnect: t('experts.accounts.reconnect'),
  linkedNow: (provider) => t('experts.accounts.linkedNow', { provider }),
  errors: {
    ACCOUNT_LINK_EXPIRED: t('experts.accounts.errors.ACCOUNT_LINK_EXPIRED'),
    ACCOUNT_LINK_DENIED: t('experts.accounts.errors.ACCOUNT_LINK_DENIED'),
    ACCOUNT_IN_USE: t('experts.accounts.errors.ACCOUNT_IN_USE'),
    ACCOUNT_LINK_UNAVAILABLE: t('experts.accounts.errors.ACCOUNT_LINK_UNAVAILABLE'),
  },
  linkFailed: t('experts.accounts.linkFailed'),
  unlinkFailed: t('experts.accounts.unlinkFailed'),
  linkedAs: (name) => t('experts.accounts.linkedAs', { name }),
  unlinkErases: t('experts.accounts.unlinkErases'),
  bringCases: t('experts.accounts.bringCases'),
  bringCasesHelp: t('experts.accounts.bringCasesHelp'),
  goOn: t('experts.accounts.goOn'),
  gettingCode: t('experts.accounts.gettingCode'),
  openChat: (provider) => t('experts.accounts.openChat', { provider }),
  openChatSteps: (provider) => t('experts.accounts.openChatSteps', { provider }),
  scan: t('experts.accounts.scan'),
  qrCode: (provider) => t('experts.accounts.qrCode', { provider }),
  sendCodeTo: (contact, provider) => t('experts.accounts.sendCodeTo', { contact, provider }),
  sendCode: (provider) => t('experts.accounts.sendCode', { provider }),
  codeLabel: t('experts.accounts.codeLabel'),
  copy: t('experts.accounts.copy'),
  copied: t('experts.accounts.copied'),
  codeErases: t('experts.accounts.codeErases'),
  codePrivate: t('experts.accounts.codePrivate'),
  waiting: t('experts.accounts.waiting'),
  codeExpired: t('experts.accounts.codeExpired'),
  newCode: t('experts.accounts.newCode'),
  cancel: t('experts.accounts.cancel'),
  codeFailed: t('experts.accounts.codeFailed'),
  codeLimit: t('experts.accounts.codeLimit'),
  signInOnly: t('experts.accounts.signInOnly'),
  formatDate: (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  },
});

export const connectedServicesText = ({ t, locale }: Catalog): ConnectedServicesMessages => ({
  intro: t('experts.services.intro'),
  loading: t('experts.services.loading'),
  unavailable: t('experts.services.unavailable'),
  none: t('experts.services.none'),
  notConnected: t('experts.services.notConnected'),
  connectedOn: (date) => t('experts.services.connectedOn', { date }),
  connected: t('experts.services.connected'),
  connect: (service) => t('experts.services.connect', { service }),
  connecting: t('experts.services.connecting'),
  disconnect: t('experts.services.disconnect'),
  disconnecting: t('experts.services.disconnecting'),
  connectedNow: (service) => t('experts.services.connectedNow', { service }),
  errors: {
    SERVICE_CONNECT_EXPIRED: t('experts.services.errors.SERVICE_CONNECT_EXPIRED'),
    SERVICE_CONNECT_DENIED: t('experts.services.errors.SERVICE_CONNECT_DENIED'),
    SERVICE_CONNECT_UNAVAILABLE: t('experts.services.errors.SERVICE_CONNECT_UNAVAILABLE'),
  },
  connectFailed: t('experts.services.connectFailed'),
  disconnectFailed: t('experts.services.disconnectFailed'),
  formatDate: (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  },
});

export const connectionsText = ({ t }: Catalog): ConnectionsMessages => ({
  title: t('experts.connections.title'),
  intro: t('experts.connections.intro'),
  mcpTab: t('experts.connections.mcpTab'),
  accountsTab: t('experts.connections.accountsTab'),
  servicesTab: t('experts.connections.servicesTab'),
});

export const approvalsText = (catalog: Catalog): ApprovalsMessages => {
  const { t, locale } = catalog;
  const mode = (id: ApprovalModeId) => ({
    name: t(`experts.approvals.modes.${id}.name`),
    about: t(`experts.approvals.modes.${id}.about`),
  });
  return {
    title: t('experts.approvals.title'),
    intro: t('experts.approvals.intro'),
    cardTitle: t('experts.approvals.cardTitle'),
    unnamedAction: t('experts.approvals.unnamedAction'),
    approve: t('experts.approvals.approve'),
    reject: t('experts.approvals.reject'),
    answering: t('experts.approvals.answering'),
    reasonLabel: t('experts.approvals.reasonLabel'),
    cancel: t('experts.approvals.cancel'),
    readOnly: t('experts.approvals.readOnly'),
    requestTitle: t('experts.approvals.requestTitle'),
    waitingTitle: t('experts.approvals.waitingTitle'),
    none: t('experts.approvals.none'),
    notFound: t('experts.approvals.notFound'),
    off: t('experts.approvals.off'),
    loading: t('experts.approvals.loading'),
    modeTitle: t('experts.approvals.modeTitle'),
    modeUnavailable: t('experts.approvals.modeUnavailable'),
    chooseAgain: t('experts.approvals.chooseAgain'),
    expiresAt: (iso) =>
      t('experts.approvals.expiresAt', {
        date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date(iso),
        ),
      }),
    statuses: {
      pending: t('experts.approvals.statuses.pending'),
      approved: t('experts.approvals.statuses.approved'),
      rejected: t('experts.approvals.statuses.rejected'),
      expired: t('experts.approvals.statuses.expired'),
      closed: t('experts.approvals.statuses.closed'),
    },
    modes: { read: mode('read'), click: mode('click') },
    buyCredits: t('experts.approvals.buyCredits'),
    errors: errors(catalog, 'approvals'),
  };
};
