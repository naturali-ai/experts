'use client';

import { useId, useState, type FormEvent } from 'react';
import {
  useCase,
  useCases,
  useExperts,
  useOpenCase,
  usePlaybooks,
  type CaseField,
  type CaseNodeView,
  type CaseView,
  type ExpertsError,
  type PlaybookView,
  type UseCase,
} from '../hooks.js';
import {
  actionText,
  ConfirmActions,
  CreditsStop,
  FieldEditor,
  fieldLabel,
  readable,
} from './CaseAnswers.js';
import type { DataMessages } from './messages.js';
import { PageLayout } from './PageLayout.js';
import { Presentation } from './Presentation.js';
import { useDataText } from './strings.js';

export type DataProps = {
  messages?: Partial<DataMessages>;
  className?: string;
};

export { readable };

export const playbookTitle = (playbook: PlaybookView, text: DataMessages) =>
  text.playbookTitles[playbook.name] ?? readable(playbook.name);

/**
 * A stored value as the person reads it; `null` when there is nothing to show.
 * A value of the schema's options reads as its title.
 */
export const formatValue = (
  value: unknown,
  text: DataMessages,
  options: Record<string, string | null> | null = null,
): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? text.yes : text.no;
  if (typeof value === 'number') return text.formatNumber(value);
  if (typeof value === 'string') {
    return options && value in options ? (options[value] ?? readable(value)) : value;
  }
  if (Array.isArray(value)) {
    const items = value
      .map((item) => formatValue(item, text, options))
      .filter((item) => item !== null);
    return items.length === value.length && items.length ? items.join(', ') : null;
  }
  return null;
};

// A result without `presentation`: its top-level values that read as text.
const outputRows = (output: unknown, text: DataMessages) => {
  if (typeof output !== 'object' || output === null || Array.isArray(output)) return [];
  return Object.entries(output).flatMap(([key, value]) => {
    const shown = formatValue(value, text);
    return shown === null ? [] : [{ key, label: readable(key), value: shown }];
  });
};

const Notice = (props: { children: string; alert?: boolean }) => (
  <p className="experts-data__notice" role={props.alert ? 'alert' : undefined}>
    {props.children}
  </p>
);

const openError = (error: ExpertsError, playbooks: PlaybookView[], text: DataMessages) => {
  const first = error.playbookId
    ? playbooks.find((playbook) => playbook.id === error.playbookId)
    : undefined;
  return error.code === 'PLAYBOOK_CASE_UPSTREAM_INVALID' && first
    ? text.startFirst(playbookTitle(first, text))
    : text.openFailed;
};

const NewCase = (props: {
  playbook: PlaybookView;
  playbooks: PlaybookView[];
  text: DataMessages;
}) => {
  const { playbook, playbooks, text } = props;
  const opening = useOpenCase();
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState('');
  const id = useId();
  const error = opening.error ? (
    <p role="alert" className="experts-data__error">
      {openError(opening.error, playbooks, text)}
    </p>
  ) : null;

  if (playbook.per_actor) {
    return (
      <div className="experts-data__new">
        <button
          type="button"
          className="experts-button"
          disabled={opening.pending}
          onClick={() => void opening.open({ playbookId: playbook.id })}
        >
          {text.start}
        </button>
        {error}
      </div>
    );
  }
  if (!editing) {
    return (
      <div className="experts-data__new">
        <button type="button" className="experts-link" onClick={() => setEditing(true)}>
          {text.newCase}
        </button>
      </div>
    );
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (subject.trim()) void opening.open({ playbookId: playbook.id, subject });
  };
  return (
    <form className="experts-data__new" onSubmit={submit}>
      <label className="experts-label" htmlFor={id}>
        {playbook.subject ?? text.subject}
      </label>
      <input
        id={id}
        className="experts-input"
        value={subject}
        maxLength={200}
        autoFocus
        onChange={(event) => setSubject(event.target.value)}
      />
      <div className="experts-data__actions">
        <button
          type="submit"
          className="experts-button"
          disabled={opening.pending || !subject.trim()}
        >
          {text.open}
        </button>
        <button type="button" className="experts-link" onClick={() => setEditing(false)}>
          {text.cancel}
        </button>
      </div>
      {error}
    </form>
  );
};

const CaseList = (props: {
  playbook: PlaybookView;
  playbooks: PlaybookView[];
  text: DataMessages;
}) => {
  const { openData } = useExperts();
  const { playbook, playbooks, text } = props;
  const cases = useCases(playbook.id);
  if (cases.status === 'loading') return <Notice>{text.loading}</Notice>;
  if (cases.status === 'unavailable') return <Notice alert>{text.unavailable}</Notice>;
  const newCase =
    !playbook.per_actor || !cases.cases.length ? (
      <NewCase playbook={playbook} playbooks={playbooks} text={text} />
    ) : null;
  if (!cases.cases.length) {
    return (
      <>
        {playbook.per_actor ? null : <Notice>{text.noCases}</Notice>}
        {newCase}
      </>
    );
  }
  const shown = playbook.per_actor ? cases.cases.slice(0, 1) : cases.cases;
  return (
    <>
      <ul className="experts-data__cases">
        {shown.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="experts-session"
              onClick={() => openData({ playbookId: playbook.id, caseId: item.id })}
            >
              <span className="experts-session__name">
                {playbook.per_actor ? text.entryCase : (item.subject ?? text.entryCase)}
              </span>
              {item.updated_at ? (
                <span className="experts-session__meta">
                  {text.updated} {text.formatDate(item.updated_at)}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {cases.hasMore && !playbook.per_actor ? (
        <button
          type="button"
          className="experts-link"
          disabled={cases.pending}
          onClick={() => void cases.loadMore()}
        >
          {text.loadMore}
        </button>
      ) : null}
      {newCase}
    </>
  );
};

const Overview = (props: { text: DataMessages; className?: string }) => {
  const { text } = props;
  const playbooks = usePlaybooks();
  return (
    <PageLayout title={text.title} description={text.intro} className={props.className}>
      {playbooks.status === 'loading' ? <Notice>{text.loading}</Notice> : null}
      {playbooks.status === 'unavailable' ? <Notice alert>{text.unavailable}</Notice> : null}
      {playbooks.playbooks.map((playbook) => (
        <section key={playbook.id} className="experts-data__playbook">
          <h2 className="experts-data__heading">{playbookTitle(playbook, text)}</h2>
          {playbook.description ? (
            <p className="experts-data__description">{playbook.description}</p>
          ) : null}
          <CaseList playbook={playbook} playbooks={playbooks.playbooks} text={text} />
        </section>
      ))}
    </PageLayout>
  );
};

type Answering = {
  answers: UseCase;
  /** The field being edited, as `node/name`. */
  editing: string | null;
  setEditing: (field: string | null) => void;
};

/** Called once an answer is saved: the field's, or the step's own decision. */
type OnAnswered = (field: CaseField | null) => void;

const Fields = (props: {
  node: CaseNodeView;
  text: DataMessages;
  answering: Answering;
  onAnswered?: OnAnswered;
}) => {
  const { node, text, answering } = props;
  return (
    <dl className="experts-data__fields">
      {node.fields.map((field) => {
        const key = `${node.id}/${field.name}`;
        if (answering.editing === key) {
          return (
            <div key={field.name} className="experts-data__editing">
              <FieldEditor
                nodeId={node.id}
                field={field}
                answers={answering.answers}
                text={text}
                onDone={() => answering.setEditing(null)}
                onSaved={() => props.onAnswered?.(field)}
              />
            </div>
          );
        }
        const value = formatValue(field.value, text, field.options);
        const label = fieldLabel(field);
        return (
          <div key={field.name}>
            <dt>{label}</dt>
            <dd data-empty={value === null || undefined}>
              <span>{value ?? text.notAnswered}</span>
              {field.editable ? (
                <button
                  type="button"
                  className="experts-link experts-data__edit"
                  aria-label={text.editField(label)}
                  disabled={answering.answers.pending}
                  onClick={() => answering.setEditing(key)}
                >
                  {text.edit}
                </button>
              ) : null}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

const NodeBody = (props: {
  node: CaseNodeView;
  text: DataMessages;
  answering: Answering;
  onAnswered?: OnAnswered;
}) => {
  const { node, text } = props;
  if (node.state === 'failed' || (node.state === 'rejected' && node.kind !== 'decision')) {
    return <Notice>{node.state === 'failed' ? text.failed : text.rejected}</Notice>;
  }
  if (node.fields.length) {
    return (
      <Fields
        node={node}
        text={text}
        answering={props.answering}
        onAnswered={props.onAnswered}
      />
    );
  }
  if (node.presentation) return <Presentation presentation={node.presentation} text={text} />;
  const rows = outputRows(node.output, text);
  if (!rows.length) return null;
  return (
    <dl className="experts-data__fields">
      {rows.map((row) => (
        <div key={row.key}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
};

const AWAITING = new Set(['ready', 'stale']);

/** A decision node the person approves or rejects now. */
export const awaitsApproval = (node: CaseNodeView) =>
  node.kind === 'decision' && !!node.decision_id && AWAITING.has(node.state);

/** A step's state as the person reads it; one at work in a stopped case is stopped. */
export const stateText = (node: CaseNodeView, view: CaseView | null, text: DataMessages) =>
  view?.paused === 'credits' && node.state === 'running' ? text.stopped : text.states[node.state];

/** One step of a case. */
export const Node = (props: {
  node: CaseNodeView;
  text: DataMessages;
  answering: Answering;
  /** Why the last write or confirmation on this node was refused. */
  refusal: ExpertsError | null;
  onAct: () => void;
  onAnswered?: OnAnswered;
}) => {
  const { node, text, answering, refusal } = props;
  const labels = new Map(
    node.fields.map((field) => [field.name, field.title ?? readable(field.name)]),
  );
  const missing =
    node.state === 'blocked' ? node.missing.map((name) => labels.get(name) ?? readable(name)) : [];
  return (
    <section
      className="experts-data__node"
      data-state={node.state}
      data-final={node.final || undefined}
    >
      <header className="experts-data__node-header">
        <h2 className="experts-data__heading">{node.title ?? readable(node.id)}</h2>
        <span className="experts-data__state">
          {awaitsApproval(node) ? text.toConfirm : stateText(node, answering.answers.case, text)}
        </span>
      </header>
      {node.upstream ? (
        <p className="experts-data__description">{text.fromUpstream(readable(node.upstream))}</p>
      ) : null}
      <div onClickCapture={props.onAct} onSubmitCapture={props.onAct}>
        <NodeBody
          node={node}
          text={text}
          answering={answering}
          onAnswered={props.onAnswered}
        />
        {awaitsApproval(node) ? (
          <ConfirmActions
            node={node}
            answers={answering.answers}
            text={text}
            onSaved={() => props.onAnswered?.(null)}
          />
        ) : null}
        {node.decision_expired ? <Notice>{text.decisionExpired}</Notice> : null}
      </div>
      {refusal ? (
        <p role="alert" className="experts-data__error">
          {actionText(refusal, text)}
        </p>
      ) : null}
      {missing.length ? (
        <p className="experts-data__missing">
          {text.stillNeeded}: {missing.join(', ')}
        </p>
      ) : null}
    </section>
  );
};

const CaseDetail = (props: {
  playbookId: string;
  caseId: string;
  text: DataMessages;
  className?: string;
}) => {
  const { text } = props;
  const { openData, ask } = useExperts();
  const playbooks = usePlaybooks();
  const read = useCase({ playbookId: props.playbookId, caseId: props.caseId });
  const [editing, setEditing] = useState<string | null>(null);
  const [actedOn, setActedOn] = useState<string | null>(null);
  const answering: Answering = { answers: read, editing, setEditing };
  const playbook = playbooks.playbooks.find((item) => item.id === props.playbookId) ?? null;
  const title = playbook ? playbookTitle(playbook, text) : null;
  const found = read.case;
  const heading = found ? (playbook?.per_actor ? title : (found.subject ?? title)) : null;
  return (
    <PageLayout
      className={props.className}
      breadcrumbs={[
        { label: text.title, onSelect: () => openData() },
        { label: heading ?? text.loading },
      ]}
      eyebrow={title && !playbook?.per_actor ? title : undefined}
      title={heading ?? undefined}
      description={
        found?.updated_at ? `${text.updated} ${text.formatDate(found.updated_at)}` : undefined
      }
      actions={
        found && title ? (
          <button
            type="button"
            className="experts-button"
            onClick={() =>
              ask(
                text.continuePrompt({
                  playbook: title,
                  subject: playbook?.per_actor ? null : found.subject,
                }),
              )
            }
          >
            {text.continueInChat}
          </button>
        ) : undefined
      }
    >
      {read.status === 'loading' ? <Notice>{text.loading}</Notice> : null}
      {read.status === 'unavailable' ? <Notice alert>{text.unavailable}</Notice> : null}
      <CreditsStop
        key={props.caseId}
        answers={read}
        text={text}
        onResume={() => setActedOn(null)}
      />
      {found
        ? found.nodes.map((node) => (
            <Node
              key={node.id}
              node={node}
              text={text}
              answering={answering}
              refusal={actedOn === node.id && !read.pending ? read.actionError : null}
              onAct={() => setActedOn(node.id)}
            />
          ))
        : null}
    </PageLayout>
  );
};

/** The main column's data page: every playbook's cases, or one case. */
export const Data = (props: DataProps) => {
  const { page } = useExperts();
  const text = useDataText(props.messages);
  return page.kind === 'data' && page.playbookId && page.caseId ? (
    <CaseDetail
      playbookId={page.playbookId}
      caseId={page.caseId}
      text={text}
      className={props.className}
    />
  ) : (
    <Overview text={text} className={props.className} />
  );
};
