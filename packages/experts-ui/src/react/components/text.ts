import {
  DATASET_TIME_SERIES_AGGREGATIONS,
  DATASET_TIME_SERIES_INTERVALS,
} from '../../shared/visualizations.js';
import type { Catalog } from './catalog/index.js';
import type {
  ChatMessages,
  ConnectionsMessages,
  DataMessages,
  DatasetVisualizationMessages,
  DeleteAccountMessages,
  LinkedAccountsMessages,
  ConnectedServicesMessages,
  CreditsMessages,
  ErrorMessages,
  McpConsentMessages,
  McpMessages,
  ShellMessages,
  ProfilesMessages,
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
    account: t('experts.shell.account'),
    signOut: t('experts.shell.signOut'),
    language: t('experts.shell.language'),
    details: t('experts.shell.details'),
    detailsEmpty: t('experts.shell.detailsEmpty'),
    panels: t('experts.shell.panels'),
    openPanels: t('experts.shell.openPanels'),
    closePanel: t('experts.shell.closePanel'),
    openFullPage: t('experts.shell.openFullPage'),
    resizePanel: t('experts.shell.resizePanel'),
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
});

// Every decimal the ledger's scale writes stays, grouped as the locale groups.
const formatAmount = (amount: string, locale: string): string => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  const digits = amount.split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
};

export const creditsText = ({ t, locale }: Catalog): CreditsMessages => ({
  balance: (amount) => t('experts.credits.balance', { amount: formatAmount(amount, locale) }),
  none: t('experts.credits.none'),
  buy: t('experts.credits.buy'),
});

/** How many of a dataset's columns a message names. */
const MAX_COLUMNS_NAMED = 12;

export const datasetText = ({ t, locale }: Catalog): DatasetVisualizationMessages => {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const formatNumber = (value: number) => number.format(value);
  // The server's dates have no time: in UTC, no time zone moves them a day.
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dates = {
    day,
    week: day,
    month: new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    year: new Intl.DateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' }),
  };
  const columnTypes = {
    date: t('experts.dataset.columnTypes.date'),
    number: t('experts.dataset.columnTypes.number'),
    text: t('experts.dataset.columnTypes.text'),
  };
  return {
    sample: t('experts.dataset.sample'),
    timeSeries: t('experts.dataset.timeSeries'),
    histogram: t('experts.dataset.histogram'),
    loading: t('experts.dataset.loading'),
    failed: t('experts.dataset.failed'),
    rowNumber: t('experts.dataset.rowNumber'),
    headRows: t('experts.dataset.headRows'),
    showTail: t('experts.dataset.showTail'),
    tailRows: t('experts.dataset.tailRows'),
    rowsShown: (shown, total) =>
      t('experts.dataset.rowsShown', { shown: formatNumber(shown), total: formatNumber(total) }),
    noRows: t('experts.dataset.noRows'),
    dateColumn: t('experts.dataset.dateColumn'),
    valueColumn: t('experts.dataset.valueColumn'),
    countRows: t('experts.dataset.countRows'),
    interval: t('experts.dataset.interval'),
    aggregation: t('experts.dataset.aggregation'),
    intervals: Object.fromEntries(
      DATASET_TIME_SERIES_INTERVALS.map((name) => [name, t(`experts.dataset.intervals.${name}`)]),
    ) as DatasetVisualizationMessages['intervals'],
    aggregations: Object.fromEntries(
      DATASET_TIME_SERIES_AGGREGATIONS.map((name) => [name, t(`experts.dataset.aggregations.${name}`)]),
    ) as DatasetVisualizationMessages['aggregations'],
    noDateColumn: t('experts.dataset.noDateColumn'),
    noPoints: t('experts.dataset.noPoints'),
    column: t('experts.dataset.column'),
    bins: t('experts.dataset.bins'),
    rangeMin: t('experts.dataset.rangeMin'),
    rangeMax: t('experts.dataset.rangeMax'),
    rangeMinPlaceholder: t('experts.dataset.rangeMinPlaceholder'),
    rangeMaxPlaceholder: t('experts.dataset.rangeMaxPlaceholder'),
    noNumberColumn: t('experts.dataset.noNumberColumn'),
    noValues: t('experts.dataset.noValues'),
    histogramSummary: ({ count, outside, min, max }) => {
      const summary = t('experts.dataset.histogramSummary', {
        count: formatNumber(count),
        min: formatNumber(min),
        max: formatNumber(max),
      });
      return outside ? `${summary}; ${t('experts.dataset.outside', { outside: formatNumber(outside) })}` : summary;
    },
    sampleHint: t('experts.dataset.sampleHint'),
    timeSeriesHint: t('experts.dataset.timeSeriesHint'),
    histogramHint: t('experts.dataset.histogramHint'),
    retry: t('experts.dataset.retry'),
    stale: t('experts.dataset.stale'),
    reset: t('experts.dataset.reset'),
    download: t('experts.dataset.download'),
    sampleTable: t('experts.dataset.sampleTable'),
    filterColumns: t('experts.dataset.filterColumns'),
    noColumns: t('experts.dataset.noColumns'),
    emptyCell: t('experts.dataset.emptyCell'),
    columnTypes,
    columnsFound: (columns) => {
      const named = columns.slice(0, MAX_COLUMNS_NAMED).map(({ name, type }) => `${name} (${columnTypes[type]})`);
      const rest = columns.length > MAX_COLUMNS_NAMED ? ', …' : '';
      return t('experts.dataset.columnsFound', { columns: `${named.join(', ')}${rest}` });
    },
    rangeInverted: t('experts.dataset.rangeInverted'),
    asTable: t('experts.dataset.asTable'),
    binStart: t('experts.dataset.binStart'),
    binEnd: t('experts.dataset.binEnd'),
    binCount: t('experts.dataset.binCount'),
    formatNumber,
    formatTime: (time, interval) => {
      const date = new Date(time);
      return Number.isNaN(date.getTime()) ? time : dates[interval].format(date);
    },
  };
};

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

export const deleteAccountText = ({ t }: Catalog): DeleteAccountMessages => ({
  link: t('experts.deleteAccount.link'),
  title: t('experts.deleteAccount.title'),
  intro: t('experts.deleteAccount.intro'),
  confirm: t('experts.deleteAccount.confirm'),
  deleting: t('experts.deleteAccount.deleting'),
  cancel: t('experts.deleteAccount.cancel'),
  failed: t('experts.deleteAccount.failed'),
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
