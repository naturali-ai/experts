import type {
  AccountProviderView,
  ApprovalView,
  CaseField,
  CaseNodeView,
  CaseView,
  CreditPackageView,
  CreditTransferView,
  GroupMemberView,
  McpConsentView,
  McpView,
  PlaybookView,
  PresentationView,
  ServiceView,
  SessionSummary,
} from '@naturali/experts-ui/react';

/** The people, conversations and cases the stories show. All of it is made up. */

export const ANA = { id: 'actor_ana', email: 'ana@example.com', name: null };

export const GROUP = { id: 'group_acme', name: 'Acme' };

export const SESSION: SessionSummary = {
  id: 'sess_1',
  name: 'Refund for the Lisbon trip',
  status: 'open',
  created_at: '2026-01-05T10:00:00.000Z',
  last_activity_at: '2026-01-05T10:12:00.000Z',
};

export const SESSIONS: SessionSummary[] = [
  SESSION,
  { ...SESSION, id: 'sess_2', name: 'Hotel policy', created_at: '2026-01-03T09:00:00.000Z', last_activity_at: null },
  { ...SESSION, id: 'sess_3', name: null, created_at: '2025-12-20T16:30:00.000Z', last_activity_at: null },
];

export const ANSWER = `Yes. A cancelled flight is **refunded in full**, and the hotel follows its own rule:

| Cancelled | Refund |
| --- | --- |
| 7 days before | 100% |
| 2 days before | 50% |

Next steps:

1. Confirm the dates of the trip.
2. Send the airline's notice.

\`\`\`text
Booking LX-2049
\`\`\``;

const CITED = 'Hotels booked through the agency are refunded up to 7 days before arrival.';

export const MESSAGES = [
  { id: 'msg_1', role: 'user', content: 'My flight to Lisbon was cancelled. Do I get a refund?' },
  { id: 'msg_2', role: 'assistant', content: ANSWER },
  { id: 'msg_3', role: 'user', content: 'Where does the hotel rule come from?' },
  {
    id: 'msg_4',
    role: 'assistant',
    content: CITED,
    citations: [
      {
        start: 0,
        end: CITED.length,
        quote: 'Refunds are granted up to seven days before arrival.',
        source_name: 'Travel policy 2026',
        page: 4,
        page_end: 4,
      },
    ],
  },
];

export const PLAYBOOKS: PlaybookView[] = [
  {
    id: 'pbk_refund',
    name: 'travel_refund',
    description: 'What a cancelled trip gives back.',
    entry: true,
    per_actor: false,
    subject: 'The trip',
  },
  {
    id: 'pbk_profile',
    name: 'traveler_profile',
    description: 'What the Expert knows of how you travel.',
    entry: false,
    per_actor: true,
    subject: null,
  },
];

const field = (name: string, own: Partial<CaseField>): CaseField => ({
  name,
  title: null,
  description: null,
  type: 'string',
  format: null,
  options: null,
  minimum: null,
  maximum: null,
  pattern: null,
  required: true,
  manual: true,
  editable: true,
  value: null,
  revision: null,
  ...own,
});

const node = (id: string, own: Partial<CaseNodeView>): CaseNodeView => ({
  id,
  title: null,
  kind: 'collect',
  state: 'done',
  final: false,
  missing: [],
  fields: [],
  output: null,
  presentation: null,
  upstream: null,
  decision_id: null,
  decision_expired: false,
  ...own,
});

export const PRESENTATION: PresentationView = {
  summary: { label: 'Refund', value: 1240.5, format: 'currency', currency: 'EUR' },
  rows: [
    { label: 'Flight', value: 890, format: 'currency', currency: 'EUR', emphasis: false, deduction: false },
    { label: 'Hotel', value: 420, format: 'currency', currency: 'EUR', emphasis: false, deduction: false },
    { label: 'Fees', value: 69.5, format: 'currency', currency: 'EUR', emphasis: false, deduction: true },
    { label: 'Total', value: 1240.5, format: 'currency', currency: 'EUR', emphasis: true, deduction: false },
  ],
  indicators: [
    { label: 'Paid by', value: '2026-02-01', format: 'date' },
    { label: 'Of what was paid', value: 95, format: 'percent' },
  ],
};

export const CASE: CaseView = {
  id: 'case_1',
  playbook_id: 'pbk_refund',
  subject: 'Lisbon, January',
  created_at: '2026-01-05T10:01:00.000Z',
  updated_at: '2026-01-05T10:12:00.000Z',
  paused: null,
  nodes: [
    node('trip', {
      title: 'The trip',
      state: 'blocked',
      missing: ['nights'],
      fields: [
        field('destination', { title: 'Destination', value: 'Lisbon', revision: 1 }),
        field('departure', { title: 'Departure', format: 'date', value: '2026-01-20', revision: 1 }),
        field('nights', { title: 'Nights', type: 'integer', minimum: 1, maximum: 60 }),
        field('reason', {
          title: 'Why it was cancelled',
          options: { airline: 'By the airline', person: 'By me' },
          value: 'airline',
          revision: 1,
        }),
        field('insured', { title: 'Had insurance', type: 'boolean', required: false }),
      ],
    }),
    node('estimate', {
      title: 'Estimate',
      kind: 'execute',
      final: true,
      presentation: PRESENTATION,
      output: { presentation: PRESENTATION },
    }),
    node('request', {
      title: 'Ask for the refund',
      kind: 'decision',
      state: 'blocked',
    }),
  ],
};

export const CREDITS = { balance: '128.50', min_balance: '0', frozen: false };

export const PACKAGES: CreditPackageView[] = [
  { id: 'pack_1', name: 'Starter', credits: '100', price: '9.90', currency: 'EUR' },
  { id: 'pack_2', name: 'Team', credits: '500', price: '39.90', currency: 'EUR' },
];

export const TRANSFERS: CreditTransferView[] = [
  { id: 'tr_1', kind: 'usage', amount: '-4.25', package_name: null, created_at: '2026-01-05T12:00:00.000Z' },
  { id: 'tr_2', kind: 'purchase', amount: '100', package_name: 'Starter', created_at: '2026-01-04T12:00:00.000Z' },
  { id: 'tr_3', kind: 'refund', amount: '-20', package_name: 'Starter', created_at: '2026-01-03T12:00:00.000Z' },
  { id: 'tr_4', kind: 'welcome', amount: '50', package_name: null, created_at: '2026-01-02T12:00:00.000Z' },
];

export const MCP: McpView = {
  url: 'https://mcp.example.com/travel',
  title: 'Travel Expert',
  actions: ['create-session', 'add-session-message', 'generate-session-response'],
  tools: [{ name: 'find-flights', description: 'Finds flights between two cities.' }],
  clients: [
    {
      id: 'client_1',
      name: 'Claude',
      connected_at: '2026-01-02T10:00:00.000Z',
      last_used_at: '2026-01-05T10:00:00.000Z',
    },
  ],
};

export const CONSENT: McpConsentView = {
  id: 'consent_1',
  client_name: 'Claude',
  redirect_host: 'claude.ai',
  actions: MCP.actions,
  tools: MCP.tools,
  all_profiles: false,
  expires_at: '2099-01-01T00:00:00.000Z',
};

export const ACCOUNTS: AccountProviderView[] = [
  {
    id: 'google',
    name: 'Google',
    method: 'oauth',
    contact: null,
    accounts: [{ account_id: 'ana@example.com', name: null, linked_at: '2026-01-02T10:00:00.000Z' }],
    missing_scopes: [],
  },
  { id: 'telegram', name: 'Telegram', method: 'chat', contact: '@travel_bot', accounts: [], missing_scopes: [] },
];

export const SERVICES: ServiceView[] = [
  {
    id: 'calendar',
    name: 'Calendar',
    description: 'Reads the dates of your trips.',
    connected: true,
    connected_at: '2026-01-02T10:00:00.000Z',
  },
  { id: 'drive', name: 'Drive', description: 'Saves your receipts.', connected: false, connected_at: null },
];

export const PROFILES = {
  profiles: [
    { id: ANA.id, name: 'Ana', primary: true, accounts: [] },
    { id: 'actor_work', name: 'Work', primary: false, accounts: [] },
  ],
  active_id: ANA.id,
  max: 5,
};

export const MEMBERS: GroupMemberView[] = [
  { actor_id: ANA.id, name: 'Ana', email: 'ana@example.com', role: 'admin', you: true },
  { actor_id: 'actor_bo', name: 'Bo', email: 'bo@example.com', role: 'member', you: false },
];

export const APPROVAL: ApprovalView = {
  id: 'appr_1',
  status: 'pending',
  description: 'Cancel the booking LX-2049 and ask the airline for the refund.',
  action: 'cancel-booking',
  arguments: { booking: 'LX-2049', refund_to: 'card' },
  can_approve: true,
  expires_at: '2099-01-01T00:00:00.000Z',
};
