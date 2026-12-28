/** The wire shapes of the handler's `data/*` routes, read by the browser. */

export type NodeKind = 'collect' | 'execute' | 'decision' | 'upstream';

export type NodeState =
  | 'blocked'
  | 'ready'
  | 'running'
  | 'waiting'
  | 'done'
  | 'stale'
  | 'failed'
  | 'rejected';

/** One of the Expert's playbooks. */
export type PlaybookView = {
  id: string;
  name: string;
  description: string | null;
  /** The Expert's entry playbook. */
  entry: boolean;
  /** One case per person (`subject.per: actor`), so its subject is not shown. */
  per_actor: boolean;
  /** What a case's subject is, from `definition.subject.description`. */
  subject: string | null;
};

export type CaseSummary = {
  id: string;
  playbook_id: string;
  subject: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PresentationFormat = 'text' | 'number' | 'currency' | 'percent' | 'date';

export type PresentationItem = {
  label: string;
  value: string | number;
  format: PresentationFormat;
  /** ISO 4217 code of a `currency` value, such as `BRL`. */
  currency?: string;
};

export type PresentationRow = PresentationItem & {
  /** A subtotal or total. */
  emphasis: boolean;
  /** Subtracted from what is above it. */
  deduction: boolean;
};

/** A node output's `presentation` key: how any view draws the result. */
export type PresentationView = {
  summary: PresentationItem | null;
  rows: PresentationRow[];
  indicators: PresentationItem[];
};

/** A collect node's input, as the person answered it. */
export type CaseField = {
  name: string;
  /** The input schema's `title`. */
  title: string | null;
  description: string | null;
  /** The input schema's `type`. */
  type: string | null;
  /** The schema's `format`; a `date` is picked on a calendar. */
  format: string | null;
  /**
   * The values the schema allows (`enum`, or the `const` of each `oneOf` or
   * `anyOf`, of the input or its `items`), each with its `title` or `null`.
   */
  options: Record<string, string | null> | null;
  /** The schema's bounds of a number, and pattern of a string. */
  minimum: number | null;
  maximum: number | null;
  pattern: string | null;
  /** Its node cannot run without it, in this case as it stands. */
  required: boolean;
  /** Asked of the person, here or in the conversation; not read from another node or the case. */
  manual: boolean;
  /** The person answers it on this page: a collect node's manual input of a type it draws. */
  editable: boolean;
  value: unknown;
  /** The revision read, sent back with a write; `null` while unset. */
  revision: number | null;
};

/** The case a conversation is working on: what `GET chat/sessions/{id}/case` answers. */
export type SessionCaseTarget = { playbook_id: string; case_id: string };

/** One answer to write, on the revision read. */
export type InputWrite = {
  node_id: string;
  name: string;
  value: unknown;
  expected_revision: number | null;
};

export type CaseNodeView = {
  id: string;
  title: string | null;
  kind: NodeKind;
  state: NodeState;
  final: boolean;
  /** The names of the required inputs still unset. */
  missing: string[];
  fields: CaseField[];
  /** An execute or upstream node's result. */
  output: unknown;
  presentation: PresentationView | null;
  /** An upstream node's upstream name. */
  upstream: string | null;
  /** A decision node's pending decision, asking the person to approve its inputs as they stand. */
  decision_id: string | null;
  /**
   * A decision node whose inputs are complete has no pending decision: the
   * last one expired unanswered, and changing a value opens a new one.
   */
  decision_expired: boolean;
};

/**
 * Why a case is not running: `credits`, an agent of it stopped because the
 * person's account cannot pay; `other`, any other pause of it or its project.
 */
export type CasePause = 'credits' | 'other';

export type CaseView = {
  id: string;
  playbook_id: string;
  subject: string | null;
  created_at: string | null;
  updated_at: string | null;
  /** `null` while the case is not paused. */
  paused: CasePause | null;
  nodes: CaseNodeView[];
};
