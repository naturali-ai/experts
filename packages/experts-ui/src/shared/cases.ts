/** The wire shapes of the handler's `data/*` routes, read by the browser. */

export type NodeKind = 'collect' | 'execute' | 'confirm' | 'upstream';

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
export type Presentation = {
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
  /**
   * The values the schema allows (`enum`, or the `const` of each `oneOf` or
   * `anyOf`, of the input or its `items`), each with its `title` or `null`.
   */
  options: Record<string, string | null> | null;
  value: unknown;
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
  presentation: Presentation | null;
  /** An upstream node's upstream name. */
  upstream: string | null;
};

export type CaseView = {
  id: string;
  playbook_id: string;
  subject: string | null;
  created_at: string | null;
  updated_at: string | null;
  nodes: CaseNodeView[];
};
