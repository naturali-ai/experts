'use client';

import {
  useCase,
  useCases,
  useExperts,
  usePlaybooks,
  type CaseNodeView,
  type PlaybookView,
} from '../react/index.js';
import { BackIcon } from './icons.js';
import type { DataMessages } from './messages.js';
import { Presentation } from './Presentation.js';
import { useDataText } from './strings.js';

export type DataProps = {
  messages?: Partial<DataMessages>;
  className?: string;
};

/** `receita_bruta` → `Receita bruta`. */
export const readable = (name: string): string => {
  const words = name.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
};

const playbookTitle = (playbook: PlaybookView, text: DataMessages) =>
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

const CaseList = (props: { playbook: PlaybookView; text: DataMessages }) => {
  const { openData } = useExperts();
  const { playbook, text } = props;
  const cases = useCases(playbook.id);
  if (cases.status === 'loading') return <Notice>{text.loading}</Notice>;
  if (cases.status === 'unavailable') return <Notice alert>{text.unavailable}</Notice>;
  if (!cases.cases.length) return <Notice>{text.noCases}</Notice>;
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
    </>
  );
};

const Overview = (props: { text: DataMessages }) => {
  const { text } = props;
  const playbooks = usePlaybooks();
  return (
    <>
      <header className="experts-data__header">
        <h1 className="experts-data__title">{text.title}</h1>
        <p className="experts-data__intro">{text.intro}</p>
      </header>
      {playbooks.status === 'loading' ? <Notice>{text.loading}</Notice> : null}
      {playbooks.status === 'unavailable' ? <Notice alert>{text.unavailable}</Notice> : null}
      {playbooks.playbooks.map((playbook) => (
        <section key={playbook.id} className="experts-data__playbook">
          <h2 className="experts-data__heading">{playbookTitle(playbook, text)}</h2>
          {playbook.description ? (
            <p className="experts-data__description">{playbook.description}</p>
          ) : null}
          <CaseList playbook={playbook} text={text} />
        </section>
      ))}
    </>
  );
};

const NodeBody = (props: { node: CaseNodeView; text: DataMessages }) => {
  const { node, text } = props;
  if (node.state === 'failed' || node.state === 'rejected') {
    return <Notice>{node.state === 'failed' ? text.failed : text.rejected}</Notice>;
  }
  if (node.fields.length) {
    return (
      <dl className="experts-data__fields">
        {node.fields.map((field) => {
          const value = formatValue(field.value, text, field.options);
          return (
            <div key={field.name}>
              <dt>{field.title ?? readable(field.name)}</dt>
              <dd data-empty={value === null || undefined}>{value ?? text.notAnswered}</dd>
            </div>
          );
        })}
      </dl>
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

const Node = (props: { node: CaseNodeView; text: DataMessages }) => {
  const { node, text } = props;
  const labels = new Map(node.fields.map((field) => [field.name, field.title ?? readable(field.name)]));
  const missing = node.state === 'blocked' ? node.missing.map((name) => labels.get(name) ?? readable(name)) : [];
  return (
    <section className="experts-data__node" data-state={node.state} data-final={node.final || undefined}>
      <header className="experts-data__node-header">
        <h2 className="experts-data__heading">{node.title ?? readable(node.id)}</h2>
        <span className="experts-data__state">{text.states[node.state]}</span>
      </header>
      {node.upstream ? (
        <p className="experts-data__description">{text.fromUpstream(readable(node.upstream))}</p>
      ) : null}
      <NodeBody node={node} text={text} />
      {missing.length ? (
        <p className="experts-data__missing">
          {text.stillNeeded}: {missing.join(', ')}
        </p>
      ) : null}
    </section>
  );
};

const CaseDetail = (props: { playbookId: string; caseId: string; text: DataMessages }) => {
  const { text } = props;
  const { openData } = useExperts();
  const playbooks = usePlaybooks();
  const read = useCase({ playbookId: props.playbookId, caseId: props.caseId });
  const playbook = playbooks.playbooks.find((item) => item.id === props.playbookId) ?? null;
  const title = playbook ? playbookTitle(playbook, text) : null;
  const found = read.case;
  return (
    <>
      <button type="button" className="experts-link experts-data__back" onClick={() => openData()}>
        <BackIcon />
        {text.back}
      </button>
      {read.status === 'loading' ? <Notice>{text.loading}</Notice> : null}
      {read.status === 'unavailable' ? <Notice alert>{text.unavailable}</Notice> : null}
      {found ? (
        <>
          <header className="experts-data__header">
            {title && !playbook?.per_actor ? <p className="experts-label">{title}</p> : null}
            <h1 className="experts-data__title">
              {playbook?.per_actor ? title : (found.subject ?? title)}
            </h1>
            {found.updated_at ? (
              <p className="experts-data__intro">
                {text.updated} {text.formatDate(found.updated_at)}
              </p>
            ) : null}
          </header>
          {found.nodes.map((node) => (
            <Node key={node.id} node={node} text={text} />
          ))}
        </>
      ) : null}
    </>
  );
};

/** The main column's data page: every playbook's cases, or one case. */
export const Data = (props: DataProps) => {
  const { page } = useExperts();
  const text = useDataText(props.messages);
  const className = ['experts-data', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <div className="experts-data__scroll">
        {page.kind === 'data' && page.playbookId && page.caseId ? (
          <CaseDetail playbookId={page.playbookId} caseId={page.caseId} text={text} />
        ) : (
          <Overview text={text} />
        )}
      </div>
    </div>
  );
};
