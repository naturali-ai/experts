import type {
  CaseField,
  CaseNodeView,
  CasePause,
  CaseView,
  NodeKind,
  NodeState,
  PlaybookView,
  PresentationView,
  PresentationFormat,
  PresentationItem,
  PresentationRow,
} from '../shared/cases.js';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const time = (value: unknown): string | null =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

type DefinitionInput = {
  name: string;
  title: string | null;
  description: string | null;
  type: string | null;
  format: string | null;
  options: Record<string, string | null> | null;
  minimum: number | null;
  maximum: number | null;
  pattern: string | null;
  /** `conditional` is an expression naturali resolves for each case. */
  required: boolean | 'conditional';
  /** Filled by a person (`source: manual`, the default), not read from a node or the case. */
  manual: boolean;
};

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const EDITABLE_TYPES = new Set(['string', 'number', 'integer', 'boolean']);

const isAnswer = (kind: NodeKind, input: DefinitionInput): boolean => kind === 'collect' && input.manual;

// What the person's view can draw an editor for; anything else is answered in
// a conversation or on a screen of the app's own.
const editable = (kind: NodeKind, input: DefinitionInput): boolean =>
  isAnswer(kind, input) &&
  (EDITABLE_TYPES.has(input.type ?? '') || (input.type === 'array' && input.options !== null));

const readOptions = (schema: Record<string, unknown>): Record<string, string | null> | null => {
  const source = isRecord(schema.items) ? schema.items : schema;
  const options: Record<string, string | null> = {};
  if (Array.isArray(source.enum)) {
    for (const value of source.enum) if (typeof value === 'string') options[value] = null;
  }
  for (const key of ['oneOf', 'anyOf'] as const) {
    const choices = source[key];
    if (!Array.isArray(choices)) continue;
    for (const choice of choices) {
      if (isRecord(choice) && typeof choice.const === 'string') {
        options[choice.const] = text(choice.title);
      }
    }
  }
  return Object.keys(options).length ? options : null;
};
type DefinitionNode = {
  id: string;
  title: string | null;
  kind: NodeKind;
  final: boolean;
  inputs: DefinitionInput[];
  upstream: string | null;
};
export type Definition = { perActor: boolean; subject: string | null; nodes: DefinitionNode[] };

const KINDS = new Set<string>(['collect', 'execute', 'decision', 'upstream']);
const isKind = (value: unknown): value is NodeKind => typeof value === 'string' && KINDS.has(value);

const readInput = (value: unknown): DefinitionInput | null => {
  if (!isRecord(value) || !text(value.name)) return null;
  const schema = isRecord(value.schema) ? value.schema : {};
  return {
    name: value.name as string,
    title: text(schema.title),
    description: text(value.description),
    type: text(schema.type),
    format: text(schema.format),
    options: readOptions(schema),
    minimum: number(schema.minimum),
    maximum: number(schema.maximum),
    pattern: text(schema.pattern),
    required: isRecord(value.required) ? 'conditional' : value.required === true,
    manual: value.source === undefined || value.source === 'manual',
  };
};

const readNode = (value: unknown): DefinitionNode | null => {
  if (!isRecord(value) || !text(value.id) || !isKind(value.kind)) return null;
  const inputs = Array.isArray(value.inputs) ? value.inputs.map(readInput) : [];
  const upstream = isRecord(value.upstream) ? text(value.upstream.name) : null;
  return {
    id: value.id as string,
    title: text(value.title),
    kind: value.kind,
    final: value.final === true,
    inputs: inputs.filter((input): input is DefinitionInput => input !== null),
    upstream,
  };
};

/** The parts of a playbook definition a person's view reads; `null` when it has no nodes. */
export const readDefinition = (value: unknown): Definition | null => {
  if (!isRecord(value) || !Array.isArray(value.nodes)) return null;
  const subject = isRecord(value.subject) ? value.subject : {};
  const nodes = value.nodes.map(readNode).filter((node): node is DefinitionNode => node !== null);
  return {
    perActor: subject.per === 'actor',
    subject: text(subject.description),
    nodes,
  };
};

export type PlaybookRead = PlaybookView & { version: number };

export const readPlaybook = (data: unknown): PlaybookRead | null => {
  if (!isRecord(data) || !text(data.id) || typeof data.version !== 'number') return null;
  const definition = readDefinition(data.definition);
  if (!definition) return null;
  return {
    id: data.id as string,
    name: text(data.name) ?? (data.id as string),
    description: text(data.description),
    entry: false,
    per_actor: definition.perActor,
    subject: definition.subject,
    version: data.version,
  };
};

const FORMATS = new Set<string>(['text', 'number', 'currency', 'percent', 'date']);

const readItem = (value: unknown): PresentationItem | null => {
  if (!isRecord(value) || !text(value.label)) return null;
  if (typeof value.value !== 'string' && typeof value.value !== 'number') return null;
  const format: PresentationFormat =
    typeof value.format === 'string' && FORMATS.has(value.format)
      ? (value.format as PresentationFormat)
      : 'text';
  const currency = text(value.currency);
  return {
    label: value.label as string,
    value: value.value,
    format,
    ...(currency ? { currency } : {}),
  };
};

const readRow = (value: unknown): PresentationRow | null => {
  const item = readItem(value);
  if (!item || !isRecord(value)) return null;
  return { ...item, emphasis: value.emphasis === true, deduction: value.deduction === true };
};

const list = <T>(value: unknown, read: (item: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(read).filter((item): item is T => item !== null) : [];

/**
 * A node output's `presentation` key: how a view draws a result without
 * knowing its playbook. Items that break the contract are left out.
 */
export const readPresentation = (output: unknown): PresentationView | null => {
  if (!isRecord(output) || !isRecord(output.presentation)) return null;
  const source = output.presentation;
  const presentation: PresentationView = {
    summary: readItem(source.summary),
    rows: list(source.rows, readRow),
    indicators: list(source.indicators, readItem),
  };
  const empty =
    !presentation.summary && !presentation.rows.length && !presentation.indicators.length;
  return empty ? null : presentation;
};

const STATES = new Set<string>([
  'blocked',
  'ready',
  'running',
  'waiting',
  'done',
  'stale',
  'failed',
  'rejected',
]);

const outputOf = (node: Record<string, unknown>): unknown =>
  isRecord(node.output) ? node.output.value : null;

const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];

const fieldsOf = (definition: DefinitionNode, node: Record<string, unknown>): CaseField[] => {
  const read = new Map<string, Record<string, unknown>>();
  for (const input of Array.isArray(node.inputs) ? node.inputs : []) {
    if (isRecord(input) && typeof input.name === 'string') read.set(input.name, input);
  }
  const missing = new Set(names(node.missing));
  return definition.inputs.map((input) => {
    const current = read.get(input.name);
    const revision = current ? number(current.revision) : null;
    return {
      name: input.name,
      title: input.title,
      description: input.description,
      type: input.type,
      format: input.format,
      options: input.options,
      minimum: input.minimum,
      maximum: input.maximum,
      pattern: input.pattern,
      // An expression that does not ask for the input leaves it out of `missing`.
      required:
        input.required === true ||
        missing.has(input.name) ||
        (input.required === 'conditional' && (current?.value ?? null) !== null),
      manual: input.manual,
      editable: editable(definition.kind, input),
      value: current?.value ?? null,
      revision: revision !== null && Number.isInteger(revision) ? revision : null,
    };
  });
};

const AWAITING = new Set(['ready', 'stale']);

// An execute node's inputs are wiring between nodes, and a collect node's
// output repeats its fields: neither is shown.
const nodeView = (definition: DefinitionNode, node: Record<string, unknown>): CaseNodeView => {
  const state = typeof node.state === 'string' && STATES.has(node.state) ? node.state : 'blocked';
  const missing = names(node.missing);
  const decisionId = definition.kind === 'decision' ? text(node.decision_id) : null;
  // naturali opens a decision as soon as the node awaits one, so an awaiting node without one expired it.
  const decisionExpired =
    definition.kind === 'decision' &&
    !decisionId &&
    AWAITING.has(state) &&
    !missing.length &&
    !names(node.blocked_by).length;
  const showsOutput = definition.kind !== 'collect';
  const output = showsOutput ? outputOf(node) : null;
  return {
    id: definition.id,
    title: definition.title,
    kind: definition.kind,
    state: state as NodeState,
    final: definition.final,
    missing,
    fields: definition.kind === 'collect' || definition.kind === 'decision' ? fieldsOf(definition, node) : [],
    output: output ?? null,
    presentation: readPresentation(output),
    upstream: definition.upstream,
    decision_id: decisionId,
    decision_expired: decisionExpired,
  };
};

/** A case as its definition lays it out: the definition's nodes, in order. */
export const caseView = (args: {
  data: unknown;
  definition: Definition;
  paused: CasePause | null;
}): CaseView | null => {
  const data = args.data;
  if (!isRecord(data) || !text(data.id) || !text(data.playbook_id)) return null;
  const nodes = new Map<string, Record<string, unknown>>();
  for (const node of Array.isArray(data.nodes) ? data.nodes : []) {
    if (isRecord(node) && typeof node.id === 'string') nodes.set(node.id, node);
  }
  return {
    id: data.id as string,
    playbook_id: data.playbook_id as string,
    subject: text(data.subject),
    created_at: time(data.created_at),
    updated_at: time(data.updated_at),
    paused: args.paused,
    nodes: args.definition.nodes.map((node) => nodeView(node, nodes.get(node.id) ?? {})),
  };
};

/** Whether `name` of `nodeId` is the person's to answer; naturali checks the value by its schema. */
export const isWritable = (definition: Definition, nodeId: string, name: string): boolean => {
  const node = definition.nodes.find((item) => item.id === nodeId);
  const input = node?.inputs.find((item) => item.name === name);
  return !!node && !!input && isAnswer(node.kind, input);
};

/** Whether `nodeId` is a decision node of this definition. */
export const isDecision = (definition: Definition, nodeId: string): boolean =>
  definition.nodes.some((node) => node.id === nodeId && node.kind === 'decision');

/** The pending decision of `nodeId` in a case read, or `null`. */
export const pendingDecision = (data: unknown, nodeId: string): string | null => {
  if (!isRecord(data) || !Array.isArray(data.nodes)) return null;
  const node = data.nodes.find((item) => isRecord(item) && item.id === nodeId);
  return isRecord(node) ? text(node.decision_id) : null;
};
